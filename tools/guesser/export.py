"""A trained network as what the app runs: a JSON of signed bytes for the browser, ONNX for the server."""

import base64
import json
from pathlib import Path
from typing import Any

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

from guesser import nets
from guesser.draw import Set, render
from guesser.train import line, load, measure

Weights = list[tuple[torch.Tensor, torch.Tensor]]


def layers(net: nn.Sequential) -> tuple[list[list[Any]], Weights]:
    """The mobile net as model.ts's `ops`, with each batch normalisation folded into its convolution."""
    ops: list[list[Any]] = []
    weights: Weights = []

    def conv(block: nn.Sequential) -> None:
        c, norm, act = block
        gain = norm.weight / (norm.running_var + norm.eps).sqrt()
        weights.append((c.weight * gain[:, None, None, None], norm.bias - norm.running_mean * gain))
        ops.append(["conv", c.kernel_size[0], c.stride[0], c.groups, int(isinstance(act, nn.ReLU))])

    for m in net:
        if isinstance(m, nets.Inverted):
            if m.skip:
                ops.append(["save"])
            conv(m.a)
            conv(m.b)
            conv(m.c)
            if m.skip:
                ops.append(["add"])
        elif isinstance(m, nn.Sequential):
            conv(m)
        elif isinstance(m, nn.AdaptiveAvgPool2d):
            ops.append(["mean"])
        elif isinstance(m, nn.Linear):
            weights.append((m.weight, m.bias))
            ops.append(["dense"])
    return ops, weights


def pack(t: torch.Tensor) -> tuple[dict[str, Any], torch.Tensor]:
    """A tensor as signed bytes (one scale for each output of a matrix or filter, one for a vector), and what the
    browser will make of them."""
    values = t.detach().cpu().numpy()
    rows = values.reshape(len(values), -1) if values.ndim > 1 else values.reshape(1, -1)
    scales = [float(f"{s:.6g}") for s in np.maximum(np.abs(rows).max(1) / 127, 1e-12)]
    q = np.round(rows / np.array(scales, np.float32)[:, None]).astype(np.int8)
    entry: dict[str, Any] = {"shape": list(values.shape), "data": base64.b64encode(q.tobytes()).decode()}
    entry.update({"scales": scales} if values.ndim > 1 else {"scale": scales[0]})
    rounded = (q.astype(np.float32) * np.array(scales, np.float32)[:, None]).reshape(values.shape)
    return entry, torch.from_numpy(rounded).to(t.device)


def run(ops: list[list[Any]], weights: Weights, x: torch.Tensor) -> torch.Tensor:
    """What model.ts computes."""
    h, saved, rest = x, x, iter(weights)
    for name, *args in ops:
        if name == "conv":
            kernel, stride, groups, relu = args
            w, b = next(rest)
            h = F.conv2d(h, w, b, stride, kernel // 2, groups=groups)
            h = F.relu(h) if relu else h
        elif name == "save":
            saved = h
        elif name == "add":
            h = h + saved
        elif name == "mean":
            h = h.mean((2, 3))
        else:
            h = F.linear(h, *next(rest))
    return h


def sample(out: Path, size: int, ops: list[list[Any]], weights: Weights, device: str) -> None:
    """Write drawings.sample.json: a drawing's ink, the picture training makes of it and the scores for that picture,
    so the web test can hold both `raster.ts` and `model.ts` to this code."""
    around = np.linspace(0, 6.0, 25)
    strokes = [
        np.stack([40 + 30 * np.cos(around), 50 + 45 * np.sin(around)], axis=1),
        np.array([[0, 0], [103, 17], [55, 96]]),
        np.array([[90, 90]]),
    ]
    ink = [np.round(s, 2).tolist() for s in strokes]
    segments = [[*a, *b] for s in ink for a, b in zip(s, s[1:] or s, strict=False)]
    seg = torch.tensor([segments], dtype=torch.float32, device=device)
    image = (render(seg, torch.ones(seg.shape[:2], dtype=torch.bool, device=device), size) * 255).round()
    scores = run(ops, weights, image / 255)[0]
    content = {
        "ink": ink,
        "image": image.int().flatten().tolist(),
        "extra": [],
        "logits": [round(float(v), 4) for v in scores],
    }
    (out / "drawings.sample.json").write_text(json.dumps(content) + "\n")


@torch.no_grad()
def browser(data: Path, name: str, out: Path, device: str) -> None:
    """Write drawings.json and drawings.sample.json into `out`, and say what rounding to bytes cost."""
    net, arch = load(data, name, device)
    size = nets.SIZES[arch]
    labels = Set(data, "qd_test", device)
    ops, weights = layers(net)  # type: ignore[arg-type]
    packed, rounded = [], []
    for w, b in weights:
        (pw, rw), (pb, rb) = pack(w), pack(b)
        packed += [pw, pb]
        rounded.append((rw, rb))
    model = {"labels": labels.names, "size": size, "ops": ops, "weights": packed}
    (out / "drawings.json").write_text(json.dumps(model, separators=(",", ":")) + "\n")

    sample(out, size, ops, rounded, device)

    for split in ("kids_test", "qd_test"):
        if (data / "packed" / f"{split}.npz").is_file():
            tested = measure(lambda x: run(ops, rounded, x), Set(data, split, device), size)
            print(f"{name} in bytes on {split}: {line(tested)}", flush=True)


def server(data: Path, name: str, out: Path) -> None:
    """Write guesser.onnx (weights as half floats, to halve the file) and guesser_labels.json into `out`."""
    import onnx
    from onnx import TensorProto, helper, numpy_helper

    saved = torch.load(data / "runs" / f"{name}.pt", map_location="cpu", weights_only=True)
    net = nets.build(saved["arch"], len(saved["labels"])).eval()
    net.load_state_dict(saved["weights"])
    size = nets.SIZES[saved["arch"]]
    path = out / "guesser.onnx"
    torch.onnx.export(
        net,
        (torch.zeros(1, 1, size, size),),
        str(path),
        input_names=["image"],
        output_names=["logits"],
        dynamic_axes={"image": {0: "n"}, "logits": {0: "n"}},
        opset_version=17,
        dynamo=False,
    )
    model = onnx.load(path)
    casts, kept = [], []
    for value in model.graph.initializer:
        array = numpy_helper.to_array(value)
        if array.dtype == np.float32 and array.size > 1024:
            kept.append(numpy_helper.from_array(array.astype(np.float16), value.name + "_half"))
            casts.append(helper.make_node("Cast", [value.name + "_half"], [value.name], to=TensorProto.FLOAT))
        else:
            kept.append(value)
    del model.graph.initializer[:]
    model.graph.initializer.extend(kept)
    nodes = list(model.graph.node)
    del model.graph.node[:]
    model.graph.node.extend(casts + nodes)
    onnx.save(model, path)
    (out / "guesser_labels.json").write_text(json.dumps(saved["labels"]) + "\n")
    print(path, path.stat().st_size, "bytes", flush=True)
