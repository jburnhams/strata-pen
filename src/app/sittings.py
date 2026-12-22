"""Every sitting at the app, kept: one row for each drawing, guessing game, piece of writing and unmarked sheet, from
its first line to its latest. The web app sends the whole of it again after each pause, so nothing depends on a child
pressing Keep or Done. Kept only while recording is on (they are a child's drawings)."""

import datetime
import json
from typing import Any, Literal, Self

from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from strata_python.contracts import ApiModel

from app import settings
from app.drawing import Drawing
from app.models import Sitting

# The same bound as a marked answer's event log (`worksheets.MAX_RESPONSE_BYTES`), with room for a full drawing.
MAX_BYTES = 4_000_000


class SittingIn(BaseModel):
    kind: Literal["draw", "guess", "write", "sheet"]
    context: str = Field(default="", max_length=64)  # the worksheet, or what was being written
    drawing: Drawing | None = None  # what is on the sheet now
    response: dict[str, Any] | None = None  # a sheet's `PenCanvas` event log, in place of a drawing
    outcome: list[str] = Field(default_factory=list[str], max_length=200)  # what the app guessed or read, best first

    @model_validator(mode="after")
    def _bounded(self) -> Self:
        if (self.drawing is None) == (self.response is None):
            raise ValueError("send a drawing or a response")
        if len(self.model_dump_json()) > MAX_BYTES:
            raise ValueError("the sitting is too large")
        return self


class SittingKept(ApiModel):
    kept: bool  # False while recording is off


def keep(db: Session, key: str, sitting: SittingIn) -> SittingKept:
    """Start the sitting named `key`, or bring it up to date."""
    if not settings.recording():
        return SittingKept(kept=False)
    now = datetime.datetime.now(datetime.UTC)
    content = sitting.response if sitting.drawing is None else sitting.drawing.model_dump(exclude_none=True)
    data = json.dumps(content, separators=(",", ":"))
    outcome = json.dumps(sitting.outcome)
    found = select(Sitting).where(Sitting.key == key)
    row = db.scalar(found)
    if row is None:
        db.add(Sitting(key, sitting.kind, sitting.context, data, outcome, created=now, updated=now))
        try:
            db.commit()
            return SittingKept(kept=True)
        except IntegrityError:  # two sends of a new sitting at once: the other made the row
            db.rollback()
            row = db.scalars(found).one()
    row.context, row.data, row.outcome, row.updated = sitting.context, data, outcome, now
    db.commit()
    return SittingKept(kept=True)
