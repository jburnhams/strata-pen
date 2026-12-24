"""Drawings as segments on the GPU: batches, the augmentation, and the two ways of drawing them.

`render` is what the browser does (`web/src/recognise/raster.ts`) and is what every model is measured with; `splat`
is close to it and many times faster, for training.
"""

import math
from pathlib import Path

import numpy as np
import torch

from guesser.data import segments


class Set:
    """A packed set held on the device."""

    def __init__(self, data: Path, name: str, device: str):
        z = np.load(data / "packed" / f"{name}.npz")
        seg, stroke, counts = segments(z)
        self.names = [str(n) for n in z["names"]]
        self.seg = torch.from_numpy(seg).to(device)
        self.stroke = torch.from_numpy(stroke).to(device)
        self.off = torch.from_numpy(np.concatenate([[0], np.cumsum(counts)])).to(device)
        self.labels = torch.from_numpy(z["labels"].astype(np.int64)).to(device)
        self.n = len(self.labels)

    def batch(self, idx: torch.Tensor, cap: int = 256) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        """(segments (B, S, 4), stroke numbers (B, S), mask (B, S)); longer drawings are thinned to `cap`."""
        start = self.off[idx]
        count = self.off[idx + 1] - start
        longest = int(min(count.max(), cap))
        j = torch.arange(longest, device=idx.device)[None].expand(len(idx), longest)
        step = torch.clamp(count.float() / longest, min=1.0)
        at = start[:, None] + (j * step[:, None]).long()
        mask = j < count[:, None].clamp(max=longest)
        at = torch.where(mask, at, start[:, None])
        seg = self.seg[at].float()
        stroke = self.stroke[at]
        big = count > longest
        if big.any():  # a thinned drawing keeps its lines joined: each segment reaches the next one kept
            following = torch.roll(seg[..., :2], -1, 1)
            same = (torch.roll(stroke, -1, 1) == stroke) & torch.roll(mask, -1, 1)
            same[:, -1] = False
            seg[..., 2:] = torch.where((same & big[:, None])[..., None], following, seg[..., 2:])
        return seg, stroke.long(), mask


def cut(seg: torch.Tensor, mask: torch.Tensor, frac: torch.Tensor) -> torch.Tensor:
    """The mask of the first `frac` of each drawing, by the length of its lines."""
    length = ((seg[..., 2:] - seg[..., :2]).norm(dim=-1) + 1) * mask
    run = length.cumsum(1)
    return mask & ((run - length) < (frac * run[:, -1])[:, None])


def augment(
    seg: torch.Tensor,
    stroke: torch.Tensor,
    mask: torch.Tensor,
    hard: float = 0.8,
    partial: float = 0.5,
    child: float = 1.0,
) -> tuple[torch.Tensor, torch.Tensor]:
    """Turned, stretched and slanted by `hard`; a share `partial` cut off part way; and by `child`, each stroke put a
    little off and at its own size, long lines bent."""
    batch, count = mask.shape
    d = seg.device

    def u(*shape: int) -> torch.Tensor:
        return torch.rand(*shape, device=d) * 2 - 1

    if partial:
        part = 0.25 + 0.7 * torch.rand(batch, device=d)
        frac = torch.where(torch.rand(batch, device=d) < partial, part, torch.ones(batch, device=d))
        mask = cut(seg, mask, frac)
    p = seg.reshape(batch, count * 2, 2) - 127.5
    if child:
        k = 64
        offset = torch.randn(batch, k, 2, device=d) * 7 * child
        size = torch.exp(torch.randn(batch, k, 1, device=d) * 0.10 * child)
        which = (stroke % k).repeat_interleave(2, 1)
        weight = mask.repeat_interleave(2, 1)[..., None]
        sums = torch.zeros(batch, k, 2, device=d).scatter_add_(1, which[..., None].expand(-1, -1, 2), p * weight)
        number = torch.zeros(batch, k, 1, device=d).scatter_add_(1, which[..., None], weight.float())
        centre = sums / number.clamp(min=1)

        def each(t: torch.Tensor) -> torch.Tensor:
            return torch.gather(t, 1, which[..., None].expand(-1, -1, t.shape[-1]))

        c = each(centre)
        p = (p - c) * each(size) + c + each(offset)
        for _ in range(3):
            freq = u(batch, 2, 2) * 0.045
            phase = u(batch, 1, 2) * math.pi
            amp = torch.randn(batch, 1, 2, device=d) * 4.5 * child
            p = p + torch.sin(p @ freq + phase) * amp
    angle = u(batch) * 0.20 * hard
    c, s = angle.cos(), angle.sin()
    stretch = torch.exp(u(batch) * 0.22 * hard)
    slant = u(batch) * 0.15 * hard
    turn = torch.stack([c, -s, s, c], 1).reshape(batch, 2, 2)
    shear = torch.stack([stretch, slant, torch.zeros(batch, device=d), 1 / stretch], 1).reshape(batch, 2, 2)
    p = p @ (turn @ shear).transpose(1, 2)
    return p.reshape(batch, count, 4), mask


def fitted(seg: torch.Tensor, mask: torch.Tensor, size: int) -> tuple[torch.Tensor, torch.Tensor]:
    """Each drawing scaled to fit inside the margin and centred, as segment starts and directions."""
    batch, count = mask.shape
    p = seg.reshape(batch, count, 2, 2)
    m = mask[:, :, None, None]
    low = torch.where(m, p, torch.inf).amin((1, 2))
    high = torch.where(m, p, -torch.inf).amax((1, 2))
    low, high = torch.nan_to_num(low, posinf=0.0), torch.nan_to_num(high, neginf=0.0)
    scale = (size - size / 8) / (high - low).amax(1).clamp(min=1e-6)
    p = p * scale[:, None, None, None] + (size / 2 - (low + high) / 2 * scale[:, None])[:, None, None, :]
    return p[:, :, 0], p[:, :, 1] - p[:, :, 0]


def render(seg: torch.Tensor, mask: torch.Tensor, size: int = 32) -> torch.Tensor:
    """(B, 1, size, size), anti-aliased, every pixel measured against every segment."""
    step = max(8, 32 * 1024 * 1024 // (mask.shape[1] * size * size * 4))
    if len(mask) > step:
        return torch.cat([render(seg[i : i + step], mask[i : i + step], size) for i in range(0, len(mask), step)])
    a, direction = fitted(seg, mask, size)
    r = torch.arange(size, device=seg.device) + 0.5
    py, px = torch.meshgrid(r, r, indexing="ij")
    rx = px.reshape(1, 1, -1) - a[..., 0:1]
    ry = py.reshape(1, 1, -1) - a[..., 1:2]
    dx, dy = direction[..., 0:1], direction[..., 1:2]
    t = ((rx * dx + ry * dy) / (dx * dx + dy * dy).clamp(min=1e-9)).clamp(0, 1)
    ink = (0.9 * size / 32 + 0.5 - torch.hypot(rx - t * dx, ry - t * dy)).clamp(0, 1) * mask[..., None]
    return ink.amax(1).reshape(len(mask), 1, size, size)


def splat(seg: torch.Tensor, mask: torch.Tensor, size: int, width: torch.Tensor) -> torch.Tensor:
    """As `render`, from points along the lines that each ink their neighbourhood; `width` (B) varies the pen."""
    batch, count = mask.shape
    d = seg.device
    samples = size * 16
    a, direction = fitted(seg, mask, size)
    length = direction.norm(dim=-1).clamp(min=0.25) * mask
    run = length.cumsum(1)
    total = run[:, -1:]
    at = (torch.arange(samples, device=d)[None] + torch.rand(batch, 1, device=d)) / samples * total
    k = torch.searchsorted(run, at).clamp(max=count - 1)

    def take(t: torch.Tensor) -> torch.Tensor:
        return torch.gather(t, 1, k[..., None].expand(-1, -1, 2))

    own = torch.gather(length, 1, k).clamp(min=1e-6)
    t = ((at - (torch.gather(run, 1, k) - own)) / own).clamp(0, 1)
    point = take(a) + take(direction) * t[..., None]
    half = 0.9 * size / 32 * width
    reach = math.ceil(float(half.max()) + 0.5)
    around = torch.arange(-reach, reach + 1, device=d)
    cell = point.floor().long()[:, :, None, :] + torch.cartesian_prod(around, around)
    distance = (cell.float() + 0.5 - point[:, :, None, :]).norm(dim=-1)
    ink = (half[:, None, None] + 0.5 - distance).clamp(0, 1) * ((cell >= 0) & (cell < size)).all(-1)
    flat = (cell[..., 1].clamp(0, size - 1) * size + cell[..., 0].clamp(0, size - 1)).reshape(batch, -1)
    image = torch.zeros(batch, size * size, device=d).scatter_reduce_(1, flat, ink.reshape(batch, -1), "amax")
    return image.reshape(batch, 1, size, size)
