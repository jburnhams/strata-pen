"""A kept drawing, as strata-react's `SketchPad` hands it over: the shape the API takes and the database stores.

It lives here because only this app keeps free drawings. Worksheet answers are `strata_python.pen_canvas`'s event log
instead. Field names are the component's, so a stored picture opens in it unchanged."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

MAX_STROKES = 3000
MAX_POINTS = 20000


class Brush(BaseModel):
    """How a stroke looks."""

    kind: Literal["pen", "pencil", "marker", "highlighter", "brush"] = "pen"
    colour: Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")] = "#1b1b1f"
    width: Annotated[float, Field(gt=0, le=2000)] = 4
    opacity: Annotated[float, Field(ge=0, le=1)] = 1
    hardness: Annotated[float, Field(ge=0, le=1)] = 1
    nib: Literal["round", "square", "chisel"] = "round"
    nibAngle: float | None = None
    pressure: bool = False
    blend: Literal["normal", "multiply"] | None = None
    rainbow: bool | None = None


class Stroke(BaseModel):
    """One line: its points are `[x, y]`, `[x, y, pressure]` or `[x, y, pressure, ms since it began]`."""

    model_config = ConfigDict(allow_inf_nan=False)

    id: Annotated[str, Field(max_length=64)]
    brush: Brush
    points: Annotated[
        list[Annotated[list[float], Field(min_length=2, max_length=4)]], Field(min_length=1, max_length=MAX_POINTS)
    ]
    note: Annotated[str, Field(max_length=2000)] | None = None
    at: float | None = None
    stamp: Annotated[str, Field(max_length=500)] | None = None


class Drawing(BaseModel):
    """A drawing: its coordinate space and its strokes, bottom first."""

    model_config = ConfigDict(allow_inf_nan=False)

    width: Annotated[float, Field(gt=0, le=20000)]
    height: Annotated[float, Field(gt=0, le=20000)]
    strokes: Annotated[list[Stroke], Field(max_length=MAX_STROKES)] = Field(default_factory=list[Stroke])
