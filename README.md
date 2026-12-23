# strata-pen

A drawing app for children, made for a pen. It is meant for a pen display (Huion Kamvas and the like) and works with a mouse or a finger too, an iPhone included. A FastAPI backend and CLI (`src/app/`) with a React frontend (`web/`) built on [strata-react](https://github.com/jburnhams/strata-react); made from [python-app-template](https://github.com/jburnhams/python-app-template).

- **Draw**: pen, marker, crayon, rainbow, picture stamps and a rubber; nine colours and three sizes; undo and redo. A pen's pressure changes the line, its eraser end rubs out, and while the pen is near a resting hand draws nothing.
- **Keep**: the picture on the sheet survives a reload. *Keep* puts it in *My pictures* (the app's database); *Save image* makes a PNG (on an iPhone, through the share sheet, which needs HTTPS).
- **Worksheet**: draw on a printed scene (count sticks, colour apples, ring a balloon, join groups to numbers), then *Check*. What is drawn and coloured is sent with its timing, marked by `strata_python.pen_canvas`, and can be played back.
- **Trace and colour**: follow a grey line or colour inside a shape; each is scored (how much stayed on the line or inside, how much was done) and every raw pen sample is kept with the answer.

The ink itself is strata-react's `SketchPad`: it listens to the browser directly and paints outside React, using every sample a pen sends plus the browser's prediction of the next, so the line keeps up with the hand.

## Quick start

```bash
uv sync                                  # creates .venv from uv.lock (install uv: https://docs.astral.sh/uv/)
cd web && npm ci && npm run build && cd ..
uv run app serve                         # http://127.0.0.1:8360/
uv run app serve --host 0.0.0.0          # also reachable from a phone or tablet on the same network
```

The app has no login: use `--host 0.0.0.0` only on a network you trust.

A Kamvas is a second screen with a pen: open the app in Chrome or Edge on that screen and press F11. On Windows, turn off "press and hold for right-click" for the pen if a held pen opens a menu.

`/guess` is a drawing guessing game and `/write` reads printed letters and numbers, in the browser (the game also asks the server for a second opinion) ([how](docs/overview.md#guessing-and-reading)).

Other commands: `uv run app doctor`, `uv run app pictures`, `uv run app answers` (kept worksheet answers, marked again), `uv run app set record off` (stop keeping answers and sittings).

Pictures and answers are kept in `~/.pen/pen.db` unless `STRATA_DB_URL` or `PEN_DATABASE_URL` names a database. For hot reload, run `./app serve` and `cd web && npm run dev` in two terminals.

## Documentation

| Document | What it is |
|---|---|
| [docs/overview.md](docs/overview.md) | The design brief: goals, architecture, how a worksheet is marked. |
| [docs/implementation-plan.md](docs/implementation-plan.md) | What to build next, in order. |
| [docs/progress.md](docs/progress.md) | The log of what was tried, measured and decided. |
| [docs/deploying.md](docs/deploying.md) | Running it as a service. |
| [AGENTS.md](AGENTS.md) | Repository conventions and commands (for people and coding agents). |

## Tests

```bash
scripts/check                            # lockfile, ruff, pyright, ty, unit tests + coverage
uv run pytest tests/integration -n auto  # CLI and HTTP API end to end
uv run strata-db check                   # the migrations match the models
cd web && npm run lint && npm run typecheck && npm run api-types:check
cd web && npm run test:coverage:gate     # web unit + jsdom tests against coverage-floor.json
cd web && npm run test:visual            # screenshots of every screen and story, light and dark
```

The web app needs Node 26 (`.nvmrc`). See [tests/README.md](tests/README.md) and [web/tests/README.md](web/tests/README.md).
