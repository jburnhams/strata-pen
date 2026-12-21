"""The gallery: keeping, listing and removing pictures.

Functions that touch records take the caller's `Session` and commit their own writes, so they read the same from the
server, the CLI and a test. The answers are `ApiModel`s, which the routes declare, so the web app's types are generated
from them."""

import datetime
from typing import Annotated

from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from strata_python.contracts import ApiModel
from strata_python.ink import Drawing

from app.models import Picture

# A 320 px PNG is some tens of kilobytes; this refuses something that is not a thumbnail at all.
MAX_THUMBNAIL = 500_000


class PictureIn(BaseModel):
    drawing: Drawing
    thumbnail: Annotated[str, Field(max_length=MAX_THUMBNAIL, pattern=r"^data:image/png;base64,[A-Za-z0-9+/=]*$")]


class PictureSummary(ApiModel):
    id: int
    thumbnail: str
    updated: datetime.datetime


class PictureOut(PictureSummary):
    drawing: Drawing


def utc(t: datetime.datetime) -> datetime.datetime:
    """SQLite keeps no zone, so its times come back naive; every time stored here is UTC."""
    return t.replace(tzinfo=datetime.UTC) if t.tzinfo is None else t.astimezone(datetime.UTC)


def _summary(row: Picture) -> PictureSummary:
    return PictureSummary(id=row.id, thumbnail=row.thumbnail, updated=utc(row.updated))


def _row(db: Session, picture_id: int) -> Picture:
    row = db.get(Picture, picture_id)
    if row is None:
        raise KeyError(f"There is no picture {picture_id}.")
    return row


def everything(db: Session) -> list[PictureSummary]:
    """Every kept picture, the one worked on last first."""
    rows = db.scalars(select(Picture).order_by(Picture.updated.desc(), Picture.id.desc()))
    return [_summary(r) for r in rows]


def get(db: Session, picture_id: int) -> PictureOut:
    row = _row(db, picture_id)
    return PictureOut(**_summary(row).model_dump(), drawing=Drawing.model_validate_json(row.drawing))


def keep(db: Session, picture: PictureIn, picture_id: int | None = None) -> PictureSummary:
    """Keep a new picture, or keep changes to one. KeyError (a 404) when `picture_id` names none."""
    now = datetime.datetime.now(datetime.UTC)
    drawing = picture.drawing.model_dump_json(exclude_none=True)
    if picture_id is None:
        row = Picture(drawing=drawing, thumbnail=picture.thumbnail, created=now, updated=now)
        db.add(row)
    else:
        row = _row(db, picture_id)
        row.drawing, row.thumbnail, row.updated = drawing, picture.thumbnail, now
    db.commit()
    return _summary(row)


def remove(db: Session, picture_id: int) -> PictureSummary:
    row = _row(db, picture_id)
    gone = _summary(row)
    db.delete(row)
    db.commit()
    return gone


def count(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(Picture)) or 0
