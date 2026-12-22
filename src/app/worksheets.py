"""The worksheets, and marking what was drawn on them.

A worksheet here is a printed scene and its tasks, in `strata_python.pen_canvas`'s terms (the objects a pupil can
colour, ring or join, the regions to draw in, and the rule for each task), plus `art`: the print that is not an object
(words, stalks, berries), which the web app draws under them. strata-react's `PenCanvas` draws and records; only the
server judges, and the browser never gets a rule. The scene is this app's own; scripts and pictures from published
schemes are copyrighted and do not belong in the repo."""

import datetime
import json
import math
from typing import Any, Literal

from pydantic import BaseModel, Field, TypeAdapter, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session
from strata_python import pen_canvas
from strata_python.contracts import ApiModel
from strata_python.ink_recording import InkRecording

from app import settings
from app.models import Answer

# What `PenCanvas` will record at most. Checked here too, as the whole response is kept, unknown keys and all.
MAX_RESPONSE_BYTES = 1_000_000
# The raw recording is every sample the pen gave: a few minutes of a fast pen.
MAX_RECORDING_BYTES = 4_000_000


SheetKind = Literal["worksheet", "trace", "colour"]


class Art(ApiModel):
    """One printed thing that is not an object of the scene."""

    kind: Literal["label", "stalk", "string", "berries", "digit"]
    x: float
    y: float
    r: float = 0
    text: str = ""
    count: int = 0


class Question(ApiModel):
    id: str
    ask: str


class WorksheetOut(ApiModel):
    """A worksheet as the browser gets it: no answers."""

    id: str
    title: str
    kind: SheetKind
    art: list[Art]
    questions: list[Question]
    stimulus: dict[str, Any]  # strata-react's `PenCanvasStimulus`


class Measure(ApiModel):
    """One thing a tracing or colouring is scored on, as a share of 1."""

    label: str
    share: float


# The facts `pen_canvas` gives that a person is told, in the words they are told in.
MEASURES = {
    "trace": {"precision": "Stayed on the line", "coverage": "Went all the way"},
    "shade": {"inside": "Stayed inside", "coverage": "Filled in"},
}


class Result(ApiModel):
    part: str
    correct: bool
    reason: str | None
    measures: list[Measure] = Field(
        default_factory=list[Measure]
    )  # none for tasks that are only right or wrong, and on answers kept before this


class Marked(ApiModel):
    results: list[Result]
    message: str
    highlight: list[str]
    answer_id: int | None  # None when recording is off


class AnswerIn(BaseModel):
    recording: dict[str, Any] | None = None  # the raw `strata.ink` recording, kept with the answer
    response: dict[str, Any]  # PenCanvas's `canvas` response: every event, rubbed-out lines included

    @field_validator("response")
    @classmethod
    def _bounded(cls, response: dict[str, Any]) -> dict[str, Any]:
        if len(json.dumps(response, separators=(",", ":"))) > MAX_RESPONSE_BYTES:
            raise ValueError("the answer is too large")
        return response

    @field_validator("recording")
    @classmethod
    def _readable(cls, recording: dict[str, Any] | None) -> dict[str, Any] | None:
        if recording is not None:
            if len(json.dumps(recording, separators=(",", ":"))) > MAX_RECORDING_BYTES:
                raise ValueError("the recording is too large")
            InkRecording.model_validate(recording)
        return recording


class Sheet:
    def __init__(
        self,
        ident: str,
        title: str,
        params: pen_canvas.CanvasParams,
        art: list[Art],
        questions: list[Question],
        kind: SheetKind = "worksheet",
    ) -> None:
        self.kind: SheetKind = kind
        self.id, self.title, self.params, self.art, self.questions = ident, title, params, art, questions


def circle_points(x: float, y: float, r: float, steps: int, start: float = 0) -> list[tuple[float, float]]:
    """A circle as a polygon, clockwise on screen from `start` radians (0 is three o'clock), not closed."""
    turn = [start + math.tau * i / steps for i in range(steps)]
    return [(round(x + r * math.cos(a), 1), round(y + r * math.sin(a), 1)) for a in turn]


def _circle(key: str, kind: str, x: float, y: float, r: float) -> pen_canvas.SceneObject:
    return pen_canvas.SceneObject(id=key, kind=kind, shape=circle_points(x, y, r, 32))


# Where this sheet is more or less forgiving than the library's defaults. First guesses: none has been tried on a child.
# A stick gone over again, however late, is still one stick; a line struck across others is its own.
STICKS = pen_canvas.Tolerances(merge_angle=25, merge_overlap=0.6, merge_ms=1e12)
# The colour on top is the one the child sees.
COLOURING = pen_canvas.Tolerances(overpaint=True)
# A ring drawn in two or three goes is still a ring.
RINGS = pen_canvas.Tolerances(ring_join=25)


def _picnic() -> Sheet:
    art: list[Art] = []
    objects: list[pen_canvas.SceneObject] = []

    art.append(Art(kind="label", x=40, y=50, text="1  Draw 4 sticks in the box."))

    art.append(Art(kind="label", x=520, y=50, text="2  Colour 2 apples red."))
    for i in range(5):
        x, y = 560 + 95 * i, 160
        art.append(Art(kind="stalk", x=x, y=y, r=40))
        objects.append(_circle(f"apple{i + 1}", "apple", x, y, 40))

    art.append(Art(kind="label", x=40, y=320, text="3  Ring the biggest balloon."))
    for key, x, r in (("small", 90, 32), ("big", 210, 60), ("middle", 350, 45)):
        art.append(Art(kind="string", x=x, y=420, r=r))
        objects.append(_circle(key, "balloon", x, 420, r))

    art.append(Art(kind="label", x=520, y=320, text="4  Join each group to its number."))
    for key, count, y in (("two", 2, 390), ("four", 4, 500), ("three", 3, 610)):
        art.append(Art(kind="berries", x=600, y=y, count=count))
        objects.append(_circle(f"group-{key}", "group", 600, y, 55))
    for key, count, y in (("three", 3, 390), ("two", 2, 500), ("four", 4, 610)):
        art.append(Art(kind="digit", x=900, y=y, text=str(count)))
        objects.append(_circle(f"number-{key}", "number", 900, y, 42))

    names = ("two", "three", "four")
    params = pen_canvas.CanvasParams(
        scene=pen_canvas.Scene(
            objects=objects,
            regions=[pen_canvas.SceneRegion(id="box", polygon=[(40, 70), (440, 70), (440, 260), (40, 260)])],
        ),
        tools=["pen", "fill", "eraser"],
        inks=["black", "red", "green", "blue"],
        tasks=[
            pen_canvas.PlaceTask(id="sticks", region="box", count=4, tolerances=STICKS),
            # "ignore": a ring drawn tightly round a balloon would otherwise read as a balloon coloured by mistake.
            pen_canvas.ColourTask(
                id="apples",
                targets=[f"apple{i}" for i in range(1, 6)],
                rule=pen_canvas.ColourRule(counts={"red": 2}),
                others="ignore",
                tolerances=COLOURING,
            ),
            pen_canvas.SelectTask(
                id="balloon", targets=["small", "big", "middle"], correct=["big"], mark="ring", tolerances=RINGS
            ),
            pen_canvas.JoinTask(
                id="groups",
                left=[f"group-{n}" for n in names],
                right=[f"number-{n}" for n in names],
                pairs=[(f"group-{n}", f"number-{n}") for n in names],
            ),
        ],
    )
    questions = [
        Question(id="sticks", ask="Draw 4 sticks"),
        Question(id="apples", ask="Colour 2 apples red"),
        Question(id="balloon", ask="Ring the biggest balloon"),
        Question(id="groups", ask="Join each group to its number"),
    ]
    return Sheet("picnic", "Picnic", params, art, questions)


SHEETS: dict[str, Sheet] = {s.id: s for s in [_picnic()]}


def everything(sheets: dict[str, Sheet] | None = None) -> list[WorksheetOut]:
    return [
        WorksheetOut(
            id=s.id,
            title=s.title,
            kind=s.kind,
            art=s.art,
            questions=s.questions,
            stimulus=pen_canvas.stimulus(s.params),
        )
        for s in (SHEETS if sheets is None else sheets).values()
    ]


def sheet(worksheet_id: str) -> Sheet:
    # Imported here: the exercises are built from this module's `Sheet`.
    from app.exercises import EXERCISES

    found = SHEETS.get(worksheet_id) or EXERCISES.get(worksheet_id)
    if found is None:
        raise KeyError(f"There is no worksheet {worksheet_id}.")
    return found


def _score(worksheet_id: str, response: dict[str, Any]) -> list[Result]:
    """Raises `pen_canvas.InkError` (a ValueError, so a 400) for a response that cannot be read."""
    tasks = pen_canvas.interpret(sheet(worksheet_id).params, response).tasks
    return [
        Result(
            part=t.id,
            correct=t.passed,
            reason=t.reason,
            measures=[
                Measure(label=label, share=t.facts[fact])
                for fact, label in MEASURES.get(t.type, {}).items()
                if fact in t.facts
            ],
        )
        for t in tasks
    ]


def mark(db: Session, worksheet_id: str, answer: AnswerIn) -> Marked:
    """Mark a worksheet, and keep the answer unless recording is off."""
    params = sheet(worksheet_id).params
    results = _score(worksheet_id, answer.response)
    said = pen_canvas.feedback(params, answer.response)
    row_id = None
    if settings.recording():
        row = Answer(
            worksheet=worksheet_id,
            drawing="",  # held a stroke list before the event log; a row that has one is not re-marked
            events=json.dumps(answer.response),
            recording=None if answer.recording is None else json.dumps(answer.recording, separators=(",", ":")),
            results=TypeAdapter(list[Result]).dump_json(results).decode(),
            created=datetime.datetime.now(datetime.UTC),
        )
        db.add(row)
        db.commit()
        row_id = row.id
    return Marked(results=results, message=said["message"], highlight=said["highlight"], answer_id=row_id)


class Kept(ApiModel):
    """A kept answer, with how it was marked then and how it marks now."""

    id: int
    worksheet: str
    response: dict[str, Any]
    then: list[Result]
    now: list[Result]


def answers(db: Session) -> list[Kept]:
    """Every kept answer, oldest first, marked again with today's rules: how a change to them is tested on real strokes."""
    then = TypeAdapter(list[Result])
    out: list[Kept] = []
    for row in db.scalars(select(Answer).where(Answer.drawing == "").order_by(Answer.id)):
        response = json.loads(row.events)
        out.append(
            Kept(
                id=row.id,
                worksheet=row.worksheet,
                response=response,
                then=then.validate_json(row.results),
                now=_score(row.worksheet, response),
            )
        )
    return out
