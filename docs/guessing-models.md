# The drawing guesser's models

Two networks guess what is being drawn, both trained by `tools/train_guesser.py` on pictures of the strokes (stroke order and speed are not used):

| | where | picture | weights | multiplications | download |
|---|---|---|---|---|---|
| `mobile` | the browser (`web/src/recognise/models/drawings.json`, run by `model.ts`) | 48×48 | 1.3 million, signed bytes | 52 million | about 1.8 MB |
| `server` | this app's server (`src/app/second_opinion.py`) | 64×64 | 9.2 million, half floats | 580 million | 18 MB |

`mobile` is depthwise-separable blocks and learns from `server`'s scores for the same drawings. Rounding its weights to bytes, one scale for each filter, costs nothing measurable.

## Training again

    uv run tools/train_guesser.py all --data <folder> [--children <folder of CSVs>] [--captured <folder>]

About four hours on an RTX 3060. On the home machine run it under a strata-models GPU lease (`scripts/drawing_guesser_train.py` there). It writes the browser model into the checkout and `guesser.onnx` with its labels into `<folder>/export/`. To use a new server model: copy the labels to `src/app/guess_labels_own.json`, put its SHA-256 in `OWN_SHA256` in `second_opinion.py`, and put the file in `<app home>/models/guesser-own-<first 12 of the hash>.onnx`.

Training distorts each drawing: turned, stretched, cut off part way, and, as children draw, each stroke a little off and at its own size with long lines bent. When children's drawings are given, they are a tenth of each batch, and are only asked to tell apart the things children were asked to draw. Asked to choose among all 345, a network learns that a childish line means one of those 48 things; that scored much higher on the children's test and was wrong for a child drawing anything else.

## Data and licences

| data | used for | licence |
|---|---|---|
| [Quick, Draw!](https://github.com/googlecreativelab/quickdraw-dataset), Google: 30,000 recognised drawings of each of 345 things | training; 34,500 others, from the other end of each file, for measuring | CC BY 4.0 |
| Children's drawings, ages 2 to 10, [Long et al. 2024](https://osf.io/qymjr): 35,000 usable, 48 things | measuring (40%), and training the models marked so (50%) | The article is CC BY 4.0. No licence file was found with the data on OSF; the project's notes elsewhere give CC BY-NC-SA 4.0. Treated as non-commercial: the drawings are not kept in git. So the committed browser weights (`drawings.json`), which learned from them, are CC BY-NC-SA 4.0, non-commercial; retrain without `--children` for weights free of that |

The children's drawings are split by session, so no child's sitting is both trained on and measured.

Looked at and not used: [TU-Berlin](https://cybertron.cg.tu-berlin.de/eitz/projects/classifysketch/) (CC BY 4.0, 188 things shared, only 80 drawings each), SketchyCOCO (CC BY 4.0, few things), Sketchy (no licence stated), DomainNet (non-commercial).

## Results

Share of drawings guessed first and in the first three, among all 345 things. "Half" is the first half of each drawing by length, as the game sees it while the child is still drawing. Children's figures are on the 14,035 held-out drawings.

| model | trained on | children, finished | children, half | Quick, Draw!, finished | Quick, Draw!, half |
|---|---|---|---|---|---|
| browser before (32×32) | 5,000 a thing | 33.1 / 47.7 | 18.1 / 30.9 | 77.0 / 91.7 | 35.5 / 58.6 |
| DeiT tiny (fetched) | Quick, Draw! | 37.5 / 52.2 | 13.6 / 22.8 | 80.3 / 94.1 | 20.6 / 37.3 |
| browser, Quick, Draw! only | Quick, Draw! only | 36.4 / 51.2 | 17.4 / 29.1 | 79.2 / 93.2 | 37.7 / 61.3 |
| **browser now** | and children's | 49.5 / 64.1 | 29.1 / 44.1 | 78.8 / 93.1 | 37.4 / 61.2 |
| **server** | and children's | 51.4 / 65.4 | 32.2 / 47.6 | 81.0 / 93.9 | 40.2 / 63.6 |

What the child at the screen gets, the two averaged (the server's counting 0.75 when it is ours, 0.5 when it is DeiT), on the children's finished / half-finished drawings:

| browser | with DeiT | with our server model |
|---|---|---|
| before | 37.9 / 52.3, 16.5 / 28.7 | |
| Quick, Draw! only | 39.3 / 54.1, 16.0 / 26.9 | 49.6 / 63.7, 29.1 / 43.9 |
| **now** | 45.3 / 60.3, 19.8 / 32.6 | 52.0 / 65.9, 32.3 / 47.5 |

One change at a time, 8 million examples each (children's finished, first / three): more Quick, Draw! alone 31.3 / 45.8; childlike distortion 31.6 / 45.8; children's drawings in the batches 33.7 / 49.7; stroke order as shading 34.0 / 50.5 (not taken up); the old design at 48×48 34.3 / 50.0; the new design at 48×48 **37.1 / 53.7**. The rest of the gain is from training longer and from the server model as teacher.
