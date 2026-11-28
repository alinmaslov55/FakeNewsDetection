"""Thread-safe JSONL persistence layer for user credibility feedback."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import threading
import uuid

from backend.schemas import FeedbackRequest, FeedbackResponse

FEEDBACK_FILE_PATH = Path(__file__).resolve().parent.parent / "data" / "feedback.jsonl"
_FEEDBACK_WRITE_LOCK = threading.Lock()


def record_feedback(
    payload: FeedbackRequest,
    *,
    feedback_path: Path | None = None,
) -> FeedbackResponse:
    """Persist a validated feedback submission to a JSONL file safely across threads."""
    target_path = feedback_path if feedback_path is not None else FEEDBACK_FILE_PATH
    entry_id = str(uuid.uuid4())
    timestamp = datetime.now(timezone.utc).isoformat()

    record = {
        "id": entry_id,
        "timestamp": timestamp,
        **payload.model_dump(exclude_none=True),
    }
    serialized_line = json.dumps(record, ensure_ascii=False)

    with _FEEDBACK_WRITE_LOCK:
        target_path.parent.mkdir(parents=True, exist_ok=True)
        with target_path.open("a", encoding="utf-8") as handle:
            handle.write(f"{serialized_line}\n")

    return FeedbackResponse(
        id=entry_id,
        status="recorded",
        timestamp=timestamp,
    )
