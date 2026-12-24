# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "torch", "onnx"]
# ///
"""Train the drawing guesser: the small network the browser runs, and the larger one this app's server runs.

    uv run tools/train_guesser.py all --data <folder> [--children <folder of CSVs>] [--captured <folder>]

fetches Quick, Draw! (CC BY 4.0, 7 GB) into the data folder, packs it, trains the server network, trains the browser
network with the server one as its teacher, and exports both: `drawings.json` and its sample into
`web/src/recognise/models/`, `guesser.onnx` and its labels into `<data>/export/`. About four hours on an RTX 3060.
Each step can also be run by itself (`fetch`, `pack`, `train`, `export`). `docs/guessing-models.md` says what the
data is, its licences and what came of it.

`--children` takes `full_dataset_with_strokes/*.csv` of Long et al.'s children's drawings. A model trained with them
is **not for publishing** without reading their licence: see the docs. To train the browser model as committed, leave
`--children` out and use `pack`, then `train --arch mobile`, then `export --arch mobile` (no teacher). `--captured` is our own drawings: one
`<thing>.ndjson` per thing, lines of Quick, Draw!'s simplified shape (`{"recognized": true, "drawing": [[xs, ys],
...]}`); they are private and stay on this machine.
"""

import argparse
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "web" / "src" / "recognise" / "models"
EXAMPLES = {"server": 24_000_000, "mobile": 30_000_000}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("step", choices=["all", "fetch", "pack", "train", "export"])
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--children", type=Path)
    parser.add_argument("--captured", type=Path)
    parser.add_argument("--arch", choices=list(EXAMPLES), default="mobile", help="for train and export")
    parser.add_argument("--teacher", help="for train: the name of a run to learn from")
    parser.add_argument("--examples", type=int, help="how many drawings to train on")
    parser.add_argument("--device", default="cuda")
    args = parser.parse_args()
    for folder in (args.children, args.captured):
        if folder and not folder.is_dir():
            parser.error(f"no folder {folder}")

    from guesser import data, export
    from guesser.train import train

    out = args.data / "export"
    if args.step in ("all", "fetch"):
        data.fetch(args.data)
    if args.step in ("all", "pack"):
        data.pack(args.data, args.children, args.captured)
    if args.step == "train":
        examples = args.examples or EXAMPLES[args.arch]
        train(args.data, args.arch, args.arch, examples, args.teacher, device=args.device)
    if args.step == "all":
        for arch, teacher in (("server", None), ("mobile", "server")):
            train(args.data, arch, arch, args.examples or EXAMPLES[arch], teacher, device=args.device)
    out.mkdir(parents=True, exist_ok=True)
    if args.step == "all" or (args.step == "export" and args.arch == "server"):
        export.server(args.data, "server", out)
    if args.step == "all" or (args.step == "export" and args.arch == "mobile"):
        export.browser(args.data, "mobile", OUT, args.device)


if __name__ == "__main__":
    main()
