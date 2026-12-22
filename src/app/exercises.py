"""The tracing and colouring-in exercises: printed shapes drawn here, marked by `strata_python.pen_canvas`.

A trace is scored on how much of the grey line was followed and how much of the ink stayed on it; colouring in on how
full the shape is and how much ink stayed inside. Every number below has only been tried on made-up strokes: they need
real children's recordings (kept with each answer) before a mark is trusted. The shapes are this app's own."""

import math

from strata_python import pen_canvas

from app.worksheets import Question, Sheet

# The crayon for colouring in, and the marking's brush: half of it, so what is scored is what is seen.
CRAYON = 36
CRAYON_TOLERANCES = pen_canvas.Tolerances(brush_radius=CRAYON / 2)

Path = list[tuple[float, float]]


def _ring(x: float, y: float, r: float, n: int = 48) -> Path:
    """A closed circle from the top, clockwise."""
    turn = [math.tau * i / n for i in range(n + 1)]
    return [(round(x + r * math.sin(a), 1), round(y - r * math.cos(a), 1)) for a in turn]


def _trace(ident: str, title: str, ask: str, paths: list[Path]) -> Sheet:
    params = pen_canvas.CanvasParams(
        scene=pen_canvas.Scene(
            objects=[
                pen_canvas.SceneObject(id=f"guide{i}", kind="guide", shape=path, line=True)
                for i, path in enumerate(paths)
            ]
        ),
        tools=["pen", "eraser"],
        inks=["black"],
        instruction=ask,
        tasks=[pen_canvas.TraceTask(id=ident, paths=paths, tolerance=30, coverage=0.85)],
    )
    return Sheet(ident, title, params, [], [Question(id=ident, ask=ask)])


def _colour(ident: str, title: str, ask: str, shapes: list[Path]) -> Sheet:
    ids = [f"part{i}" for i in range(len(shapes))]
    params = pen_canvas.CanvasParams(
        scene=pen_canvas.Scene(
            objects=[pen_canvas.SceneObject(id=i, kind="shape", shape=s) for i, s in zip(ids, shapes, strict=True)]
        ),
        tools=["pen", "eraser"],
        inks=["red", "blue", "green", "yellow", "brown", "pink", "violet"],
        instruction=ask,
        line_width=CRAYON,
        tolerances=CRAYON_TOLERANCES,
        tasks=[pen_canvas.ShadeTask(id=ident, targets=ids, coverage=0.75, inside=0.85, edge=10)],
    )
    return Sheet(ident, title, params, [], [Question(id=ident, ask=ask)])


def _star(x: float, y: float, r: float) -> Path:
    return [
        (
            round(x + math.sin(i * math.pi / 5) * r * (1 if i % 2 == 0 else 0.5), 1),
            round(y - math.cos(i * math.pi / 5) * r * (1 if i % 2 == 0 else 0.5), 1),
        )
        for i in range(10)
    ]


_HILLS: Path = [(x, round(350 - 140 * math.sin((x - 100) * math.tau / 400), 1)) for x in range(100, 901, 20)]

EXERCISES: dict[str, Sheet] = {
    s.id: s
    for s in [
        _trace("line", "Straight road", "Trace the straight line.", [[(120, 350), (880, 350)]]),
        _trace("hills", "Hills", "Trace over the hills.", [_HILLS]),
        _trace(
            "zigzag",
            "Zigzag",
            "Trace the zigzag.",
            [[(100, 500), (260, 200), (420, 500), (580, 200), (740, 500), (900, 200)]],
        ),
        _trace("circle", "Circle", "Trace round the circle.", [_ring(500, 350, 250)]),
        _trace(
            "boat",
            "Boat",
            "Trace the boat.",
            [
                [(200, 440), (800, 440), (680, 580), (320, 580), (200, 440)],
                [(500, 440), (500, 120), (720, 370), (500, 370)],
            ],
        ),
        _colour("balloon", "Balloon", "Colour in the balloon.", [_ring(500, 350, 240)[:-1]]),
        _colour(
            "house",
            "House",
            "Colour in the house.",
            [
                [(320, 320), (680, 320), (680, 620), (320, 620)],
                [(280, 320), (500, 110), (720, 320)],
            ],
        ),
        _colour("star", "Star", "Colour in the star.", [_star(500, 370, 300)]),
    ]
}
