"""
Tests for Multi-Turn Conversational Chat with Context Retention:
  - Session creation, unique conversation_id, chronological ordering
  - 8+ consecutive follow-up turns & context-window summarization
  - Contextual reference resolution ("it", "first application", "advantages", "technologies")
  - Topic shift detection without mixing unrelated conversations
  - Multi-user & multi-session isolation
  - HPC/HTC workflow execution + result reuse without unnecessary re-execution
"""
import pandas as pd
import pytest

from app.core.config import settings
from app.services import llm_service as llm_module


@pytest.fixture
def chat_llm(monkeypatch):
    """Stateful mock LLM that echoes/inspects conversation history passed to llm_service.chat."""
    calls = []

    async def fake_chat(messages, system=None):
        calls.append({"messages": list(messages), "system": system})
        latest = messages[-1]["content"]
        history_text = " ".join(m["content"].lower() for m in messages[:-1])
        lower = latest.lower()

        if "what is hpc" in lower:
            return (
                "HPC stands for High Performance Computing. It uses multiple processors "
                "to solve complex computational problems."
            )
        if "applications" in lower and "high performance computing" in history_text:
            return (
                "HPC is used in: 1. Weather forecasting, 2. Scientific simulations, "
                "3. Medical research, and 4. AI model training."
            )
        if "first application" in lower and "weather forecasting" in history_text:
            return (
                "Weather forecasting uses HPC to process large amounts of atmospheric data "
                "and perform complex simulations to predict weather conditions."
            )
        if "technologies" in lower and "weather forecasting" in history_text:
            return (
                "For weather forecasting, HPC systems commonly use parallel computing, "
                "numerical weather prediction models, and large-scale data processing."
            )
        if "advantages" in lower and ("weather forecasting" in history_text or "hpc" in history_text):
            return "Advantages include faster predictions, higher spatial resolution, and early storm warnings."
        if "previous result" in lower or "highest" in lower:
            if system and "Retained workflow context" in system:
                return f"Using retained workflow context ({len(messages)} msgs in window): {system.split('Retained workflow context:')[-1][:200]}"
        if "sql window" in lower:
            return "SQL window functions compute aggregates across partitions without collapsing rows."
        return f"Contextual reply (history_len={len(messages)}): {latest}"

    async def fake_generate(prompt, system=None):
        return "Summary: Discussed HPC, weather forecasting, and related technologies."

    async def fake_generate_json(prompt, system=None):
        lower = prompt.split("Available datasets:")[0].lower()
        dataset = "weather" if "weather" in lower or "city" in lower else "employees"
        analysis_type = "groupby" if "by" in lower or "group" in lower else "summary"
        group_by = "city" if dataset == "weather" else "department"
        target_col = "temperature_c" if dataset == "weather" else "salary"
        return {
            "goal": "Analyze dataset from conversational turn",
            "dataset": dataset,
            "analysis_type": analysis_type,
            "target_columns": [target_col],
            "group_by": group_by if analysis_type == "groupby" else None,
            "output_format": "chart",
        }

    monkeypatch.setattr(llm_module.llm_service, "chat", fake_chat)
    monkeypatch.setattr(llm_module.llm_service, "generate", fake_generate)
    monkeypatch.setattr(llm_module.llm_service, "generate_json", fake_generate_json)
    return calls


@pytest.fixture
def sample_datasets(client, auth_headers, tmp_path, monkeypatch):
    emp_df = pd.DataFrame({
        "department": ["Engineering", "Engineering", "Sales", "HR"],
        "salary": [120000, 140000, 90000, 80000],
    })
    weather_df = pd.DataFrame({
        "city": ["Austin", "Seattle", "Austin", "Seattle"],
        "temperature_c": [30.0, 18.0, 32.0, 20.0],
    })
    emp_df.to_csv(tmp_path / "employees.csv", index=False)
    weather_df.to_csv(tmp_path / "weather.csv", index=False)
    monkeypatch.setattr(settings, "DATASET_DIR", str(tmp_path))
    resp = client.post("/api/v1/datasets/rescan", headers=auth_headers)
    assert resp.status_code == 200


def _register_and_login(client, email: str, password: str = "secret123"):
    client.post("/api/v1/auth/register", json={"email": email, "password": password})
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_multiturn_example_and_10_consecutive_followups(client, auth_headers, chat_llm):
    # Turn 1: auto-creates unique conversation_id
    r1 = client.post("/api/v1/chat/messages", json={"message": "What is HPC?"}, headers=auth_headers)
    assert r1.status_code == 200
    cid = r1.json()["conversation_id"]
    assert cid
    assert "High Performance Computing" in r1.json()["assistant_message"]["content"]

    # Turn 2: contextual pronoun "its"
    r2 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "message": "What are its applications?"},
        headers=auth_headers,
    )
    assert r2.status_code == 200
    assert "Weather forecasting" in r2.json()["assistant_message"]["content"]

    # Turn 3: ordinal reference "first application"
    r3 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "message": "Explain the first application in detail."},
        headers=auth_headers,
    )
    assert r3.status_code == 200
    assert "Weather forecasting uses HPC" in r3.json()["assistant_message"]["content"]

    # Turn 4: nested reference "it" -> weather forecasting
    r4 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "message": "What technologies are used for it?"},
        headers=auth_headers,
    )
    assert r4.status_code == 200
    assert "parallel computing" in r4.json()["assistant_message"]["content"]

    # Turn 5: "What about its advantages?"
    r5 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "message": "What about its advantages?"},
        headers=auth_headers,
    )
    assert r5.status_code == 200
    assert "faster predictions" in r5.json()["assistant_message"]["content"].lower()

    # Turns 6-10: verify context-window trimming + summarization kicks in after > 8 messages
    for idx in range(6, 11):
        ri = client.post(
            "/api/v1/chat/messages",
            json={"conversation_id": cid, "message": f"Follow-up question #{idx} about it"},
            headers=auth_headers,
        )
        assert ri.status_code == 200

    # Latest LLM call should have bounded recent messages (<= 9) AND summary populated
    last_call = chat_llm[-1]
    assert len(last_call["messages"]) <= 9
    assert "Earlier conversation summary:" in (last_call["system"] or "")

    # Verify all 20 messages stored chronologically in session detail
    detail = client.get(f"/api/v1/chat/sessions/{cid}", headers=auth_headers)
    assert detail.status_code == 200
    msgs = detail.json()["messages"]
    assert len(msgs) == 20
    assert [m["role"] for m in msgs[:4]] == ["user", "assistant", "user", "assistant"]
    assert msgs[0]["content"] == "What is HPC?"
    assert msgs[2]["content"] == "What are its applications?"


def test_topic_shift_detection(client, auth_headers, chat_llm):
    r1 = client.post("/api/v1/chat/messages", json={"message": "What is HPC?"}, headers=auth_headers)
    cid = r1.json()["conversation_id"]
    assert r1.json()["topic_shifted"] is False

    r2 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "message": "Explain SQL window functions"},
        headers=auth_headers,
    )
    assert r2.status_code == 200
    assert r2.json()["topic_shifted"] is True
    assert "sql" in (r2.json()["active_topic"] or "").lower()
    assert "window functions" in r2.json()["assistant_message"]["content"].lower()


def test_session_and_user_isolation(client, chat_llm):
    headers_a = _register_and_login(client, "user_a@example.com")
    headers_b = _register_and_login(client, "user_b@example.com")

    # User A has two separate sessions
    s1 = client.post("/api/v1/chat/sessions", json={"title": "HPC Session"}, headers=headers_a).json()
    s2 = client.post("/api/v1/chat/sessions", json={"title": "Other Session"}, headers=headers_a).json()
    assert s1["conversation_id"] != s2["conversation_id"]

    client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": s1["conversation_id"], "message": "What is HPC?"},
        headers=headers_a,
    )
    r_s2 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": s2["conversation_id"], "message": "What are its applications?"},
        headers=headers_a,
    )
    # Session 2 has no HPC history, so it must NOT leak Session 1's HPC context
    assert "Weather forecasting" not in r_s2.json()["assistant_message"]["content"]

    # User B cannot see, access, append to, or delete User A's sessions
    assert client.get("/api/v1/chat/sessions", headers=headers_b).json() == []
    assert client.get(f"/api/v1/chat/sessions/{s1['conversation_id']}", headers=headers_b).status_code == 404
    assert (
        client.post(
            "/api/v1/chat/messages",
            json={"conversation_id": s1["conversation_id"], "message": "Hijack"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/chat/sessions/{s1['conversation_id']}", headers=headers_b).status_code == 404


def test_workflow_execution_and_previous_result_reuse(client, auth_headers, sample_datasets, chat_llm):
    # Turn 1: triggers full multi-agent dataset workflow
    r1 = client.post(
        "/api/v1/chat/messages",
        json={"message": "Show me average salary by department on employees dataset"},
        headers=auth_headers,
    )
    assert r1.status_code == 200
    body1 = r1.json()
    cid = body1["conversation_id"]
    assert body1["mode"] == "dataset_workflow"
    assert body1["reused_previous_result"] is False
    assert body1["workflow_context"]["dataset"] == "employees"
    first_job_id = body1["workflow_context"]["job_id"]
    assert first_job_id is not None

    jobs_after_1 = client.get("/api/v1/jobs", headers=auth_headers).json()
    assert len(jobs_after_1) == 1

    # Turn 2: follow-up asking for previous result -> MUST reuse without creating a new job
    r2 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "message": "Show the previous result"},
        headers=auth_headers,
    )
    assert r2.status_code == 200
    body2 = r2.json()
    assert body2["mode"] == "previous_result_followup"
    assert body2["reused_previous_result"] is True
    assert len(client.get("/api/v1/jobs", headers=auth_headers).json()) == 1

    # Turn 3: follow-up question about highest group -> still reuses without new job
    r3 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "message": "Which department had the highest value?"},
        headers=auth_headers,
    )
    assert r3.status_code == 200
    assert r3.json()["reused_previous_result"] is True
    assert len(client.get("/api/v1/jobs", headers=auth_headers).json()) == 1

    # Turn 4: follow-up asking to re-run with Spark -> triggers new Spark job
    r4 = client.post(
        "/api/v1/chat/messages",
        json={
            "conversation_id": cid,
            "message": "Now run it using Spark",
            "processing_paradigm": "spark",
        },
        headers=auth_headers,
    )
    assert r4.status_code == 200
    assert r4.json()["mode"] == "dataset_workflow"
    assert r4.json()["workflow_context"]["processing_paradigm"] == "spark"
    assert len(client.get("/api/v1/jobs", headers=auth_headers).json()) == 2


def test_hpc_tool_followup_and_offline_fallback(client, auth_headers, monkeypatch):
    # Force Ollama chat to fail so we verify graceful offline contextual fallback too
    async def failing_chat(messages, system=None):
        raise RuntimeError("Ollama offline")

    monkeypatch.setattr(llm_module.llm_service, "chat", failing_chat)

    r1 = client.post("/api/v1/chat/messages", json={"message": "What is HPC?"}, headers=auth_headers)
    cid = r1.json()["conversation_id"]
    assert "High Performance Computing" in r1.json()["assistant_message"]["content"]

    r2 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "message": "What are its applications?"},
        headers=auth_headers,
    )
    assert "Weather forecasting" in r2.json()["assistant_message"]["content"]

    r3 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "message": "Explain the first application in detail."},
        headers=auth_headers,
    )
    assert "Weather forecasting" in r3.json()["assistant_message"]["content"]

    r4 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "message": "What technologies are used for it?"},
        headers=auth_headers,
    )
    assert "Numerical Weather Prediction" in r4.json()["assistant_message"]["content"]

    # HPC tool context retention: Amdahl parallel_fraction preserved across turns
    h1 = client.post(
        "/api/v1/chat/messages",
        json={"message": "Calculate Amdahl speedup for parallel_fraction=0.9 on 16 cores"},
        headers=auth_headers,
    )
    hcid = h1.json()["conversation_id"]
    assert h1.json()["mode"] == "hpc_tool"
    assert "16" in h1.json()["assistant_message"]["content"]

    h2 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": hcid, "message": "What about 64 cores?"},
        headers=auth_headers,
    )
    assert h2.status_code == 200
    assert h2.json()["mode"] == "hpc_tool"
    assert "parallel_fraction=0.9" in h2.json()["assistant_message"]["content"]
    assert "num_processors=64" in h2.json()["assistant_message"]["content"]


def test_multilanguage_and_interaction_modes_metadata(client, auth_headers, chat_llm):
    r1 = client.post(
        "/api/v1/chat/messages",
        json={
            "message": "What is HPC?",
            "language": "hi-IN",
            "interaction_mode": "speech_to_speech",
        },
        headers=auth_headers,
    )
    assert r1.status_code == 200
    body1 = r1.json()
    assert body1["user_message"]["metadata_json"]["language"] == "hi-IN"
    assert body1["user_message"]["metadata_json"]["interaction_mode"] == "speech_to_speech"
    assert body1["assistant_message"]["metadata_json"]["language"] == "hi-IN"
    assert body1["assistant_message"]["metadata_json"]["interaction_mode"] == "speech_to_speech"
    assert "hi-IN" in (chat_llm[-1]["system"] or "")

    r2 = client.post(
        "/api/v1/chat/messages",
        json={
            "conversation_id": body1["conversation_id"],
            "message": "What are its applications?",
            "language": "te-IN",
            "interaction_mode": "speech_to_text",
        },
        headers=auth_headers,
    )
    assert r2.status_code == 200
    assert r2.json()["assistant_message"]["metadata_json"]["language"] == "te-IN"
    assert r2.json()["assistant_message"]["metadata_json"]["interaction_mode"] == "speech_to_text"
    assert "te-IN" in (chat_llm[-1]["system"] or "")


def test_job_continuation_chat_session_and_followups(client, auth_headers, sample_datasets, chat_llm):
    # Create and run a normal standalone job first
    job_resp = client.post(
        "/api/v1/jobs",
        json={"prompt": "Show me average salary by department"},
        headers=auth_headers,
    )
    assert job_resp.status_code == 201
    job_id = job_resp.json()["id"]

    # Another user cannot initialize a continuation chat for someone else's job
    other_headers = _register_and_login(client, "intruder_job@example.com")
    assert client.post(f"/api/v1/chat/jobs/{job_id}/session", headers=other_headers).status_code == 404

    # Owner gets or creates persistent continuation session seeded with job results
    s_resp = client.post(f"/api/v1/chat/jobs/{job_id}/session", headers=auth_headers)
    assert s_resp.status_code == 200
    session_data = s_resp.json()
    cid = session_data["conversation_id"]
    assert session_data["workflow_context"]["source_job_id"] == job_id
    assert session_data["workflow_context"]["dataset"] == "employees"
    assert session_data["workflow_context"]["metrics"]

    # Repeated call returns the exact same persistent session
    s_resp2 = client.post(f"/api/v1/chat/jobs/{job_id}/session", headers=auth_headers)
    assert s_resp2.status_code == 200
    assert s_resp2.json()["conversation_id"] == cid

    # Follow-up question reuses job result without creating a duplicate job
    f1 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "job_id": job_id, "message": "Which department had the highest value?"},
        headers=auth_headers,
    )
    assert f1.status_code == 200
    assert f1.json()["mode"] == "previous_result_followup"
    assert f1.json()["reused_previous_result"] is True
    assert len(client.get("/api/v1/jobs", headers=auth_headers).json()) == 1

    # Ordinal/subset follow-ups also reuse retained rows cleanly instead of creating new jobs
    f1b = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "job_id": job_id, "message": "What is the lowest among these?"},
        headers=auth_headers,
    )
    assert f1b.status_code == 200
    assert f1b.json()["mode"] == "previous_result_followup"
    assert f1b.json()["reused_previous_result"] is True
    assert len(client.get("/api/v1/jobs", headers=auth_headers).json()) == 1

    # Re-computation follow-up without repeating dataset name triggers a fresh dataset workflow preserving source_job_id
    f2 = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": cid, "job_id": job_id, "message": "Now run it using Spark"},
        headers=auth_headers,
    )
    assert f2.status_code == 200
    assert f2.json()["mode"] == "dataset_workflow"
    assert f2.json()["workflow_context"]["source_job_id"] == job_id
    assert len(client.get("/api/v1/jobs", headers=auth_headers).json()) == 2


def test_continuation_chat_resolves_missing_date_from_dataset(client, auth_headers, tmp_path, monkeypatch, chat_llm):
    w_df = pd.DataFrame({
        "weather_id": [1, 2, 3],
        "date": ["2025-01-10", "2026-06-26", "2025-09-01"],
        "location": ["London", "Bengaluru", "Tokyo"],
        "temperature": [14.2, 31.6, 26.1],
    })
    w_df.to_csv(tmp_path / "weather.csv", index=False)
    monkeypatch.setattr(settings, "DATASET_DIR", str(tmp_path))
    assert client.post("/api/v1/datasets/rescan", headers=auth_headers).status_code == 200

    # Simulate a legacy job whose stored output was a summary dict without row-level date
    job_resp = client.post(
        "/api/v1/jobs",
        json={"prompt": "on which day there is a highest temperature on weather dataset"},
        headers=auth_headers,
    )
    assert job_resp.status_code == 201
    jid = job_resp.json()["id"]

    # Force Job's stored result into summary shape to verify follow-up CSV lookup accuracy
    from app.core.database import SessionLocal
    from app.models.result import Result
    db = SessionLocal()
    try:
        res = db.query(Result).filter(Result.job_id == jid).first()
        res.metrics = {"row_count": 3, "numeric_summary": {"temperature": {"max": 31.6}}}
        res.chart_data = {"type": "table", "data": res.metrics}
        res.report_markdown = "Summary report."
        db.commit()
    finally:
        db.close()

    sess = client.post(f"/api/v1/chat/jobs/{jid}/session", headers=auth_headers).json()
    reply = client.post(
        "/api/v1/chat/messages",
        json={"conversation_id": sess["conversation_id"], "job_id": jid, "message": "what is the date"},
        headers=auth_headers,
    )
    assert reply.status_code == 200
    body = reply.json()
    assert body["mode"] == "previous_result_followup"
    assert "2026-06-26" in body["assistant_message"]["content"]
    assert "31.6" in body["assistant_message"]["content"]
