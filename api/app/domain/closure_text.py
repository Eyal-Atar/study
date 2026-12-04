"""The push that asks what to do with an exam that is over. Pure, like the block reminder text."""

import json
from typing import Final
from uuid import UUID

from app.domain.notifications import REMINDER_URL, ReminderText, isolated_exam_name

CLOSURE_BODY: Final = "Tell me what to do with it, and I'll sort out what comes next."


def closure_text(exam_name: str) -> ReminderText:
    """Archi's evening line. The name is as stored (Hebrew stays Hebrew), cut at 80, isolated."""
    return ReminderText(
        title=f"You made it through {isolated_exam_name(exam_name)}.",
        body=CLOSURE_BODY,
    )


def closure_payload(exam_id: UUID, text: ReminderText) -> bytes:
    """The JSON the service worker reads; the tag replaces an earlier push for this exam."""
    data = {
        "title": text.title,
        "body": text.body,
        "url": REMINDER_URL,
        "tag": f"exam-closure:{exam_id}",
    }
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
