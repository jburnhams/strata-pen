"""The drawings: fetching Quick, Draw!, packing every source into arrays, and holding them on the GPU.

A packed set is `<data>/packed/<name>.npz`: pts (P, 2) bytes, starts (P) marking each stroke's first point,
offsets (N + 1) into pts, and labels (N, up to 4): the things that count as right for each drawing, -1 where unused.
"""

import ast
import csv
import hashlib
import json
import re
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
from pathlib import Path
from typing import Any

import numpy as np

CATEGORIES = "https://raw.githubusercontent.com/googlecreativelab/quickdraw-dataset/master/categories.txt"
QUICKDRAW = "https://storage.googleapis.com/quickdraw_dataset/full/simplified/"
TRAIN_BYTES = 20_000_000  # the start of each thing's file: about 30,000 drawings
TEST_BYTES = 200_000  # the end of each file, so no drawing is in both
CAPTURED_COPIES = 8

# The children's drawings (Long et al., https://osf.io/qymjr) name some things differently.
CHILD_NAMES = {
    "a TV": "television",
    "a bike": "bicycle",
    "a boat": "sailboat|speedboat|canoe|cruise ship",
    "a phone": "telephone|cell phone",
    "a watch": "wristwatch",
    "an airplane": "airplane",
    "a cup": "cup|coffee cup|mug",
    "a couch": "couch",
    "a face": "face|smiley face",
    "a person": "",  # Quick, Draw! has no such thing
    "a rabbit": "rabbit",
    "a scissors": "scissors",
    "an ice cream": "ice cream",
    "a car": "car",
    "a bottle": "wine bottle",
}

Strokes = list[np.ndarray]


def _get(url: str, byte_range: str | None = None) -> bytes:
    request = urllib.request.Request(url, headers={"Range": byte_range} if byte_range else {})  # noqa: S310
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=300) as response:  # noqa: S310
                return response.read()
        except OSError:
            if attempt == 3:
                raise
    raise AssertionError("unreachable")


def fetch(data: Path) -> None:
    """The start (to train on) and end (to measure with) of each Quick, Draw! file; a file already there is kept."""
    names = [n for n in _get(CATEGORIES).decode().splitlines() if n]

    def one(job: tuple[str, str, str]) -> None:
        name, part, byte_range = job
        path = data / "quickdraw" / part / f"{name}.ndjson"
        if path.exists():
            return
        body = _get(QUICKDRAW + urllib.parse.quote(name) + ".ndjson", byte_range)
        if part == "test":
            body = body[body.find(b"\n") + 1 :]
        path.parent.mkdir(parents=True, exist_ok=True)
        partial = path.with_suffix(".part")
        partial.write_bytes(body[: body.rfind(b"\n") + 1])
        partial.replace(path)

    ranges = {"train": f"bytes=0-{TRAIN_BYTES - 1}", "test": f"bytes=-{TEST_BYTES}"}
    with ThreadPoolExecutor(12) as pool:
        list(pool.map(one, [(n, part, r) for part, r in ranges.items() for n in names]))


def quickdraw(path: Path, cap: int, recognised_only: bool = True) -> tuple[list[Strokes], list[int]]:
    """Up to `cap` drawings of one thing, and their ids (0 for our own captured ones, which have none)."""
    drawings: list[Strokes] = []
    ids: list[int] = []
    with path.open(encoding="utf8") as f:
        for line in f:
            if len(drawings) >= cap:
                break
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            if recognised_only and not row["recognized"]:
                continue
            strokes = [np.array(s, np.float64).T for s in row["drawing"]]
            drawings.append(quantise(strokes))
            ids.append(int(row.get("key_id", 0)))
    return drawings, ids


def quantise(strokes: Strokes) -> Strokes:
    """Into bytes, the longer side filling them."""
    every = np.concatenate(strokes)
    low = every.min(0)
    span = max(float((every.max(0) - low).max()), 1e-6)
    return [np.round((s - low) * 255 / span).astype(np.uint8) for s in strokes]


def thin(stroke: np.ndarray) -> np.ndarray:
    """Drop points within 2 of 255 of the last kept one: raw pen traces are dense."""
    keep = [0]
    for i in range(1, len(stroke)):
        if np.abs(stroke[i].astype(int) - stroke[keep[-1]]).max() > 2 or i == len(stroke) - 1:
            keep.append(i)
    return stroke[keep]


TOKEN = re.compile(r"[MmLlHhVvCcQqSsTtZzAa]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?")
ARGS = {"M": 2, "L": 2, "H": 1, "V": 1, "C": 6, "S": 4, "Q": 4, "T": 2, "A": 7, "Z": 0}


def svg_strokes(path: str) -> list[list[np.ndarray]]:
    """An SVG path as polylines, curves taken at a few points along them."""
    tokens = TOKEN.findall(path)
    i, command, at = 0, "M", np.zeros(2)
    strokes: list[list[np.ndarray]] = []
    current: list[np.ndarray] = []
    while i < len(tokens):
        if tokens[i].isalpha():
            command = tokens[i]
            i += 1
        kind, relative = command.upper(), command.islower()
        count = ARGS[kind]
        if kind == "Z":
            if current:
                current.append(current[0])
            continue
        v = [float(x) for x in tokens[i : i + count]]
        i += count
        if len(v) < count:
            break
        base = at if relative else np.zeros(2)
        if kind == "H":
            at = np.array([v[0] + base[0], at[1]])
        elif kind == "V":
            at = np.array([at[0], v[0] + base[1]])
        elif kind in "CSQ":
            p = [base + np.array(v[k : k + 2]) for k in range(0, count, 2)]
            if kind == "C":
                current.extend(
                    (1 - u) ** 3 * at + 3 * (1 - u) ** 2 * u * p[0] + 3 * (1 - u) * u * u * p[1] + u**3 * p[2]
                    for u in (0.25, 0.5, 0.75)
                )
            else:
                current.extend((1 - u) ** 2 * at + 2 * (1 - u) * u * p[0] + u * u * p[-1] for u in (0.33, 0.66))
            at = p[-1]
        else:
            at = base + np.array(v[-2:])
        if kind == "M":
            if current:
                strokes.append(current)
            current = [at.copy()]
            command = "l" if relative else "L"
        else:
            current.append(at.copy())
    if current:
        strokes.append(current)
    return strokes


def split_of(child: str) -> str:
    """Which set a child's drawings belong to: all of one session together, the same every time."""
    h = int(hashlib.sha1(child.encode(), usedforsecurity=False).hexdigest()[:8], 16) % 10
    return "test" if h < 4 else "val" if h == 4 else "train"


def accepted(category: str, names: list[str]) -> list[int]:
    wanted = CHILD_NAMES.get(category, re.sub(r"^(a|an) ", "", category)).split("|")
    return [names.index(n) for n in wanted if n in names]


def children(job: tuple[Path, list[str]]) -> list[tuple[str, Strokes, list[int]]]:
    """(split, strokes, right answers) for one category's CSV of the children's drawings."""
    path, names = job
    csv.field_size_limit(10**9)
    found: list[tuple[str, Strokes, list[int]]] = []
    with path.open(encoding="utf8", errors="replace") as f:
        for row in csv.DictReader(f):
            labels = accepted(row["category"], names)
            if not labels:
                continue
            try:
                paths = ast.literal_eval(row["svgs"])
            except (ValueError, SyntaxError):
                continue
            strokes = [np.array(s) for p in dict.fromkeys(paths) for s in svg_strokes(p) if s]
            if strokes:
                found.append((split_of(row["session_id"]), [thin(s) for s in quantise(strokes)], labels))
    return found


def save(path: Path, drawings: list[Strokes], answers: list[list[int]], names: list[str]) -> None:
    lengths = [sum(len(s) for s in d) for d in drawings]
    pts = np.concatenate([s for d in drawings for s in d])
    starts = np.zeros(len(pts), bool)
    starts[np.cumsum([0, *[len(s) for d in drawings for s in d][:-1]])] = True
    labels = np.full((len(drawings), 4), -1, np.int16)
    for i, a in enumerate(answers):
        labels[i, : len(a)] = a
    offsets = np.concatenate([[0], np.cumsum(lengths, dtype=np.int64)])
    np.savez(path, pts=pts, starts=starts, offsets=offsets, labels=labels, names=np.array(names))
    print(path.stem, len(drawings), "drawings", flush=True)


def pack(data: Path, childrens: Path | None = None, captured: Path | None = None, cap: int = 30_000) -> None:
    """Write the packed sets. `childrens` holds the CSVs of the children's drawings; `captured` our own drawings,
    one .ndjson per thing in Quick, Draw!'s simplified shape, each used CAPTURED_COPIES times over."""
    files = sorted((data / "quickdraw" / "train").glob("*.ndjson"))
    names = [p.stem for p in files]
    out = data / "packed"
    out.mkdir(parents=True, exist_ok=True)
    with Pool() as pool:
        for split, limit in (("test", 100), ("train", cap)):
            paths = [data / "quickdraw" / split / f"{n}.ndjson" for n in names]
            parts = pool.starmap(quickdraw, [(p, limit, True) for p in paths])
            drawings = [d for part in parts for d in part[0]]
            answers = [[label] for label, part in enumerate(parts) for _ in part[0]]
            ids = {i for part in parts for i in part[1]}
            if split == "test":
                held = ids
            elif held & ids:
                raise SystemExit("some drawings are in both the training and the test files")
            if split == "train" and captured:
                for path in sorted(captured.glob("*.ndjson")):
                    if path.stem not in names:
                        raise SystemExit(f"captured drawings of a thing not being trained: {path.stem}")
                    own, _ = quickdraw(path, cap)
                    drawings += own * CAPTURED_COPIES
                    answers += [[names.index(path.stem)]] * (len(own) * CAPTURED_COPIES)
            save(out / f"qd_{split}.npz", drawings, answers, names)
        if childrens:
            jobs = [(p, names) for p in sorted(childrens.glob("*.csv"))]
            kids: list[Any] = [k for part in pool.map(children, jobs) for k in part]
            for split in ("train", "val", "test"):
                chosen = [k for k in kids if k[0] == split]
                save(out / f"kids_{split}.npz", [k[1] for k in chosen], [k[2] for k in chosen], names)


def segments(z: Any, chunk: int = 250_000) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Every drawing's line segments (K, 4), the stroke each is from, and how many each drawing has; a slice at a
    time, so that 400 million points do not need tens of gigabytes."""
    pts, all_starts, offsets = z["pts"], z["starts"], z["offsets"]
    segs, strokes, counts = [], [], []
    for lo in range(0, len(offsets) - 1, chunk):
        o = offsets[lo : lo + chunk + 1]
        p = pts[o[0] : o[-1]]
        starts = all_starts[o[0] : o[-1]].copy()
        o = o - o[0]
        starts[o[:-1]] = True
        ends = np.roll(starts, -1)
        ends[-1] = True
        lone = starts & ends  # a tap: a segment of no length
        keep = ~ends | lone
        a = np.flatnonzero(keep)
        segs.append(np.concatenate([p[a], p[np.where(lone[a], a, a + 1)]], axis=1))
        counts.append(np.add.reduceat(keep.astype(np.int32), o[:-1]))
        running = np.cumsum(starts, dtype=np.int32)
        stroke = running - np.repeat(running[o[:-1]], np.diff(o))
        strokes.append(np.minimum(stroke[a], 255).astype(np.uint8))
    return np.concatenate(segs), np.concatenate(strokes), np.concatenate(counts).astype(np.int64)
