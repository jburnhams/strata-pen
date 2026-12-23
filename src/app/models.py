"""The app's records: SQLAlchemy models, migrated by Alembic (`src/app/migrations/`, declared in `src/app/strata-db.toml`).

Three tables: the pictures kept in the gallery, the worksheet answers kept for marking again, and every sitting. Drawings are JSON text
(`app.drawing.Drawing`), never read by SQL, so plain `Text` keeps them portable between SQLite and Postgres. Each
model change comes with a reviewed revision: `uv run strata-db revision -m "..."`, and `uv run strata-db check` (CI)
fails when models and migrations disagree."""

import datetime

from sqlalchemy import DateTime, Integer, MetaData, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, MappedAsDataclass, mapped_column
from strata_python.db import NAMING_CONVENTION


class Base(MappedAsDataclass, DeclarativeBase):
    # Written out rather than `make_base()`: ty refuses a function's result as a base class. The shared naming convention
    # gives every constraint the same name on every app and engine, so migrations never drift on a name.
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class Picture(Base):
    """A kept picture. Ids are never reused (the web app hides a removed one by id until the removal is committed),
    hence AUTOINCREMENT on SQLite."""

    __tablename__ = "pictures"
    __table_args__ = {"sqlite_autoincrement": True}  # noqa: RUF012 - SQLAlchemy reads it from the class

    id: Mapped[int] = mapped_column(Integer, primary_key=True, init=False)
    drawing: Mapped[str] = mapped_column(Text)
    thumbnail: Mapped[str] = mapped_column(Text)  # a small PNG as a data: URL, so the gallery needs no renderer
    created: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True))
    updated: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True))


class Answer(Base):
    """One checked worksheet: `PenCanvas`'s event log (in `events`), so it can be played and re-marked. `drawing` is empty,
    except on rows from before the event log, which are kept and not re-marked."""

    __tablename__ = "answers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, init=False)
    worksheet: Mapped[str] = mapped_column(String(64))
    drawing: Mapped[str] = mapped_column(Text)
    events: Mapped[str] = mapped_column(Text)
    results: Mapped[str] = mapped_column(Text)  # as marked at the time, to compare with a later marking
    created: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True))
    # The raw `strata.ink` recording (every sample, pressure, tilt, undo): what tolerances are tuned against.
    recording: Mapped[str | None] = mapped_column(Text, default=None)


class Sitting(Base):
    """One drawing, game, piece of writing or unmarked sheet, as it last was (`app.sittings`). `data` is an
    `app.drawing.Drawing`, or for a sheet `PenCanvas`'s response; `outcome` is what the app made of it."""

    __tablename__ = "sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, init=False)
    key: Mapped[str] = mapped_column(
        String(64), unique=True
    )  # the browser's name for it, so it can be brought up to date
    kind: Mapped[str] = mapped_column(String(16))
    context: Mapped[str] = mapped_column(String(64))
    data: Mapped[str] = mapped_column(Text)
    outcome: Mapped[str] = mapped_column(Text)
    created: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True))
    updated: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True))
