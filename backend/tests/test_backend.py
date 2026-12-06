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
