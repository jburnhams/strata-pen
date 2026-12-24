"""The guessing game's second opinion: a larger recogniser than the browser can reasonably fetch, run here on the
processor (about 20 ms a guess; no GPU). The browser guesses by itself and only adds this answer to its own, so
whenever this one is off, still being fetched or broken, the game carries on as before.

Our own network (`tools/train_guesser.py`, `docs/guessing-models.md`) answers when its file has been put in the app's
home (`~/.pen/models/`); it is not published anywhere to fetch. Otherwise the model is DeiT tiny fine-tuned on Quick,
Draw! (Apache 2.0, see NOTICE), 22 MB, fetched once into the same folder in the background the first time it is wanted.
That download is pinned to one revision, and either file is checked against its SHA-256."""

import hashlib
import json
import logging
import math
import threading
import time
from pathlib import Path
from typing import Annotated, Any

import numpy as np
import numpy.typing as npt
import onnxruntime as ort  # pyright: ignore[reportMissingTypeStubs]
from PIL import Image, ImageDraw
from pydantic import Field, field_validator
from strata_python import files
from strata_python.contracts import ApiModel
from strata_python.http import Http

from app import settings

REPO = "JoshuaKelleyDs/quickdraw-DeiT-Distilled-tiny-finetune"
URL = f"https://huggingface.co/{REPO}/resolve/c795e7a8ca83c6101863386343be094391340b48/onnx/model.onnx"
SHA256 = "0590f7d94ec5c5e7a3d5455035857a23a21f432e095e39c9e793400185a26f83"
LABELS: list[str] = json.loads((Path(__file__).parent / "guess_labels.json").read_text(encoding="utf8"))
OWN_LABELS: list[str] = json.loads((Path(__file__).parent / "guess_labels_own.json").read_text(encoding="utf8"))
OWN_SHA256 = "38cd3ee4b8261a5d3c6730272aee2022607062acd07dd7f1480545c4a7b79e50"
OWN_SIDE = 64
OWN_SHARE = 0.75  # it is well ahead of the browser's model, so an even average would hold it back
RETRY_S = 600.0  # after a failed fetch, not again for this long

MAX_STROKES = 2000
MAX_POINTS = 20000  # in the whole drawing: each is converted on the request thread
Coordinate = Annotated[float, Field(ge=-1e6, le=1e6, allow_inf_nan=False)]
Point = Annotated[list[Coordinate], Field(min_length=2, max_length=4)]  # x, y, then what is not used


class GuessIn(ApiModel):
    """The strokes of a drawing so far, y down, in any unit."""

    strokes: Annotated[
        list[Annotated[list[Point], Field(min_length=1, max_length=MAX_POINTS)]],
        Field(min_length=1, max_length=MAX_STROKES),
    ]

    @field_validator("strokes")
    @classmethod
    def not_too_many_points(cls, strokes: list[list[list[float]]]) -> list[list[list[float]]]:
        if sum(map(len, strokes)) > MAX_POINTS:
            raise ValueError(f"a drawing may have {MAX_POINTS} points at most")
        return strokes


class GuessOut(ApiModel):
    """The log of each thing's chance, or null when there is no second opinion to give."""

    scores: dict[str, float] | None
    share: float = 0.5  # how much these should count against the browser's own, from 0 to 1


log = logging.getLogger(__name__)
_lock = threading.Lock()
_sessions: dict[Path, Any] = {}
_rejected: dict[Path, tuple[int, int]] = {}  # files that are not our model: when last changed, and how long
_fetching: threading.Thread | None = None
_failed_at = -RETRY_S


def model_path() -> Path:
    return Path(settings.SETTINGS.home()) / "models" / f"guesser-{SHA256[:12]}.onnx"


def fetch(path: Path) -> None:
    """Download the model to `path`; nothing is left there unless it is the pinned file."""
    reply = Http("strata-pen", max_bytes=40_000_000, timeout=120).request("GET", URL)
    if reply.status != 200 or reply.error:
        raise RuntimeError(f"could not fetch the guesser: {reply.error or reply.status}")
    if hashlib.sha256(reply.body).hexdigest() != SHA256:
        raise RuntimeError("the fetched guesser is not the pinned file")
    path.parent.mkdir(parents=True, exist_ok=True)
    files.write_bytes_atomic(path, reply.body)


def _fetch_quietly(path: Path) -> None:
    global _failed_at
    try:
        fetch(path)
    except (RuntimeError, OSError) as e:
        _failed_at = time.monotonic()
        log.warning("%s", e)


def _load(path: Path) -> Any:
    options: Any = ort.SessionOptions()  # pyright: ignore[reportUnknownMemberType, reportUnknownVariableType]
    options.intra_op_num_threads = 1  # one guess is small, and the server has other things to do
    return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def session() -> Any:
    """The loaded model, or None while it is not here yet (which starts fetching it)."""
    global _fetching
    path = model_path()
    with _lock:
        if path in _sessions:
            return _sessions[path]
        if path.is_file():
            _sessions[path] = _load(path)
            return _sessions[path]
        if (_fetching is None or not _fetching.is_alive()) and time.monotonic() - _failed_at >= RETRY_S:
            _fetching = threading.Thread(target=_fetch_quietly, args=(path,), name="fetch-guesser", daemon=True)
            _fetching.start()
    return None


def picture(strokes: list[list[list[float]]]) -> npt.NDArray[np.float32]:
    """The drawing as the model saw its training ones: white lines on black, centred, 28 by 28."""
    points: list[npt.NDArray[np.float64]] = [np.array([p[:2] for p in s], np.float64) for s in strokes]
    xs = [p[0] for s in strokes for p in s]
    ys = [p[1] for s in strokes for p in s]
    low, high = np.array([min(xs), min(ys)]), np.array([max(xs), max(ys)])
    side, width = 256, 14
    margin = width // 2 + 2
    scale = (side - 2 * margin) / max(max(xs) - min(xs), max(ys) - min(ys), 1e-6)
    shift = side / 2 - (low + high) / 2 * scale
    image = Image.new("L", (side, side), 0)
    draw = ImageDraw.Draw(image)
    for s in points:
        line = [(float(x), float(y)) for x, y in s * scale + shift]
        if len(line) > 1:
            draw.line(line, fill=255, width=width, joint="curve")
        for x, y in (line[0], line[-1]):  # round ends, and a dot for a tap
            draw.ellipse((x - width / 2, y - width / 2, x + width / 2, y + width / 2), fill=255)
    small = np.asarray(image.resize((28, 28), Image.Resampling.BOX), np.float32)
    return ((small / 255 - 0.5) / 0.5).astype(np.float32)


def fitted_picture(strokes: list[list[list[float]]], side: int = OWN_SIDE) -> npt.NDArray[np.float32]:
    """The drawing as our own model saw its training ones: `render` in the browser's `raster.ts`, at `side`, in 0 to 1."""
    xs = [p[0] for s in strokes for p in s]
    ys = [p[1] for s in strokes for p in s]
    scale = (side - side / 8) / max(max(xs) - min(xs), max(ys) - min(ys), 1e-6)
    dx = side / 2 - (min(xs) + max(xs)) / 2 * scale
    dy = side / 2 - (min(ys) + max(ys)) / 2 * scale
    segments: list[tuple[float, float, float, float]] = []
    for s in strokes:
        line = [(p[0] * scale + dx, p[1] * scale + dy) for p in s]
        segments += [(*a, *b) for a, b in zip(line, line[1:] or line, strict=False)]
    reach = 0.9 * side / 32 + 0.5
    image = np.zeros((side, side), np.float64)
    # Each segment only inks the pixels near it, so a long drawing costs no more than its length.
    for ax, ay, bx, by in segments:
        x0, x1 = max(0, int(min(ax, bx) - reach)), min(side, int(max(ax, bx) + reach) + 1)
        y0, y1 = max(0, int(min(ay, by) - reach)), min(side, int(max(ay, by) + reach) + 1)
        px = np.arange(x0, x1) + 0.5 - ax
        py = (np.arange(y0, y1) + 0.5 - ay)[:, None]
        vx, vy = bx - ax, by - ay
        t = np.minimum(np.maximum((px * vx + py * vy) / max(vx * vx + vy * vy, 1e-9), 0.0), 1.0)
        ink = np.minimum(np.maximum(reach - np.hypot(px - t * vx, py - t * vy), 0.0), 1.0)
        np.maximum(image[y0:y1, x0:x1], ink, out=image[y0:y1, x0:x1])
    return image.astype(np.float32)


def own_path() -> Path:
    return Path(settings.SETTINGS.home()) / "models" / f"guesser-own-{OWN_SHA256[:12]}.onnx"


def own_session() -> Any:
    """Our own model, when its file is here and is the one this code was made for."""
    path = own_path()
    with _lock:
        if path in _sessions:
            return _sessions[path]
    if not path.is_file():
        return None
    stat = path.stat()
    version = (stat.st_mtime_ns, stat.st_size)
    if _rejected.get(path) == version:
        return None
    # Read and hashed outside the lock, and once for each file: a wrong one must not slow every guess after it.
    if hashlib.sha256(path.read_bytes()).hexdigest() != OWN_SHA256:
        log.warning("%s is not the model this version was made for", path)
        _rejected[path] = version
        return None
    with _lock:
        if path not in _sessions:
            _sessions[path] = _load(path)
        return _sessions[path]


def guess(given: GuessIn) -> GuessOut:
    if settings.SETTINGS.get("second_opinion") != "on":
        return GuessOut(scores=None)
    model, labels, share = own_session(), OWN_LABELS, OWN_SHARE
    if model is not None:
        batch = fitted_picture(given.strokes)[None, None]
    else:
        model, labels, share = session(), LABELS, 0.5
        if model is None:
            return GuessOut(scores=None)
        batch = picture(given.strokes)[None, None].astype(np.float32)
    logits: list[float] = model.run(None, {model.get_inputs()[0].name: batch})[0][0].tolist()
    top = max(logits)
    total = top + math.log(sum(math.exp(v - top) for v in logits))
    return GuessOut(scores={label: round(v - total, 4) for label, v in zip(labels, logits, strict=True)}, share=share)
