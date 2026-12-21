# Design brief

## Goal

A drawing app a child can use alone, on a pen display first, and with a mouse or a finger (iPhone). Drawing must feel immediate. Later the same canvas answers worksheets: draw on a printed scene and have the strokes read and marked.

## Where things live

| Piece | Where | Why there |
| --- | --- | --- |
| Low-latency ink canvas (`SketchPad`), paint pickers, stroke model | strata-react | any app can use them |
| Reading strokes and marking them (`strata_python.ink`) | strata-python | any server can mark an answer |
| Screens, paint box, worksheet scenes, what is kept | this repo | this app's own |

## Ink

Native pointer events outside React; `pointerrawupdate`, coalesced and predicted samples where the browser has them; a desynchronized top canvas for the line being drawn; the browser's Ink API where present. A finger is ignored while a pen is near.

## Worksheets

`src/app/worksheets.py` declares each sheet: the printed art (drawn by `web/src/draw/Scene.tsx`), where each object is, and the parts asked of it. The browser gets no answers. It sends the drawing and the log of changes; `strata_python.ink` turns strokes into marks, rings, joins and colouring, finds which object each touches, and scores each part with that part's tolerances. Answers are stored with their strokes (setting `record`), so they can be replayed and re-marked when a tolerance changes (`app answers`).

The tolerances have only been tried on made-up strokes. They need checking against real recorded ones before a mark is trusted.

Scenes are this app's own. Published schemes' pictures are copyrighted and stay out of the repository.

## The app

- `src/app/`: `server/app.py` (routes), `pictures.py`, `worksheets.py`, `models.py` + `migrations/`, `settings.py`, `cli.py`; everything shared is [strata-python](https://github.com/jburnhams/strata-python).
- `web/`: React on [strata-react](https://github.com/jburnhams/strata-react); types generated from the server's OpenAPI schema; MSW handlers (`web/src/mocks/`) serve tests, Storybook and screenshots.
