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

`/guess` guesses what is being drawn after every line; `/write` reads printed letters or numbers. Both run in the browser (`web/src/recognise/`) with no inference library. Both are small convolutional networks on a picture of the strokes (letters 32×32 from `tools/train_recognisers.py`, drawings 48×48 from `tools/train_guesser.py`), so stroke order and speed are not used. The guesser (1.3 million weights, 1.8 MB to fetch, about 50 million multiplications) runs in a worker so that its arithmetic never delays a line. `docs/guessing-models.md` has both guessers, their data and what they score.

- The guesser knows the 345 things of [Quick, Draw!](https://github.com/googlecreativelab/quickdraw-dataset) (Google, CC BY 4.0), of which it will say 343; "What can you guess?" on the screen lists them. It is trained on finished and half-finished drawings. It has no "something else": below a 20% best chance it says it does not know, and an unfamiliar drawing can still get a confident wrong guess.
- **Second opinion.** Once the pen rests, the lines also go to this app's server (`src/app/second_opinion.py`, `POST /api/guess`), and the browser averages the answer's chances with its own. When our own server model's file is in the app's home it answers (9 million weights, 18 MB, one processor core, about 30 ms); it is not published anywhere yet, so otherwise DeiT tiny (22 MB, Apache 2.0) is fetched into the app's home the first time it is wanted. Off, not yet fetched or unreachable, the browser guesses alone. The `second_opinion` setting turns it off.
- Children's drawings are far harder than adults'. On drawings by ages 2 to 10 held out from training, the shipped browser model gets its first guess right 49% of the time (the one before: 33%) among all 345 things (`docs/guessing-models.md`).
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

Everything else drawn is kept too (same setting), in the `sessions` table: one row for each drawing, guessing game, piece of writing and unmarked sheet, brought up to date a moment after each line (`web/src/keep.ts`, `src/app/sittings.py`). It holds the lines as they are now and the latest guesses or reading, not what was rubbed out, and not what a child was asked to draw.

## The app

- `src/app/`: `server/app.py` (routes), `pictures.py`, `worksheets.py`, `models.py` + `migrations/`, `settings.py`, `cli.py`; everything shared is [strata-python](https://github.com/jburnhams/strata-python).
- `web/`: React on [strata-react](https://github.com/jburnhams/strata-react); types generated from the server's OpenAPI schema; MSW handlers (`web/src/mocks/`) serve tests, Storybook and screenshots.
