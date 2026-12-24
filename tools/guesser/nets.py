"""The two networks: `mobile` runs in the browser (depthwise-separable, so `web/src/recognise/model.ts` can run it
quickly), `server` is the larger one this app's server runs, which also teaches the small one."""

import torch
import torch.nn.functional as F
from torch import nn

SIZES = {"mobile": 48, "server": 64}  # the picture each reads


def cbr(i: int, o: int, k: int = 3, s: int = 1, g: int = 1, relu: bool = True) -> nn.Sequential:
    return nn.Sequential(
        nn.Conv2d(i, o, k, s, k // 2, groups=g, bias=False), nn.BatchNorm2d(o), nn.ReLU() if relu else nn.Identity()
    )


class Inverted(nn.Module):
    """Widen, filter each channel by itself, narrow; added to what came in where the shape allows."""

    def __init__(self, i: int, o: int, stride: int, widen: int):
        super().__init__()
        h = i * widen
        self.a, self.b, self.c = cbr(i, h, 1), cbr(h, h, 3, stride, h), cbr(h, o, 1, relu=False)
        self.skip = stride == 1 and i == o

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        y = self.c(self.b(self.a(x)))
        return x + y if self.skip else y


def mobile(labels: int) -> nn.Sequential:
    """1.3 million parameters, 52 million multiplications."""
    layers: list[nn.Module] = [cbr(1, 32, 3, 2)]
    i = 32
    for channels, blocks, stride in ((48, 2, 1), (64, 2, 2), (128, 3, 2), (192, 2, 2)):
        for k in range(blocks):
            layers.append(Inverted(i, channels, stride if k == 0 else 1, 4))
            i = channels
    layers += [cbr(i, 768, 1), nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Dropout(0.1), nn.Linear(768, labels)]
    return nn.Sequential(*layers)


class SE(nn.Module):
    def __init__(self, c: int):
        super().__init__()
        self.a, self.b = nn.Linear(c, c // 8), nn.Linear(c // 8, c)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return x * torch.sigmoid(self.b(F.relu(self.a(x.mean((2, 3))))))[:, :, None, None]


class Res(nn.Module):
    def __init__(self, i: int, o: int, stride: int):
        super().__init__()
        self.a, self.b, self.se = cbr(i, o, 3, stride), cbr(o, o, relu=False), SE(o)
        self.down = nn.Identity() if stride == 1 and i == o else cbr(i, o, 1, stride, relu=False)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return F.relu(self.se(self.b(self.a(x))) + self.down(x))


def server(labels: int) -> nn.Sequential:
    """9 million parameters, 580 million multiplications."""
    layers: list[nn.Module] = [cbr(1, 64)]
    i = 64
    for channels, blocks in ((64, 2), (128, 2), (256, 3), (384, 2)):
        for k in range(blocks):
            layers.append(Res(i, channels, 2 if k == 0 else 1))
            i = channels
    layers += [nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Dropout(0.2), nn.Linear(i, labels)]
    return nn.Sequential(*layers)


def build(arch: str, labels: int) -> nn.Sequential:
    return {"mobile": mobile, "server": server}[arch](labels)
