# Design brief

## Goal

A drawing app a child can use alone, on a pen display first, and with a mouse or a finger (iPhone). Drawing must feel immediate. Later the same canvas answers worksheets: draw on a printed scene and have the strokes read and marked.

## Where things live

| Piece | Where | Why there |
| --- | --- | --- |
| Low-latency ink canvas (`SketchPad`), paint pickers, stroke model, worksheet canvas (`PenCanvas`) | strata-react | any app can use them |
| Replaying and marking a worksheet (`strata_python.pen_canvas`) | strata-python | any server can mark an answer |
| Screens, paint box, worksheet scenes, what is kept | this repo | this app's own |

## Guessing and reading

`/guess` guesses what is being drawn after every line; `/write` reads printed letters or numbers. Both run in the browser (`web/src/recognise/`): no inference library, no server call, nothing kept or sent. Each model is a three-layer convolutional network of about 170,000 weights, trained by `tools/train_recognisers.py` on a 32×32 picture of the strokes, so stroke order and speed are not used.

- The guesser knows 40 things and is trained on finished and half-finished [Quick, Draw!](https://github.com/googlecreativelab/quickdraw-dataset) drawings (Google, CC BY 4.0). It has no "something else": below a 20% best chance it says it does not know, and an unfamiliar drawing can still get a confident wrong guess.
- The reader reports what was written: each character alone, from its shape and its place on the lines, with no dictionary. It is trained on distorted copies of the letter shapes in `tools/letter_shapes.py` and on the 40 training writers of [UJIpenchars2](https://archive.ics.uci.edu/dataset/177) (CC BY 4.0). On that set's other 20 writers it got 87% of single characters and 63% of words composed from them exactly right (78% ignoring capitals). Those writers are adults: how well it reads a real child is **not yet measured**. Joined-up writing and letters that touch are not split.
- The research brief's first choice for words, the [Xournal++ online HTR model](https://huggingface.co/PellelNitram/xournalpp-htr-online-htr) (MIT weights, trained on IAM-OnDB, which is for non-commercial research only), is not used. On the same test writers it got 67% of words but 37% of single characters, and is 3.8 MB against about 215 KB.

## Ink

Native pointer events outside React; `pointerrawupdate`, coalesced and predicted samples where the browser has them; a desynchronized top canvas for the line being drawn; the browser's Ink API where present. A finger is ignored while a pen is near.

## Worksheets

`src/app/worksheets.py` declares each sheet as `strata_python.pen_canvas` parameters (the objects, regions and a rule per task) plus the print that is not an object (drawn by `web/src/draw/Scene.tsx`). strata-react's `PenCanvas` draws, colours and rubs out, and sends its event log; the server replays and marks it, and the browser never gets a rule. Answers are stored with their events (setting `record`), so they can be replayed and re-marked when the library's rules change (`app answers`). Answers from before the event log are kept in the table but not re-marked.

How forgiving each task is comes from `pen_canvas.Tolerances`, set beside the sheet in `worksheets.py`; every value has only been tried on made-up strokes. They need checking against real recorded ones before a mark is trusted.

Scenes are this app's own. Published schemes' pictures are copyrighted and stay out of the repository.

## Tracing and colouring in

`src/app/exercises.py` declares the sheets: a trace is a `TraceTask` over grey guide lines, scored on how much of the line was followed and how much ink stayed on it; colouring in is a `ShadeTask` drawn with a wide crayon, scored on how full the shape is and how much ink stayed inside. The shapes are this app's own and every tolerance has only been tried on made-up strokes.

Each answer, worksheet or exercise, is kept (while recording is on) with the raw `strata.ink` recording (every sample with pressure and tilt, cancelled contacts, undo; strata-react `createInkRecorder`, read by `strata_python.ink_recording`), so tolerances can be tuned on real attempts and later activities (guided letters) can reuse them.

## The app

- `src/app/`: `server/app.py` (routes), `pictures.py`, `worksheets.py`, `models.py` + `migrations/`, `settings.py`, `cli.py`; everything shared is [strata-python](https://github.com/jburnhams/strata-python).
- `web/`: React on [strata-react](https://github.com/jburnhams/strata-react); types generated from the server's OpenAPI schema; MSW handlers (`web/src/mocks/`) serve tests, Storybook and screenshots.
