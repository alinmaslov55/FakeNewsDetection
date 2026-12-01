from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
import uuid

from fastapi.testclient import TestClient

import backend.app as app_module
import backend.feedback as feedback_module

client = TestClient(app_module.app)


def test_submit_feedback_agree_persists_jsonl(monkeypatch, tmp_path):
    feedback_file = tmp_path / "nested" / "feedback.jsonl"
    monkeypatch.setattr(feedback_module, "FEEDBACK_FILE_PATH", feedback_file)

    response = client.post(
        "/api/feedback",
        json={
            "predictedVerdict": "REAL",
            "userFeedback": "AGREE",
        },
    )

    assert response.status_code == 201
    body = response.json()
    parsed_uuid = uuid.UUID(body["id"])
    assert parsed_uuid.version == 4
    assert body["status"] == "recorded"
    parsed_ts = datetime.fromisoformat(body["timestamp"])
    assert parsed_ts.tzinfo is not None

    lines = feedback_file.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 1
    saved = json.loads(lines[0])
    assert saved["id"] == body["id"]
    assert saved["timestamp"] == body["timestamp"]
    assert saved["predictedVerdict"] == "REAL"
    assert saved["userFeedback"] == "AGREE"
    assert "comment" not in saved


def test_submit_feedback_disagree_with_context(monkeypatch, tmp_path):
    feedback_file = tmp_path / "feedback.jsonl"
    monkeypatch.setattr(feedback_module, "FEEDBACK_FILE_PATH", feedback_file)

    response = client.post(
        "/api/feedback",
        json={
            "predictedVerdict": "FAKE",
            "userFeedback": "DISAGREE",
            "comment": "  Verified official press release.  ",
            "url": "https://example.com/official-release",
            "text": "Official agency statement confirming the quarterly figures.",
            "confidence": 0.7821,
        },
    )

    assert response.status_code == 201
    lines = feedback_file.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 1
    saved = json.loads(lines[0])
    assert saved["predictedVerdict"] == "FAKE"
    assert saved["userFeedback"] == "DISAGREE"
    assert saved["comment"] == "Verified official press release."
    assert saved["url"] == "https://example.com/official-release"
    assert saved["text"] == "Official agency statement confirming the quarterly figures."
    assert saved["confidence"] == 0.7821


def test_submit_feedback_validation_errors():
    # Invalid predictedVerdict
    assert (
        client.post(
            "/api/feedback",
            json={"predictedVerdict": "UNKNOWN", "userFeedback": "AGREE"},
        ).status_code
        == 422
    )
    # Invalid userFeedback
    assert (
        client.post(
            "/api/feedback",
            json={"predictedVerdict": "REAL", "userFeedback": "MAYBE"},
        ).status_code
        == 422
    )
    # Missing required fields
    assert client.post("/api/feedback", json={}).status_code == 422
    # Comment exceeding max_length (1000)
    assert (
        client.post(
            "/api/feedback",
            json={
                "predictedVerdict": "FAKE",
                "userFeedback": "AGREE",
                "comment": "x" * 1001,
            },
        ).status_code
        == 422
    )
    # Confidence out of [0.0, 1.0]
    assert (
        client.post(
            "/api/feedback",
            json={
                "predictedVerdict": "REAL",
                "userFeedback": "AGREE",
                "confidence": 1.25,
            },
        ).status_code
        == 422
    )


def test_submit_feedback_concurrent_writes_are_clean(monkeypatch, tmp_path):
    feedback_file = tmp_path / "concurrent_feedback.jsonl"
    monkeypatch.setattr(feedback_module, "FEEDBACK_FILE_PATH", feedback_file)

    total_requests = 20

    def _send(index: int) -> int:
        resp = client.post(
            "/api/feedback",
            json={
                "predictedVerdict": "FAKE" if index % 2 == 0 else "REAL",
                "userFeedback": "DISAGREE" if index % 3 == 0 else "AGREE",
                "comment": f"Concurrent entry #{index}",
            },
        )
        return resp.status_code

    with ThreadPoolExecutor(max_workers=8) as pool:
        statuses = list(pool.map(_send, range(total_requests)))

    assert all(code == 201 for code in statuses)
    lines = feedback_file.read_text(encoding="utf-8").splitlines()
    assert len(lines) == total_requests

    records = [json.loads(line) for line in lines]
    assert len({record["id"] for record in records}) == total_requests
