"""The guessing game's second opinion: a larger recogniser than the browser can reasonably fetch, run here on the
processor (about 20 ms a guess; no GPU). The browser guesses by itself and only adds this answer to its own, so
whenever this one is off, still being fetched or broken, the game carries on as before.

The model is DeiT tiny fine-tuned on Quick, Draw! (Apache 2.0, see NOTICE), 22 MB, fetched once into the app's home
(`~/.pen/models/`) in the background the first time it is wanted. The download is pinned to one revision and
checked against its SHA-256."""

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


log = logging.getLogger(__name__)
_lock = threading.Lock()
_sessions: dict[Path, Any] = {}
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


def session() -> Any:
    """The loaded model, or None while it is not here yet (which starts fetching it)."""
    global _fetching
    path = model_path()
    with _lock:
        if path in _sessions:
            return _sessions[path]
        if path.is_file():
            options: Any = ort.SessionOptions()  # pyright: ignore[reportUnknownMemberType, reportUnknownVariableType]
            options.intra_op_num_threads = 1  # one guess is small, and the server has other things to do
            _sessions[path] = ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])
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


def guess(given: GuessIn) -> GuessOut:
    if settings.SETTINGS.get("second_opinion") != "on":
        return GuessOut(scores=None)
    model = session()
    if model is None:
        return GuessOut(scores=None)
    batch = picture(given.strokes)[None, None].astype(np.float32)
    logits: list[float] = model.run(None, {model.get_inputs()[0].name: batch})[0][0].tolist()
    top = max(logits)
    total = top + math.log(sum(math.exp(v - top) for v in logits))
    return GuessOut(scores={label: round(v - total, 4) for label, v in zip(LABELS, logits, strict=True)})
