"""The worksheets, and marking what was drawn on them.

A worksheet here is a printed scene (`art`: what the web app draws, in sheet units) plus `strata_python.ink`'s
objects and parts (where each thing is, and what is asked of it). The browser gets the scene and the questions but not
the answers: it draws, the server judges. The scene is this app's own; scripts and pictures from published schemes are
copyrighted and do not belong in the repo."""

import datetime
import json
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import Session
from strata_python import ink
from strata_python.contracts import ApiModel

from app import settings
from app.models import Answer

WIDTH, HEIGHT = 1000, 700


class Art(ApiModel):
    """One thing printed on the sheet."""

    kind: Literal["apple", "balloon", "berries", "number", "box", "label"]
    x: float
    y: float
    r: float = 0
    width: float = 0
    height: float = 0
    text: str = ""
    count: int = 0


class Question(ApiModel):
    id: str
    ask: str


class WorksheetOut(ApiModel):
    """A worksheet as the browser gets it: no answers."""

    id: str
    title: str
    width: float
    height: float
    art: list[Art]
    questions: list[Question]


class Marked(ApiModel):
    results: list[ink.PartResult]
    answer_id: int | None  # None when recording is off


class AnswerIn(BaseModel):
    drawing: ink.Drawing
    # The page's log of changes (add, remove), rubbed-out lines included: kept for playback, never marked.
    events: Annotated[list[dict[str, Any]], Field(max_length=10_000)] = Field(default_factory=list[dict[str, Any]])


def _disc(key: str, x: float, y: float, r: float) -> ink.SheetObject:
    return ink.SheetObject(id=key, area=ink.Disc(x=x, y=y, r=r))


def _picnic() -> tuple[ink.Worksheet, list[Art]]:
    art: list[Art] = []
    objects: list[ink.SheetObject] = []

    art.append(Art(kind="label", x=40, y=50, text="1  Draw 4 sticks in the box."))
    art.append(Art(kind="box", x=40, y=70, width=400, height=190))

    art.append(Art(kind="label", x=520, y=50, text="2  Colour 2 apples red."))
    for i in range(5):
        x, y = 560 + 95 * i, 160
        art.append(Art(kind="apple", x=x, y=y, r=40))
        objects.append(_disc(f"apple{i + 1}", x, y, 40))

    art.append(Art(kind="label", x=40, y=320, text="3  Ring the biggest balloon."))
    for key, x, r in (("small", 90, 32), ("big", 210, 60), ("middle", 350, 45)):
        art.append(Art(kind="balloon", x=x, y=420, r=r))
        objects.append(_disc(key, x, 420, r))

    art.append(Art(kind="label", x=520, y=320, text="4  Join each group to its number."))
    for key, count, y in (("two", 2, 390), ("four", 4, 500), ("three", 3, 610)):
        art.append(Art(kind="berries", x=600, y=y, r=50, count=count))
        objects.append(_disc(f"group-{key}", 600, y, 55))
    for key, count, y in (("three", 3, 390), ("two", 2, 500), ("four", 4, 610)):
        art.append(Art(kind="number", x=900, y=y, r=40, text=str(count)))
        objects.append(_disc(f"number-{key}", 900, y, 42))

    sheet = ink.Worksheet(
        id="picnic",
        title="Picnic",
        width=WIDTH,
        height=HEIGHT,
        objects=objects,
        parts=[
            ink.CountMarks(id="sticks", ask="Draw 4 sticks", area=ink.Box(x0=40, y0=70, x1=440, y1=260), expected=4),
            ink.ColourObjects(
                id="apples",
                ask="Colour 2 apples red",
                objects=[f"apple{i}" for i in range(1, 6)],
                count=2,
                colour="red",
            ),
            ink.RingObjects(
                id="balloon", ask="Ring the biggest balloon", objects=["small", "big", "middle"], correct=["big"]
            ),
            ink.JoinObjects(
                id="groups",
                ask="Join each group to its number",
                pairs={f"group-{n}": f"number-{n}" for n in ("two", "three", "four")},
            ),
        ],
    )
    return sheet, art


SHEETS: dict[str, tuple[ink.Worksheet, list[Art]]] = {s.id: (s, art) for s, art in [_picnic()]}


def everything() -> list[WorksheetOut]:
    return [
        WorksheetOut(
            id=s.id,
            title=s.title,
            width=s.width,
            height=s.height,
            art=art,
            questions=[Question(id=p.id, ask=p.ask) for p in s.parts],
        )
        for s, art in SHEETS.values()
    ]


def sheet(worksheet_id: str) -> ink.Worksheet:
    if worksheet_id not in SHEETS:
        raise KeyError(f"There is no worksheet {worksheet_id}.")
    return SHEETS[worksheet_id][0]


def mark(db: Session, worksheet_id: str, answer: AnswerIn) -> Marked:
    """Mark a worksheet, and keep the answer unless recording is off."""
    results = ink.score(sheet(worksheet_id), answer.drawing)
    if not settings.recording():
        return Marked(results=results, answer_id=None)
    row = Answer(
        worksheet=worksheet_id,
        drawing=answer.drawing.model_dump_json(exclude_none=True),
        events=json.dumps(answer.events),
        results=TypeAdapter(list[ink.PartResult]).dump_json(results).decode(),
        created=datetime.datetime.now(datetime.UTC),
    )
    db.add(row)
    db.commit()
    return Marked(results=results, answer_id=row.id)


class Kept(ApiModel):
    """A kept answer, with how it was marked then and how it marks now."""

    id: int
    worksheet: str
    drawing: ink.Drawing
    events: list[dict[str, Any]]
    then: list[ink.PartResult]
    now: list[ink.PartResult]


def answers(db: Session) -> list[Kept]:
    """Every kept answer, oldest first, marked again with today's tolerances: how a change to them is tested on real strokes."""
    then = TypeAdapter(list[ink.PartResult])
    out: list[Kept] = []
    for row in db.scalars(select(Answer).order_by(Answer.id)):
        drawing = ink.Drawing.model_validate_json(row.drawing)
        out.append(
            Kept(
                id=row.id,
                worksheet=row.worksheet,
                drawing=drawing,
                events=json.loads(row.events),
                then=then.validate_json(row.results),
                now=ink.score(sheet(row.worksheet), drawing),
            )
        )
    return out
