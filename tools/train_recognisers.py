# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "jax[cpu]", "torch"]
# ///
"""Train the two small stroke recognisers the web app runs in the browser.

    uv run tools/train_recognisers.py drawings --quickdraw <folder of Quick, Draw! simplified .ndjson files, ~4 MB of each> --count 5000 --epochs 20
    uv run tools/train_recognisers.py letters --uji <ujipenchars2.txt> --count 2000 --epochs 10

Each writes `web/src/recognise/models/<name>.json`, which `web/src/recognise/model.ts` runs. The drawing in
`render` is the one `web/src/recognise/raster.ts` does: change both together (`web/tests/unit/recognise.test.ts`
checks them against the samples this script writes beside the models).

Quick, Draw! (https://github.com/googlecreativelab/quickdraw-dataset) is Google's, CC BY 4.0. The drawing
model is trained on finished and half-finished drawings, because the game guesses while the child draws.
Letters are trained on distorted copies of `letter_shapes.py` and, with `--uji`, on the 40 training writers of
UJIpenchars2 (https://archive.ics.uci.edu/dataset/177, CC BY 4.0; all adults). The other 20 writers are left
out, to measure with.
"""

import argparse
import base64
import json
import math
from multiprocessing import Pool
from pathlib import Path
from typing import Any

import numpy as np
from letter_shapes import LETTERS

SIZE = 32
MARGIN = 2.0
HALF_WIDTH = 0.9
OUT = Path(__file__).resolve().parent.parent / "web" / "src" / "recognise" / "models"
PIXELS = np.stack(np.meshgrid(np.arange(SIZE) + 0.5, np.arange(SIZE) + 0.5), axis=-1).reshape(-1, 2).astype(np.float32)

Strokes = list[np.ndarray]
OWN_COPIES = 8


def render(strokes: Strokes) -> np.ndarray:
    """Strokes (y down) as a SIZE×SIZE byte picture: scaled to fit inside the margin, centred, anti-aliased."""
    every = np.concatenate(strokes)
    low, high = every.min(0), every.max(0)
    scale = (SIZE - 2 * MARGIN) / max(float((high - low).max()), 1e-6)
    shift = SIZE / 2 - (low + high) / 2 * scale
    starts, ends = [], []
    for s in strokes:
        p = s * scale + shift
        starts.append(p[:-1] if len(p) > 1 else p)
        ends.append(p[1:] if len(p) > 1 else p)
    a, b = np.concatenate(starts).astype(np.float32), np.concatenate(ends).astype(np.float32)
    d = b - a
    rel = PIXELS[:, None, :] - a[None, :, :]
    t = np.clip((rel * d).sum(-1) / np.maximum((d * d).sum(-1), 1e-9), 0, 1)
    dist = np.linalg.norm(rel - t[..., None] * d, axis=-1).min(1)
    return np.round(np.clip(HALF_WIDTH + 0.5 - dist, 0, 1) * 255).astype(np.uint8).reshape(SIZE, SIZE)


def render_sample() -> None:
    """A drawing and its picture, so the web test can hold `raster.ts` to `render`."""
    around = np.linspace(0, 6.0, 25)
    strokes = [
        np.stack([40 + 30 * np.cos(around), 50 + 45 * np.sin(around)], axis=1),
        np.array([[0, 0], [103, 17], [55, 96]]),
        np.array([[90, 90]]),
    ]
    strokes = [np.round(s, 2) for s in strokes]
    sample = {"ink": [s.tolist() for s in strokes], "image": render(strokes).flatten().tolist()}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "render.sample.json").write_text(json.dumps(sample) + "\n")


def affine(rng: np.random.Generator, strokes: Strokes, turn: float, slant: float, aspect: float) -> Strokes:
    angle = rng.uniform(-turn, turn)
    c, s = math.cos(angle), math.sin(angle)
    stretch = math.exp(rng.uniform(-aspect, aspect))
    m = np.array([[c, -s], [s, c]]) @ np.array([[stretch, rng.uniform(-slant, slant)], [0, 1 / stretch]])
    return [p @ m.T for p in strokes]


# ---- drawings -------------------------------------------------------------------------------------------------------


def cut(rng: np.random.Generator, strokes: Strokes) -> Strokes:
    """The drawing part of the way through: by path length, so one long line is also cut."""
    lengths = [float(np.linalg.norm(np.diff(s, axis=0), axis=1).sum()) + 1 for s in strokes]
    left = sum(lengths) * rng.uniform(0.25, 0.95)
    out: Strokes = []
    for s, length in zip(strokes, lengths, strict=True):
        if left >= length:
            out.append(s)
            left -= length
            continue
        steps = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(s, axis=0), axis=1))])
        out.append(s[: max(1, int(np.searchsorted(steps, left)))])
        break
    return out


def drawing_examples(job: tuple[Path, int, int, int]) -> tuple[np.ndarray, np.ndarray] | None:
    path, label, count, copy = job
    # The seed comes from the job, not from which worker takes it, so copies differ and a run repeats.
    rng = np.random.default_rng([label, copy])
    images: list[np.ndarray] = []
    with path.open() as f:
        for text in f:
            if len(images) >= 2 * count:
                break
            try:
                row = json.loads(text)
            except json.JSONDecodeError:  # the last line of a partly downloaded file
                break
            if not row["recognized"]:
                continue
            strokes = [np.array(s, dtype=np.float32).T for s in row["drawing"]]
            images.append(render(affine(rng, strokes, 0.15, 0.1, 0.15)))
            images.append(render(affine(rng, cut(rng, strokes), 0.15, 0.1, 0.15)))
    return (np.stack(images), np.full(len(images), label)) if images else None


def drawings(
    folder: Path, count: int, captured: Path | None = None
) -> tuple[list[str], np.ndarray, np.ndarray, np.ndarray]:
    """`captured` holds drawings of our own, one .ndjson per thing in Quick, Draw!'s simplified shape
    (`{"recognized": true, "drawing": [[xs, ys], ...]}`, y down, any unit). Each is used `OWN_COPIES` times, varied
    differently, so that a few hundred of them still count beside Google's thousands."""
    files = sorted(folder.glob("*.ndjson"))
    labels = [p.stem for p in files]
    jobs = [(p, i, count, 0) for i, p in enumerate(files)]
    if captured:
        own = sorted(captured.glob("*.ndjson"))
        unknown = [p.stem for p in own if p.stem not in labels]
        if unknown:
            raise SystemExit(f"captured drawings of things not being trained: {', '.join(unknown)}")
        jobs += [(p, labels.index(p.stem), count, k) for p in own for k in range(1, OWN_COPIES + 1)]
    with Pool() as pool:
        parts = pool.map(drawing_examples, jobs)
    parts = [p for p in parts if p is not None]
    x = np.concatenate([p[0] for p in parts])
    y = np.concatenate([p[1] for p in parts])
    return labels, x, np.zeros((len(x), 0), np.float32), y


def pack(values: np.ndarray) -> dict[str, object]:
    """A tensor as signed bytes with one scale."""
    scale = float(np.abs(values).max()) / 127 or 1.0
    q = np.round(values / scale).astype(np.int8)
    return {"shape": list(values.shape), "scale": scale, "data": base64.b64encode(q.tobytes()).decode()}


def unpacked(packed: dict[str, Any]) -> np.ndarray:
    return np.frombuffer(base64.b64decode(packed["data"]), np.int8).reshape(packed["shape"]).astype(
        np.float32
    ) * np.float32(packed["scale"])


# The guesser is larger than the letter reader (six convolutions for 345 things), so it is trained with torch, whose
# batch normalisation it needs to learn at all in a few passes; on export that is folded into each convolution, and
# the browser only ever sees convolutions and dense layers.
CHANNELS = (32, 64, 128)
HIDDEN = 384


def drawing_net(labels: int) -> Any:
    from torch import nn

    layers: list[Any] = []
    inputs = 1
    for c in CHANNELS:
        for _ in range(2):
            layers += [nn.Conv2d(inputs, c, 3, padding=1, bias=False), nn.BatchNorm2d(c), nn.ReLU()]
            inputs = c
        layers.append(nn.MaxPool2d(2))
    side = SIZE // 2 ** len(CHANNELS)
    head = [nn.Linear(inputs * side * side, HIDDEN), nn.ReLU(), nn.Dropout(0.2), nn.Linear(HIDDEN, labels)]
    return nn.Sequential(*layers, nn.Flatten(), *head)


def export_drawings(net: Any, labels: list[str], sample: np.ndarray) -> None:
    """Write `drawings.json` for model.ts, and what it should compute for `sample` (one SIZE×SIZE picture)."""
    from torch import nn

    weights: list[np.ndarray] = []
    biases: list[np.ndarray] = []
    modules = list(net)
    for i, m in enumerate(modules):
        if isinstance(m, nn.Conv2d):
            norm = modules[i + 1]
            gain = (norm.weight / (norm.running_var + norm.eps).sqrt()).detach().numpy()
            weights.append(m.weight.detach().numpy() * gain[:, None, None, None])
            biases.append(norm.bias.detach().numpy() - norm.running_mean.numpy() * gain)
        elif isinstance(m, nn.Linear):
            weights.append(m.weight.detach().numpy())
            biases.append(m.bias.detach().numpy())
    packed = [pack(w) for w in [*weights, *biases]]
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "drawings.json").write_text(json.dumps({"labels": labels, "convsPerPool": 2, "weights": packed}) + "\n")

    # The same arithmetic on the rounded weights, so the sample pins the browser to it.
    import torch
    import torch.nn.functional as F

    w = [torch.from_numpy(unpacked(p).copy()) for p in packed]
    convs = 2 * len(CHANNELS)
    bias = w[len(weights) :]
    h = torch.from_numpy(sample.astype(np.float32) / 255)[None, None]
    for k in range(convs):
        h = F.relu(F.conv2d(h, w[k], bias[k], padding=1))
        if k % 2:
            h = F.max_pool2d(h, 2)
    h = F.relu(F.linear(h.flatten(1), w[convs], bias[convs]))
    logits = F.linear(h, w[convs + 1], bias[convs + 1])[0]
    (OUT / "drawings.sample.json").write_text(
        json.dumps({"image": sample.flatten().tolist(), "extra": [], "logits": [round(float(a), 4) for a in logits]})
        + "\n"
    )


def train_drawings(labels: list[str], x: np.ndarray, y: np.ndarray, epochs: int) -> None:
    import torch
    import torch.nn.functional as F

    torch.manual_seed(0)
    images, targets = torch.from_numpy(x)[:, None], torch.from_numpy(y)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"training on {device}", flush=True)
    net = drawing_net(len(labels)).to(device)
    batch = 256
    steps = len(x) // batch
    optimiser = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=0.02)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimiser, 3e-3, total_steps=epochs * steps, pct_start=0.15)
    for epoch in range(epochs):
        order, right = torch.randperm(len(x)), 0
        for k in range(steps):
            at = order[k * batch : (k + 1) * batch]
            scores = net(images[at].to(device).float() / 255)
            loss = F.cross_entropy(scores, targets[at].to(device), label_smoothing=0.05)
            optimiser.zero_grad()
            loss.backward()
            optimiser.step()
            schedule.step()
            right += int((scores.argmax(1).cpu() == targets[at]).sum())
        print(f"epoch {epoch + 1}/{epochs}: {right / (steps * batch):.3f} right in training", flush=True)
    export_drawings(net.cpu().eval(), labels, x[0])


# ---- letters --------------------------------------------------------------------------------------------------------


def resample(stroke: np.ndarray, step: float) -> np.ndarray:
    lengths = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(stroke, axis=0), axis=1))])
    at = np.linspace(0, lengths[-1], max(2, int(lengths[-1] / step) + 1))
    return np.stack([np.interp(at, lengths, stroke[:, 0]), np.interp(at, lengths, stroke[:, 1])], axis=1)


def scrawl(rng: np.random.Generator, variant: list[list[tuple[float, float]]]) -> Strokes:
    """A template as a child might make it: y turned down, then warped, shaken, with ends that miss."""
    strokes = [resample(np.array(s, dtype=np.float64) * [1, -1], 0.08) for s in variant]
    waves = [(rng.uniform(1, 3, 2), rng.uniform(0, 6.3), rng.normal(0, 0.06, 2)) for _ in range(3)]
    out: Strokes = []
    for s in strokes:
        s = (s - s.mean(0)) * rng.uniform(0.85, 1.15, 2) + s.mean(0) + rng.normal(0, 0.07, 2)
        for freq, phase, amp in waves:
            s = s + np.sin(s @ freq + phase)[:, None] * amp
        s = s + rng.normal(0, 0.012, s.shape)
        if len(s) > 6:
            s = s[rng.integers(0, 2) : len(s) - rng.integers(0, 2)]
        out.append(s)
    return affine(rng, out, 0.18, 0.25, 0.22)


def junk(rng: np.random.Generator) -> Strokes:
    """Something that is not a character, so the reader can say it does not know."""
    return [
        resample(np.cumsum(rng.normal(0, rng.uniform(0.2, 0.7), (int(rng.integers(3, 14)), 2)), axis=0), 0.08)
        for _ in range(int(rng.integers(1, 4)))
    ]


def place(strokes: Strokes) -> list[float]:
    """Where the ink sits on the writing lines (units of a small letter's height, y down, baseline 0)."""
    every = np.concatenate(strokes)
    low, high = every.min(0), every.max(0)
    return [float(low[1]) / 2, float(high[1]), float(high[0] - low[0]) / 2, float(high[1] - low[1]) / 2]


def letter_examples(job: tuple[str, int, int]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    name, label, count = job
    rng = np.random.default_rng(1000 + label)
    images, extras = [], []
    for i in range(count):
        if name:
            variant = LETTERS[name][i % len(LETTERS[name])]
            strokes = scrawl(rng, variant)
        else:
            strokes = junk(rng)
        # Children do not keep to the lines: the whole character is drawn larger or smaller, higher or lower.
        size, rise = math.exp(rng.normal(0, 0.14)), rng.normal(0, 0.14)
        strokes = [s * size + [0, rise] for s in strokes]
        images.append(render(strokes))
        extras.append(place(strokes))
    return np.stack(images), np.array(extras, np.float32), np.full(count, label)


# ---- real letters ---------------------------------------------------------------------------------------------------

Example = tuple[np.ndarray, np.ndarray, np.ndarray]
COPIES = 16


def uji_training(path: Path) -> list[tuple[str, str, Strokes]]:
    """The training writers' letters and digits as (character, writer, strokes)."""
    found: list[tuple[str, str, str, Strokes]] = []
    for line in path.read_text(encoding="latin-1").splitlines():
        words = line.split()
        if not words:
            continue
        if words[0] == "WORD":
            split, _, writer = words[2].partition("_")
            found.append((words[1], split, writer.split("-")[0], []))
        elif words[0] == "POINTS":
            values = [float(v) for v in words[words.index("#") + 1 :]]
            found[-1][3].append(np.array(values, dtype=np.float64).reshape(-1, 2))
    return [(c, w, s) for c, split, w, s in found if split == "trn" and len(c) == 1 and c.isascii() and c.isalnum()]


def writer_lines(samples: list[tuple[str, str, Strokes]]) -> dict[str, tuple[float, float]]:
    """Each writer's baseline and small-letter height. The collection's boxes are not where people wrote, so these
    are measured from their letters with no ascender or descender."""
    heights: dict[str, list[np.ndarray]] = {}
    for char, writer, strokes in samples:
        if char in "acemnorsuvwxz":
            heights.setdefault(writer, []).append(np.concatenate(strokes)[:, 1])
    return {
        w: (float(np.median([y.max() for y in ys])), float(np.median([np.ptp(y) for y in ys])))
        for w, ys in heights.items()
    }


def real_examples(job: tuple[int, int, Strokes, tuple[float, float]]) -> Example:
    seed, label, strokes, (base, unit) = job
    rng = np.random.default_rng(seed)
    on_lines = [(s - [0, base]) / unit for s in strokes]
    images, extras = [], []
    for _ in range(COPIES):
        varied = affine(rng, on_lines, 0.15, 0.2, 0.18)
        size, rise = math.exp(rng.normal(0, 0.1)), rng.normal(0, 0.1)
        varied = [s * size + [0, rise] for s in varied]
        images.append(render(varied))
        extras.append(place(varied))
    return np.stack(images), np.array(extras, np.float32), np.full(COPIES, label)


def letters(count: int, uji: Path | None = None) -> tuple[list[str], np.ndarray, np.ndarray, np.ndarray]:
    names = [*LETTERS, ""]
    with Pool() as pool:
        parts = pool.map(letter_examples, [(n, i, count) for i, n in enumerate(names)])
        if uji:
            samples = uji_training(uji)
            lines = writer_lines(samples)
            jobs = [(i, names.index(c), s, lines[w]) for i, (c, w, s) in enumerate(samples)]
            parts += pool.map(real_examples, jobs, chunksize=32)
    x, extra, y = (np.concatenate([p[i] for p in parts]) for i in range(3))
    return names, x, extra, y


# ---- the network ----------------------------------------------------------------------------------------------------


def train(labels: list[str], x: np.ndarray, extra: np.ndarray, y: np.ndarray, name: str, epochs: int) -> None:
    import jax
    import jax.numpy as jnp

    rng = np.random.default_rng(0)
    order = rng.permutation(len(x))
    held, kept = order[: len(x) // 20], order[len(x) // 20 :]
    channels = [(1, 16), (16, 32), (32, 64)]
    dense = [(64 * 4 * 4 + extra.shape[1], 128), (128, len(labels))]
    params = [rng.normal(0, math.sqrt(2 / (9 * i)), (o, i, 3, 3)).astype(np.float32) for i, o in channels]
    params += [rng.normal(0, math.sqrt(2 / i), (o, i)).astype(np.float32) for i, o in dense]
    params += [np.zeros(o, np.float32) for _, o in channels + dense]

    def forward(p, images, extras, key=None):
        weights, biases = p[:5], p[5:]
        h = images[:, None, :, :].astype(jnp.float32) / 255
        for w, b in zip(weights[:3], biases[:3], strict=True):
            h = jax.lax.conv_general_dilated(h, w, (1, 1), "SAME", dimension_numbers=("NCHW", "OIHW", "NCHW"))
            h = jax.nn.relu(h + b[None, :, None, None])
            h = jax.lax.reduce_window(h, -jnp.inf, jax.lax.max, (1, 1, 2, 2), (1, 1, 2, 2), "VALID")
        h = jnp.concatenate([h.reshape(len(h), -1), extras], axis=1)
        h = jax.nn.relu(h @ weights[3].T + biases[3])
        if key is not None:
            h = h * jax.random.bernoulli(key, 0.75, h.shape) / 0.75
        return h @ weights[4].T + biases[4]

    def loss(p, images, extras, target, key):
        logp = jax.nn.log_softmax(forward(p, images, extras, key))
        return -jnp.mean(logp[jnp.arange(len(target)), target])

    @jax.jit
    def step(p, m, v, n, rate, images, extras, target, key):
        g = jax.grad(loss)(p, images, extras, target, key)
        m = [0.9 * a + 0.1 * b for a, b in zip(m, g, strict=True)]
        v = [0.999 * a + 0.001 * b * b for a, b in zip(v, g, strict=True)]
        p = [
            w - rate * (a / (1 - 0.9**n)) / (jnp.sqrt(b / (1 - 0.999**n)) + 1e-8)
            for w, a, b in zip(p, m, v, strict=True)
        ]
        return p, m, v

    guess = jax.jit(forward)
    m = [np.zeros_like(p) for p in params]
    v = [np.zeros_like(p) for p in params]
    key = jax.random.PRNGKey(0)
    batch, n = 128, 0
    total = epochs * (len(kept) // batch)
    for epoch in range(epochs):
        rng.shuffle(kept)
        for start in range(0, len(kept) - batch + 1, batch):
            at = kept[start : start + batch]
            n += 1
            key, sub = jax.random.split(key)
            rate = 2e-3 * 0.5 * (1 + math.cos(math.pi * n / total))
            params, m, v = step(params, m, v, n, rate, x[at], extra[at], y[at], sub)
        right = sum(
            int(
                (
                    np.argmax(guess(params, x[held[i : i + 512]], extra[held[i : i + 512]]), 1) == y[held[i : i + 512]]
                ).sum()
            )
            for i in range(0, len(held), 512)
        )
        print(f"epoch {epoch + 1}/{epochs}: {right / len(held):.3f} right on held-out examples", flush=True)

    # Weights go out as bytes with one scale per tensor; the sample pins the browser's arithmetic to this one.
    packed = [pack(np.asarray(w)) for w in params]
    rounded = [
        jnp.asarray(np.round(np.asarray(w) / p["scale"]) * p["scale"]) for w, p in zip(params, packed, strict=True)
    ]
    sample = held[:1]
    logits = np.asarray(forward(rounded, x[sample], extra[sample]))[0]
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps({"labels": labels, "weights": packed}) + "\n")
    (OUT / f"{name}.sample.json").write_text(
        json.dumps(
            {
                "image": x[sample][0].flatten().tolist(),
                "extra": [float(a) for a in extra[sample][0]],
                "logits": [round(float(a), 4) for a in logits],
            }
        )
        + "\n"
    )


def main() -> None:
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("what", choices=["drawings", "letters"])
    args.add_argument("--quickdraw", type=Path, help="folder of simplified .ndjson files, one per category")
    args.add_argument("--captured", type=Path, help="folder of our own drawings, .ndjson per thing")
    args.add_argument("--uji", type=Path, help="ujipenchars2.txt, to add real letters")
    args.add_argument("--count", type=int, help="source examples per label (drawings 1000, letters 5000)")
    args.add_argument("--epochs", type=int, help="passes over them (drawings 8, letters 14)")
    given = args.parse_args()
    if given.what == "drawings":
        if not given.quickdraw:
            args.error("drawings needs --quickdraw")
        names, x, _, y = drawings(given.quickdraw, given.count or 1000, given.captured)
        print(f"{len(x)} examples of {len(names)} labels", flush=True)
        train_drawings(names, x, y, given.epochs or 8)
    else:
        data = letters(given.count or 5000, given.uji)
        print(f"{len(data[1])} examples of {len(data[0])} labels", flush=True)
        train(*data, given.what, given.epochs or 14)
    render_sample()


if __name__ == "__main__":
    main()
