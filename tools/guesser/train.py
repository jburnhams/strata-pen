"""Training one network, and measuring it."""

import json
import time
from collections.abc import Callable
from pathlib import Path

import torch
import torch.nn.functional as F

from guesser import nets
from guesser.draw import Set, augment, cut, render, splat

Model = Callable[[torch.Tensor], torch.Tensor]  # pictures (B, 1, size, size) to scores (B, labels)


@torch.no_grad()
def measure(model: Model, data: Set, size: int, batch: int = 512) -> dict[str, dict[str, float]]:
    """How often the right thing is the first guess, or in the first three: on finished and half-made drawings."""
    device = data.seg.device
    result: dict[str, dict[str, float]] = {}
    for name, frac in (("finished", 1.0), ("half", 0.5)):
        first = three = 0
        for at in torch.arange(data.n, device=device).split(batch):
            seg, _, mask = data.batch(at, cap=384)
            if frac < 1:
                mask = cut(seg, mask, torch.full((len(at),), frac, device=device))
            top = model(render(seg, mask, size)).topk(3, 1).indices
            hit = (top[:, :, None] == data.labels[at][:, None, :]).any(2)
            first += int(hit[:, 0].sum())
            three += int(hit.any(1).sum())
        result[name] = {"first": first / data.n, "three": three / data.n}
    return result


def line(result: dict[str, dict[str, float]]) -> str:
    return ", ".join(f"{k} {v['first']:.1%} first, {v['three']:.1%} in three" for k, v in result.items())


def load(data: Path, name: str, device: str) -> tuple[torch.nn.Module, str]:
    saved = torch.load(data / "runs" / f"{name}.pt", map_location=device, weights_only=True)
    net = nets.build(saved["arch"], len(saved["labels"])).to(device).eval()
    net.load_state_dict(saved["weights"])
    return net, saved["arch"]


def train(
    data: Path,
    arch: str,
    name: str,
    examples: int,
    teacher: str | None = None,
    batch: int = 512,
    children_share: float = 0.1,
    device: str = "cuda",
) -> None:
    """Train on `examples` augmented drawings and save `runs/<name>.pt`.

    With children's drawings packed, a share of each batch is theirs. Theirs are only asked to tell apart the things
    children were asked to draw: with every thing to choose from, the net learns that a childish line means one of
    those few, and stops guessing the others for the child at the screen.
    """
    torch.manual_seed(0)
    torch.backends.cudnn.benchmark = True
    size = nets.SIZES[arch]
    main = Set(data, "qd_train", device)
    labels = len(main.names)
    has_children = (data / "packed" / "kids_train.npz").is_file() and children_share > 0
    kids = Set(data, "kids_train", device) if has_children else None
    check = Set(data, "kids_val", device) if has_children else Set(data, "qd_test", device)
    asked = torch.zeros(labels, dtype=torch.bool, device=device)
    theirs = int(batch * children_share) if kids else 0
    if kids:
        asked[kids.labels[kids.labels >= 0]] = True

    net = nets.build(arch, labels).to(device).to(memory_format=torch.channels_last)
    average = nets.build(arch, labels).to(device).eval()
    average.load_state_dict(net.state_dict())
    guide = load(data, teacher, device) if teacher else None

    steps = examples // batch
    optimiser = torch.optim.AdamW(net.parameters(), 3e-3, weight_decay=0.05)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimiser, 3e-3, total_steps=steps, pct_start=0.08)
    scaler = torch.amp.GradScaler(device)
    order, at, began = torch.randperm(main.n, device=device), 0, time.time()
    (data / "runs").mkdir(exist_ok=True)

    for step in range(steps):
        mine = batch - theirs
        if at + mine > main.n:
            order, at = torch.randperm(main.n, device=device), 0
        idx = order[at : at + mine]
        at += mine
        seg, stroke, mask = main.batch(idx, cap=160)
        parts = [augment(seg, stroke, mask)]
        target = torch.zeros(batch, labels, dtype=torch.bool, device=device)
        target[torch.arange(mine), main.labels[idx, 0]] = True
        barred = torch.zeros_like(target)
        if kids:
            k = torch.randint(kids.n, (theirs,), device=device)
            seg, stroke, mask = kids.batch(k, cap=384)
            parts.append(augment(seg, stroke, mask, child=0.3))  # theirs wobble already
            right = kids.labels[k]
            rows = torch.arange(mine, batch, device=device)[:, None].expand_as(right)
            target[rows[right >= 0], right[right >= 0]] = True
            barred[mine:] = ~asked
        width = torch.exp((torch.rand(batch, device=device) - 0.5) * 0.4)

        def pictures(size: int, parts: list, width: torch.Tensor) -> torch.Tensor:
            widths = width.split([len(m) for _, m in parts])
            return torch.cat([splat(s, m, size, w) for (s, m), w in zip(parts, widths, strict=True)])

        image = pictures(size, parts, width)
        with torch.autocast(device, dtype=torch.float16):
            scores = net(image.to(memory_format=torch.channels_last))
        scores = scores.float().masked_fill(barred, -1e4)
        logp = scores.log_softmax(1)
        hard = -torch.where(target, logp, -torch.inf).logsumexp(1)
        smooth = -torch.where(barred, 0.0, logp).sum(1) / (~barred).sum(1)
        loss = (0.95 * hard + 0.05 * smooth).mean()
        if guide:  # learn mostly from the teacher's scores for the same drawings
            with torch.no_grad(), torch.autocast(device, dtype=torch.float16):
                taught = guide[0](pictures(nets.SIZES[guide[1]], parts, width))
            taught = taught.float().masked_fill(barred, -1e4)
            soft = F.kl_div(
                (scores / 2).log_softmax(1), (taught / 2).log_softmax(1), log_target=True, reduction="batchmean"
            )
            loss = 0.3 * loss + 0.7 * soft * 4
        optimiser.zero_grad(set_to_none=True)
        scaler.scale(loss).backward()
        scaler.step(optimiser)
        scaler.update()
        schedule.step()
        with torch.no_grad():
            decay = min(0.999, step / (step + 20))
            for kept, now in zip(average.state_dict().values(), net.state_dict().values(), strict=True):
                if kept.dtype.is_floating_point:
                    kept.lerp_(now, 1 - decay)
                else:
                    kept.copy_(now)
        if step % max(1, steps // 10) == 0 or step == steps - 1:
            print(
                f"step {step}/{steps} {time.time() - began:.0f}s loss {float(loss):.2f} {line(measure(average, check, size))}",
                flush=True,
            )
            saved = {"arch": arch, "labels": main.names, "weights": average.state_dict()}
            torch.save(saved, data / "runs" / f"{name}.pt")

    for split in ("kids_test", "qd_test"):
        if (data / "packed" / f"{split}.npz").is_file():
            result = measure(average, Set(data, split, device), size)
            print(f"{name} on {split}: {line(result)}", flush=True)
            (data / "runs" / f"{name}-{split}.json").write_text(json.dumps(result) + "\n")
