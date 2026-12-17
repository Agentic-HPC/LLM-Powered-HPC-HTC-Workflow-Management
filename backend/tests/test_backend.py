"""
14 tests covering the full stack: auth, datasets, workflows, jobs, and the
agent pipeline. Uses SQLite (see conftest.py) so no Postgres/Redis/Ollama
is required to run these - the LLM is mocked via the `mock_llm` fixture.

Run: pytest tests/test_backend.py -v
"""
import os

import pandas as pd
import pytest

from app.core.config import settings


# ---------- Auth ----------

def test_register_user(client):
    resp = client.post("/api/v1/auth/register", json={"email": "a@example.com", "password": "pw123456"})
    assert resp.status_code == 201
    assert resp.json()["email"] == "a@example.com"


def test_register_duplicate_email_fails(client):
    client.post("/api/v1/auth/register", json={"email": "dup@example.com", "password": "pw123456"})
    resp = client.post("/api/v1/auth/register", json={"email": "dup@example.com", "password": "pw123456"})
    assert resp.status_code == 400


def test_login_success(client):
    client.post("/api/v1/auth/register", json={"email": "b@example.com", "password": "pw123456"})
    resp = client.post("/api/v1/auth/login", json={"email": "b@example.com", "password": "pw123456"})
    assert resp.status_code == 200
    assert "access_token" in resp.json()


def test_login_wrong_password_fails(client):
    client.post("/api/v1/auth/register", json={"email": "c@example.com", "password": "pw123456"})
    resp = client.post("/api/v1/auth/login", json={"email": "c@example.com", "password": "wrong"})
    assert resp.status_code == 401


def test_protected_route_requires_token(client):
    resp = client.get("/api/v1/workflows")
    assert resp.status_code == 401


# ---------- Datasets ----------

@pytest.fixture
def temp_dataset_dir(tmp_path, monkeypatch):
    df = pd.DataFrame({"a": [1, 2, 3], "b": ["x", "y", "z"]})
    df.to_csv(tmp_path / "sample.csv", index=False)
    monkeypatch.setattr(settings, "DATASET_DIR", str(tmp_path))
    return tmp_path


def test_rescan_datasets_registers_csv(client, auth_headers, temp_dataset_dir):
    resp = client.post("/api/v1/datasets/rescan", headers=auth_headers)
    assert resp.status_code == 200
    names = [d["name"] for d in resp.json()]
    assert "sample" in names


def test_list_datasets_empty_initially(client, auth_headers):
    resp = client.get("/api/v1/datasets", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json() == []


# ---------- Workflows ----------

def test_create_and_list_workflow(client, auth_headers):
    payload = {
        "name": "Salary Summary",
        "description": "Summarize salaries",
        "definition": [{"agent": "data", "action": "load_dataset", "params": {"dataset": "employees"}}],
        "original_prompt": "summarize salaries",
    }
    resp = client.post("/api/v1/workflows", json=payload, headers=auth_headers)
    assert resp.status_code == 201
    workflow_id = resp.json()["id"]

    resp = client.get("/api/v1/workflows", headers=auth_headers)
    assert resp.status_code == 200
    assert any(w["id"] == workflow_id for w in resp.json())


def test_get_nonexistent_workflow_404(client, auth_headers):
    resp = client.get("/api/v1/workflows/9999", headers=auth_headers)
    assert resp.status_code == 404


def test_delete_workflow(client, auth_headers):
    payload = {
        "name": "Temp",
        "definition": [{"agent": "data", "action": "load_dataset", "params": {"dataset": "employees"}}],
    }
    resp = client.post("/api/v1/workflows", json=payload, headers=auth_headers)
    workflow_id = resp.json()["id"]

    resp = client.delete(f"/api/v1/workflows/{workflow_id}", headers=auth_headers)
    assert resp.status_code == 204

    resp = client.get(f"/api/v1/workflows/{workflow_id}", headers=auth_headers)
    assert resp.status_code == 404


# ---------- Prompt parsing (mocked LLM / Ollama) ----------

def test_prompt_parse_returns_plan(client, auth_headers, mock_llm):
    resp = client.post("/api/v1/prompts/parse", json={"prompt": "summarize employee salaries"}, headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert "intent" in body and "plan" in body
    assert body["intent"]["dataset"] == "employees"


def test_llm_health_endpoint_reachable(client, mock_llm):
    resp = client.get("/api/v1/prompts/llm-health")
    assert resp.status_code == 200


# ---------- Jobs (end to end with mocked LLM, in-process dataset) ----------

def test_create_job_from_prompt(client, auth_headers, temp_dataset_dir, mock_llm, monkeypatch):
    # Rename sample.csv to employees.csv so IntentAgent's mocked "employees" resolves
    os.rename(temp_dataset_dir / "sample.csv", temp_dataset_dir / "employees.csv")
    client.post("/api/v1/datasets/rescan", headers=auth_headers)

    resp = client.post("/api/v1/jobs", json={"prompt": "summarize employees"}, headers=auth_headers)
    assert resp.status_code == 201
    assert resp.json()["status"] == "pending"


def test_create_job_without_prompt_or_workflow_fails(client, auth_headers):
    resp = client.post("/api/v1/jobs", json={}, headers=auth_headers)
    assert resp.status_code == 400


def test_list_jobs_empty_initially(client, auth_headers):
    resp = client.get("/api/v1/jobs", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json() == []


def test_delete_job_renumbers_subsequent_jobs(client, auth_headers, temp_dataset_dir, mock_llm):
    os.rename(temp_dataset_dir / "sample.csv", temp_dataset_dir / "employees.csv")
    client.post("/api/v1/datasets/rescan", headers=auth_headers)

    # Create a second user to verify per-user numbering always starts at 1
    client.post("/api/v1/auth/register", json={"email": "second@example.com", "password": "secret123"})
    token2 = client.post("/api/v1/auth/login", json={"email": "second@example.com", "password": "secret123"}).json()["access_token"]
    headers2 = {"Authorization": f"Bearer {token2}"}

    j1 = client.post("/api/v1/jobs", json={"prompt": "job 1"}, headers=auth_headers).json()
    j2 = client.post("/api/v1/jobs", json={"prompt": "job 2"}, headers=headers2).json()
    j3 = client.post("/api/v1/jobs", json={"prompt": "job 3"}, headers=headers2).json()
    j4 = client.post("/api/v1/jobs", json={"prompt": "job 4"}, headers=headers2).json()

    assert [j1["job_number"], j2["job_number"], j3["job_number"], j4["job_number"]] == [1, 1, 2, 3]

    # Delete user 2's Job #1
    del_resp = client.delete(f"/api/v1/jobs/{j2['id']}", headers=headers2)
    assert del_resp.status_code == 204

    # Subsequent jobs for user 2 shift down to 1, 2
    user2_jobs = sorted(client.get("/api/v1/jobs", headers=headers2).json(), key=lambda x: x["id"])
    assert [j["job_number"] for j in user2_jobs] == [1, 2]
    assert client.get(f"/api/v1/jobs/{j3['id']}", headers=headers2).json()["job_number"] == 1
    assert client.get(f"/api/v1/jobs/{j4['id']}", headers=headers2).json()["job_number"] == 2

    # Next newly created job for user 2 gets job_number 3
    j5 = client.post("/api/v1/jobs", json={"prompt": "job 5"}, headers=headers2).json()
    assert j5["job_number"] == 3


# ---------- Agents (unit-level, no HTTP) ----------

@pytest.mark.asyncio
async def test_analytics_service_describe_dataframe():
    from app.services.analytics_service import describe_dataframe, time_series

    df = pd.DataFrame({"salary": [50000, 60000, 70000]})
    result = describe_dataframe(df)
    assert result["row_count"] == 3
    assert "salary" in result["columns"]

    # time_series should resolve the real date column even if LLM passes a category column as date_col
    ts_df = pd.DataFrame({
        "department": ["Operations", "Engineering", "Operations"],
        "hire_date": ["2024-01-10", "2024-01-20", "2024-02-05"],
        "salary": [60000, 90000, 70000],
    })
    ts_res = time_series(ts_df, date_col="department", value_col="salary")
    assert len(ts_res) == 2
    assert "hire_date" in ts_res[0]


# ---------- Cluster (simulated HPC/HTC nodes) ----------

def test_cluster_nodes_endpoint_seeds_and_lists(client, auth_headers):
    resp = client.get("/api/v1/cluster/nodes", headers=auth_headers)
    assert resp.status_code == 200
    nodes = resp.json()
    assert len(nodes) == 4
    assert any(n["node_type"] == "gpu" for n in nodes)
    assert all(n["status"] == "idle" for n in nodes)


# ---------- Architecture & processing paradigm selection ----------

def test_create_job_defaults_to_multi_agent_pandas(client, auth_headers, temp_dataset_dir, mock_llm):
    os.rename(temp_dataset_dir / "sample.csv", temp_dataset_dir / "employees.csv")
    client.post("/api/v1/datasets/rescan", headers=auth_headers)

    resp = client.post("/api/v1/jobs", json={"prompt": "summarize data"}, headers=auth_headers)
    assert resp.status_code == 201
    body = resp.json()
    assert body["architecture"] == "multi_agent"
    assert body["processing_paradigm"] == "pandas"


def test_create_job_with_single_agent_and_mapreduce(client, auth_headers, temp_dataset_dir, mock_llm):
    os.rename(temp_dataset_dir / "sample.csv", temp_dataset_dir / "employees.csv")
    client.post("/api/v1/datasets/rescan", headers=auth_headers)

    resp = client.post(
        "/api/v1/jobs",
        json={"prompt": "summarize data", "architecture": "single_agent", "processing_paradigm": "mapreduce"},
        headers=auth_headers,
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["architecture"] == "single_agent"
    assert body["processing_paradigm"] == "mapreduce"


# ---------- Partition & MapReduce/Spark simulated engines ----------

def test_partition_dataframe_splits_into_chunks():
    from app.services.partition_service import partition_dataframe

    df = pd.DataFrame({"x": range(20)})
    partitions = partition_dataframe(df, n_partitions=4)
    assert len(partitions) == 4
    assert sum(len(p) for p in partitions) == 20


@pytest.mark.asyncio
async def test_mapreduce_agent_groupby_matches_pandas():
    from app.agents.mapreduce_agent import MapReduceAgent
    from app.services.partition_service import partition_dataframe
    from app.services import analytics_service

    df = pd.DataFrame({
        "dept": ["Eng", "Eng", "Sales", "Sales", "Sales"],
        "salary": [100, 200, 30, 60, 90],
    })
    partitions = partition_dataframe(df, n_partitions=2)

    agent = MapReduceAgent()
    context = {
        "current_step": {"agent": "mapreduce", "action": "groupby_aggregate", "params": {"group_col": "dept", "value_col": "salary"}},
        "partitions": partitions,
    }
    result_context = await agent.run(context)
    mr_result = {r["group"]: r["value"] for r in result_context["analytics_result"]}

    pandas_result = {r["dept"]: r["salary"] for r in analytics_service.groupby_aggregate(df, "dept", "salary")}

    assert mr_result == pandas_result
    assert result_context["engine_metadata"]["engine"] == "mapreduce"
    assert result_context["engine_metadata"]["partitions"] == 2

    # Verify max & sum aggregations also match pandas
    for agg in ("max", "sum", "min", "count"):
        ctx_agg = {
            "current_step": {
                "agent": "mapreduce",
                "action": "groupby_aggregate",
                "params": {"group_col": "dept", "value_col": "salary", "agg": agg},
            },
            "partitions": partitions,
        }
        mr_agg = {r["group"]: r["value"] for r in (await agent.run(ctx_agg))["analytics_result"]}
        pd_rows = analytics_service.groupby_aggregate(df, "dept", "salary", agg=agg)
        val_key = "count" if agg == "count" else "salary"
        assert mr_agg == {r["dept"]: r[val_key] for r in pd_rows}


def test_top_records_and_planning_resolution():
    from app.services import analytics_service
    from app.agents.planning_agent import _resolve_analysis

    df = pd.DataFrame({
        "employee_id": [101, 102, 103, 104],
        "employee_name": ["Alice", "Bob", "Carol", "Dave"],
        "department": ["Sales", "Engineering", "Engineering", "HR"],
        "salary": [70000.0, 195000.0, 160000.0, 62000.0],
    })
    top2 = analytics_service.top_records(df, sort_col="salary", label_col="employee_name", ascending=False, limit=2)
    assert [r["employee_name"] for r in top2] == ["Bob", "Carol"]
    assert [r["salary"] for r in top2] == [195000.0, 160000.0]

    avail = [{
        "name": "employees",
        "columns": [
            {"name": "employee_id", "dtype": "int64"},
            {"name": "employee_name", "dtype": "object"},
            {"name": "department", "dtype": "object"},
            {"name": "location", "dtype": "object"},
            {"name": "salary", "dtype": "float64"},
            {"name": "bonus", "dtype": "float64"},
        ],
    }]

    # Even if small LLM misclassifies top-N as summary, PlanningAgent routes to top_records accurately
    action, params = _resolve_analysis(
        {"dataset": "employees", "analysis_type": "summary", "target_columns": ["employee_name"], "group_by": None},
        raw_prompt="list top 10 employee names sorting based on highest salary",
        available_datasets=avail,
    )
    assert action == "top_records"
    assert params["sort_col"] == "salary"
    assert params["label_col"] == "employee_name"
    assert params["limit"] == 10
    assert params["ascending"] is False

    # Max aggregation per category resolves to groupby_aggregate with agg="max"
    action2, params2 = _resolve_analysis(
        {"dataset": "employees", "analysis_type": "groupby", "target_columns": ["bonus"], "group_by": "department"},
        raw_prompt="Highest bonus by department",
        available_datasets=avail,
    )
    assert action2 == "groupby_aggregate"
    assert params2 == {"group_col": "department", "value_col": "bonus", "agg": "max"}

    # Count query resolves cleanly even without a numeric target column
    action3, params3 = _resolve_analysis(
        {"dataset": "employees", "analysis_type": "summary", "target_columns": [], "group_by": None},
        raw_prompt="Count of employees by location",
        available_datasets=avail,
    )
    assert action3 == "groupby_aggregate"
    assert params3["group_col"] == "location"
    assert params3["agg"] == "count"

    # Listing a category column ("list the departments") counts rows per category instead of averaging IDs
    action4, params4 = _resolve_analysis(
        {"dataset": "employees", "analysis_type": "groupby", "target_columns": ["department"], "group_by": "department"},
        raw_prompt="list the departments",
        available_datasets=avail,
    )
    assert action4 == "groupby_aggregate"
    assert params4["group_col"] == "department"
    assert params4["agg"] == "count"

    # Per-group top-N ("top 5 for each and every department") sets per_group_col & limit=5
    action5, params5 = _resolve_analysis(
        {"dataset": "employees", "analysis_type": "top_n", "limit": 20, "target_columns": ["salary"], "group_by": None},
        raw_prompt="list top 5 employees based on salary for each and every department",
        available_datasets=avail,
    )
    assert action5 == "top_records"
    assert params5["per_group_col"] == "department"
    assert params5["sort_col"] == "salary"
    assert params5["label_col"] == "employee_name"
    assert params5["limit"] == 5

    # Filtered single-city ranking must not assign non-numeric employee_name to sort_col or filtered location to label_col
    action6, params6 = _resolve_analysis(
        {"dataset": "employees", "analysis_type": "top_n", "limit": 5, "target_columns": ["employee_name"], "group_by": "location"},
        raw_prompt="top 5 employees in Vijayawada",
        available_datasets=avail,
    )
    assert action6 == "top_records"
    assert params6["sort_col"] != "employee_name"
    assert params6["label_col"] == "employee_name"
    assert params6["filters"] == [{"col": "location", "op": "eq", "value": "Vijayawada"}]
    assert params6["limit"] == 5

    # Verify per-group top_records + categorical filter execution
    df_multi = pd.DataFrame({
        "employee_id": [1, 2, 3, 4, 5, 6],
        "employee_name": ["A", "B", "C", "D", "E", "F"],
        "department": ["Eng", "Eng", "Eng", "HR", "HR", "HR"],
        "salary": [100.0, 200.0, 150.0, 70.0, 90.0, 80.0],
    })
    per_dept = analytics_service.top_records(
        df_multi, sort_col="salary", label_col="employee_name", per_group_col="department", limit=2
    )
    assert len(per_dept) == 4
    assert [r["employee_name"] for r in per_dept if r["department"] == "Eng"] == ["B", "C"]
    assert [r["employee_name"] for r in per_dept if r["department"] == "HR"] == ["E", "F"]

    hr_only = analytics_service.top_records(
        df_multi,
        sort_col="salary",
        label_col="employee_name",
        limit=1,
        filters=[{"col": "department", "op": "eq", "value": "HR"}],
    )
    assert len(hr_only) == 1
    assert hr_only[0]["employee_name"] == "E"

    # Single-day / date extremum query ("on which day there is a highest temperature") resolves to top_records by date
    weather_avail = [{
        "name": "weather",
        "columns": [
            {"name": "weather_id", "dtype": "int64"},
            {"name": "date", "dtype": "object"},
            {"name": "location", "dtype": "object"},
            {"name": "temperature", "dtype": "float64"},
            {"name": "weather_condition", "dtype": "object"},
        ],
    }]
    action6, params6 = _resolve_analysis(
        {"dataset": "weather", "analysis_type": "summary", "target_columns": ["temperature"], "group_by": None},
        raw_prompt="on which day there is a highest temperature",
        available_datasets=weather_avail,
    )
    assert action6 == "top_records"
    assert params6["sort_col"] == "temperature"
    assert params6["label_col"] == "date"
    assert params6["ascending"] is False

    # Verify ReportingAgent summary formatter formats exact stats without hallucinations
    from app.agents.reporting_agent import ReportingAgent
    summary_md = ReportingAgent._format_summary_report(
        "Summarize weather",
        {
            "row_count": 10000,
            "columns": ["weather_id", "date", "temperature", "humidity"],
            "numeric_summary": {
                "weather_id": {"count": 10000, "mean": 6000.5, "min": 1001, "max": 11000},
                "temperature": {"count": 10000, "mean": 16.77, "min": -5.2, "max": 31.6},
                "humidity": {"count": 10000, "mean": 58.1, "min": 25.0, "max": 98.0},
            },
        },
    )
    assert "Records analyzed:** 10000" in summary_md
    assert "temperature**: mean = **16.77**, min = -5.20, max = 31.60" in summary_md
    assert "day 10" not in summary_md.lower()

    # "Highest temperature of all cities" groups across all locations with max instead of top_records
    action7, params7 = _resolve_analysis(
        {"dataset": "weather", "analysis_type": "top_n", "limit": 10, "target_columns": ["temperature"], "group_by": None},
        raw_prompt="Highest temperature of all cities",
        available_datasets=weather_avail,
    )
    assert action7 == "groupby_aggregate"
    assert params7 == {"group_col": "location", "value_col": "temperature", "agg": "max"}


def test_monthly_trend_by_city_and_clear_reports():
    from app.services import analytics_service
    from app.agents.planning_agent import _resolve_analysis
    from app.agents.reporting_agent import ReportingAgent

    weather_avail = [{
        "name": "weather",
        "columns": [
            {"name": "weather_id", "dtype": "int64"},
            {"name": "date", "dtype": "object"},
            {"name": "location", "dtype": "object"},
            {"name": "temperature", "dtype": "float64"},
            {"name": "humidity", "dtype": "float64"},
        ],
    }]

    # Prompt "Show me monthly temperature trend by city" keeps both time_series and group_col="location"
    action, params = _resolve_analysis(
        {"dataset": "weather", "analysis_type": "groupby", "target_columns": ["temperature"], "group_by": "location"},
        raw_prompt="Show me monthly temperature trend by city",
        available_datasets=weather_avail,
    )
    assert action == "time_series"
    assert params["value_col"] == "temperature"
    assert params["group_col"] == "location"
    assert params["freq"] == "ME"

    ts_df = pd.DataFrame({
        "date": ["2024-05-10", "2024-05-20", "2024-06-05", "2024-06-15"],
        "location": ["Chennai", "Bengaluru", "Chennai", "Bengaluru"],
        "temperature": [34.0, 28.0, 36.0, 26.0],
    })
    ts_grouped = analytics_service.time_series(ts_df, date_col=None, value_col="temperature", freq="ME", group_col="location")
    assert len(ts_grouped) == 2
    assert ts_grouped[0]["date"] == "2024-05"
    assert ts_grouped[1]["date"] == "2024-06"
    assert ts_grouped[0]["overall_avg"] == 31.0
    assert ts_grouped[0]["Chennai"] == 34.0
    assert ts_grouped[0]["Bengaluru"] == 28.0

    report = ReportingAgent._format_time_series_report(
        "Show me monthly temperature trend by city",
        ts_grouped,
        group_col="location",
        value_col="temperature",
    )
    assert "2024-05 to 2024-06" in report
    assert "Chennai" in report
    assert "Bengaluru" in report
    assert "35.00°C" in report
    assert "showing_first" not in report
    assert "sample" not in report.lower()

    corr_md = ReportingAgent._format_correlation_report(
        "Correlation analysis",
        {
            "temperature": {"temperature": 1.0, "humidity": -0.62},
            "humidity": {"temperature": -0.62, "humidity": 1.0},
        },
    )
    assert "Strongest Negative Correlations" in corr_md
    assert "-0.620" in corr_md


def test_promotion_in_october_filter_and_listing():
    from app.services import analytics_service
    from app.agents.planning_agent import _resolve_analysis
    from app.agents.reporting_agent import ReportingAgent

    emp_avail = [{
        "name": "employees",
        "columns": [
            {"name": "employee_id", "dtype": "int64"},
            {"name": "employee_name", "dtype": "object"},
            {"name": "department", "dtype": "object"},
            {"name": "promotion_count", "dtype": "int64"},
            {"name": "last_promotion_date", "dtype": "object"},
        ],
    }]

    action, params = _resolve_analysis(
        {"dataset": "employees", "analysis_type": "groupby", "target_columns": ["joining_date", "promotion_count"], "group_by": "joining_date"},
        raw_prompt="show the employees got promotion in the month of october",
        available_datasets=emp_avail,
    )
    assert action == "top_records"
    assert params["label_col"] == "employee_name"
    assert params["sort_col"] == "last_promotion_date"
    assert {"col": "last_promotion_date", "op": "month", "value": 10} in params["filters"]
    assert {"col": "promotion_count", "op": "gt", "value": 0} in params["filters"]

    df = pd.DataFrame({
        "employee_id": [1, 2, 3, 4],
        "employee_name": ["Priya Wilson", "Aarav Sharma", "Noah Sharma", "Liam Cruz"],
        "department": ["Engineering", "Sales", "HR", "Support"],
        "promotion_count": [1, 2, 1, 0],
        "last_promotion_date": ["2021-10-25", "2024-04-02", "2025-10-10", None],
    })
    rows = analytics_service.top_records(
        df,
        sort_col=params["sort_col"],
        label_col=params["label_col"],
        limit=params["limit"],
        extra_cols=params["extra_cols"],
        filters=params["filters"],
    )
    assert [r["employee_name"] for r in rows] == ["Noah Sharma", "Priya Wilson"]
    assert all("-10-" in str(r["last_promotion_date"]) for r in rows)

    report = ReportingAgent._format_ranked_report("show the employees got promotion in the month of october", rows, total_matched=240)
    assert "showing 2 of 240 matching records" in report
    assert "Noah Sharma" in report
    assert "Latest match is **Noah Sharma** (2025-10-10)" in report


def test_fast_intent_and_compact_schema():
    from app.agents.planning_agent import compact_datasets_meta, try_fast_intent

    datasets_meta = [
        {
            "name": "employees",
            "columns": [
                {"name": "employee_id", "dtype": "int64"},
                {"name": "employee_name", "dtype": "object"},
                {"name": "department", "dtype": "object"},
                {"name": "location", "dtype": "object"},
                {"name": "salary", "dtype": "float64"},
                {"name": "promotion_count", "dtype": "int64"},
                {"name": "last_promotion_date", "dtype": "object"},
            ],
        },
        {
            "name": "weather",
            "columns": [
                {"name": "weather_id", "dtype": "int64"},
                {"name": "date", "dtype": "object"},
                {"name": "location", "dtype": "object"},
                {"name": "temperature", "dtype": "float64"},
            ],
        },
    ]

    compact = compact_datasets_meta(datasets_meta)
    assert "employees: employee_id(int64)" in compact
    assert "weather: weather_id(int64)" in compact

    assert try_fast_intent("Highest temperature of all cities", datasets_meta)["dataset"] == "weather"
    emp_fast = try_fast_intent("show the employees got promotion in the month of october", datasets_meta)
    assert emp_fast is not None and emp_fast["dataset"] == "employees" and emp_fast["analysis_type"] == "top_n"
    assert try_fast_intent("top 5 employees in Vijayawada", datasets_meta)["dataset"] == "employees"
    # Pronouns/ambiguous prompts return None so LLM handles context
    assert try_fast_intent("group it by department", datasets_meta) is None
