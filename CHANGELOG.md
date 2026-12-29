# Changelog

Newest first, grouped by day. One entry per change, in the same commit or PR as the change.

## 2026-12-29: browser faults are logged

- Takes strata-react 3.24.4 and starts its client log in the web app's `main.tsx`, so errors and slow or failed requests reach the site's collector.

## 2026-12-24: Python 3.13 or later

- `requires-python`, `uv.lock` and the lint and type-check targets now say 3.13, the version CI and the deployments already run.

## 2026-12-24: one CI job per PR

- `.github/workflows/ci.yml`: one Linux job with parallel steps replaces the separate jobs a PR waited for.
- `.github/workflows/extended.yml`: other platforms and older Pythons, which nothing waits for.

## 2026-12-24

**Better drawing guessers.** Jonathan asked for both the browser model and a bigger server one to be improved, with more data.
- The browser guesser is a new network (depthwise-separable, 48x48 picture, 1.3 million weights, 1.8 MB) trained on 30,000 Quick, Draw! drawings a thing (was 5,000), with childlike distortion: on children's drawings its first guess is right 49% of the time among 345 things (was 33%), and on Quick, Draw! 79% (was 77%). The committed weights also learned from Long et al.'s children's drawings, so they are CC BY-NC-SA 4.0, non-commercial (see `NOTICE`); no drawings are in the repository. Scores and method: `docs/guessing-models.md`.
- A server model of our own (64x64, 18 MB) is used in place of DeiT when its file is in the app's home; it is not published yet, and counts for 0.75 of the average (`share` in `POST /api/guess`; `second_opinion.py`, `combine.ts`, `openapi.json`, `guess_labels_own.json`).
- `web/src/recognise/`: `model.ts` runs a listed model (grouped and strided convolutions, adds, averaging) with a faster path for 1x1 convolutions; `raster.ts` draws at the model's size; new weights and sample.
- **new** `tools/train_guesser.py`, `tools/guesser/`; the drawing half of `tools/train_recognisers.py` is gone (it now trains only the letter reader). `NOTICE`: the children's drawings.

## 2026-12-23

**macOS CI runs in its own workflow, so nothing waits for it**
Asked: still see real macOS failures, without waiting for runners that are slow to start.

- **new** `.github/workflows/macos.yml`: the macOS jobs, moved as they were.
- The other workflows no longer have macOS in their matrices; docs that describe CI say so.

## 2026-12-22

**Every sitting is kept in the database.** Jonathan asked for all sessions to be persisted in the shared database.
- Drawings, guessing games (with the guesses), writing (with what was read) and sheets not yet marked are kept from the first line, without Keep or Done; `record` off keeps none of them. The guessing game's "nothing is kept" no longer holds.
- **new** `src/app/sittings.py`, `web/src/keep.ts`, the `sessions` table and its migration, `tests/unit/test_sittings.py`; `models.py`, `server/app.py` (`PUT /api/sessions/{key}`), the draw, guess, write and settings screens, `draw/Sheet.tsx`, the mock server and web tests; settings screen baselines; `docs/overview.md`, `README.md`, `AGENTS.md`.

**The guessing game knows 345 things, lists them, and can get a second opinion.** Jonathan asked for a better recogniser that stays small in the browser, a server option that does not need the GPU, and a list of what it can recognise.
- The guesser's weights (`web/src/recognise/models/drawings.json` and its sample) are now trained on a GPU on 5,000 drawings a thing for 20 epochs. On children's drawings its first guess is right 33% of the time among 345 things and 57% among 40 (the earlier stand-in: 28% and 53%). `docs/overview.md` updated; this corrects its earlier figures.
- Review fixes: "Browser only" now sends no drawing to the server (`useGuesses.ts`, it read the setting nowhere); captured drawings' copies are seeded from the job, not per pool worker (`tools/train_recognisers.py`); a drawing is capped at 20,000 points in all (`second_opinion.py`); a crashed guessing worker fails what was waiting and is replaced (`guesser.ts`); more plural names are worded "some" (`say.ts`); tests for each.
- `web/src/recognise/`: **new** `guesser.ts` and `worker.ts` (guessing off the page's thread), `useGuesses.ts`, `combine.ts`, `Things.tsx` (the searchable list); `model.ts` runs deeper networks; `say.ts` words plurals and places; `models/drawings.json` is the 345-thing network.
- **new** `src/app/second_opinion.py`, `guess_labels.json`; `server/app.py` `POST /api/guess`; `settings.py` `second_opinion` (on by default), also on the settings page.
- `tools/train_recognisers.py`: the guesser is trained with torch, on a GPU when there is one, and `--captured` adds drawings of our own.
- `pyproject.toml`, `uv.lock`: numpy, onnxruntime, pillow. `NOTICE`: DeiT tiny (Apache 2.0).
- **new** `tests/unit/test_second_opinion.py`, `tests/data/tiny_guesser.onnx`, `web/tests/unit/guessing.test.ts`, `web/tests/utils/worker.ts`; baselines of the guess and settings screens.

**Guess my drawing, and reading printed letters.** Jonathan asked for a guessing game and letter and word recognition from strokes, in the browser.
- `web/src/recognise/` (**new**): the drawing-to-picture step (`raster.ts`), a small network in plain TypeScript (`model.ts`), grouping strokes into characters and reading them with no dictionary (`letters.ts`), and the trained weights and test samples (`models/`).
- `tools/train_recognisers.py`, `tools/letter_shapes.py` (**new**): train them. Guesser: 40 Quick, Draw! categories. Reader: distorted copies of hand-written letter shapes plus UJIpenchars2's 40 training writers (CC BY 4.0, in `NOTICE`); 87% of characters and 63% of words on its other 20, all adults. Not yet measured on a child.
- `web/src/screens/GuessScreen.tsx`, `WriteScreen.tsx` (**new**), `routes.tsx`, `Layout.tsx`, `DrawScreen.tsx`: `/guess` and `/write`, linked from the sheet and the side nav.
- `web/tests/unit/recognise.test.ts`, `web/tests/integration/RecogniseScreens.test.tsx`, `web/stories/recognise.stories.tsx` (**new**), `web/strata-visual.config.ts`, baselines.
- `docs/overview.md`, `docs/implementation-plan.md`, `README.md`, `NOTICE` (Quick, Draw! CC BY 4.0).

**strata-python from PyPI again.** 1.0.22 has the `shade` task and ink recordings.
- `pyproject.toml`, `uv.lock`: `strata-python[db]>=1.0.22,<2`, no more commit pin.

**Tracing and colouring-in exercises.** Asked for: tracing and colouring exercises, scoring how closely a line follows a shape and how well colour stays inside, keeping every raw sample.
- **new** `src/app/exercises.py`, `tests/unit/test_exercises.py`: eight sheets and `GET /api/exercises`; answers go to the worksheet's marking route.
- `src/app/worksheets.py`, `models.py`, **new** `migrations/20261222_066e570c40bd_answers_keep_their_raw_recording.py`: the raw recording is kept with each answer (while recording is on), and results carry their scores. Each sheet says its `kind` (worksheet, trace or colour), which picks its icon.
- `web/src/screens/ExercisesScreen.tsx` (**new**), `web/src/draw/Sheet.tsx` (**new**, moved out of `WorksheetScreen.tsx`), `routes.tsx`, `Layout.tsx`, `DrawScreen.tsx`, mocks, stories, tests and baselines.
- `pyproject.toml`, `web/package.json`: strata-react 3.2.0; strata-python pinned to the `main` commit of strata-python#303 (since replaced by the release, above).

**The worksheet sets its own tolerances.** Jonathan asked for variable tolerances in the pen canvas; the library has them, and this sheet uses them.
- `src/app/worksheets.py`: a retraced stick counts once, a ring may be drawn in pieces, the colour on top wins.
- `tests/unit/test_worksheets.py`: each of those.
- `src/app/drawing.py` (**new**): the free-drawing models, which came from `strata_python.ink`; that module is gone. Same fields, so stored pictures and the API are unchanged.
- `pyproject.toml`, `uv.lock`: the strata-python commit with `Tolerances`. `docs/overview.md` no longer says they are fixed.

**The worksheet uses the libraries' `PenCanvas`.** Jonathan asked to see whether the new pen canvas could replace or merge with the app's own worksheet code; it could.
- `src/app/worksheets.py`: the picnic sheet as `strata_python.pen_canvas` parameters; marks an event log; the answer kept is that log (no schema change; older rows are not re-marked).
- `web/src/screens/WorksheetScreen.tsx`: `PenCanvas` (colour by tapping, rubber, undo, clear) in place of the screen's own tools; `draw/Scene.tsx` draws only the print that is not an object; `draw/playback.ts` plays the event log.
- `web/src/mocks/worksheet.json` (**new**) and `tests/unit/test_worksheet_fixture.py` (**new**): the mock serves the server's own sheet, checked.
- `pyproject.toml`: strata-python pinned to a `main` commit with `pen_canvas` (not yet released); `web/package.json`: `strata-react ^3.0.3`.
- Worksheet visual baselines rewritten.

## 2026-12-21

**The template becomes strata-pen: a drawing app for pen, mouse and touch, with a first marked worksheet (branch `claude/project-thread-hqfgil`)**
Asked for: a kid-friendly drawing web app for a pen display, also usable with mouse and iPhone touch, with no lag, using strata-react and adding its pen components there; then a worksheet canvas that records strokes and marks them.

- `web/src/screens/DrawScreen.tsx`, `PicturesScreen.tsx`, `WorksheetScreen.tsx` (**new**): the sheet with its tools, the gallery, and the worksheet with check and playback. `GreetingsScreen.tsx`, `LogScreen.tsx` and their tests, stories and baselines removed.
- `web/src/draw/` (**new**): paint box, what the browser holds, saving an image, the printed scene, playback.
- `web/src/api.ts`, `api.generated.ts`, `openapi.json`, `mocks/`, `routes.tsx`, `screens/Layout.tsx`, `styles/`: the new endpoints; the default strata-react look replaces the generated theme.
- `web/public/stamp-*.svg` (**new**), `NOTICE`: Noto Emoji stamps.
- `src/app/`: `pictures.py`, `worksheets.py` (**new**), a new first migration, settings (`PEN_*`, `record`), routes and commands (`pictures`, `answers`); `greet.py` removed.
- `web/tests/`, `tests/`, `web/strata-visual.config.ts` and baselines: rewritten for these screens.
- `pyproject.toml`, `web/package.json`: strata-react `^3.0.2` (`SketchPad`, moving from 2.x to 3.x); strata-python **pinned to the merge commit** that adds `strata_python.ink`, to switch to a release once one is published.
- README, AGENTS.md, `docs/`, `deploy/app.service`, test READMEs: describe this app.

## 2026-12-20

**Every dependency current: strata-python 1.0, strata-react 2.7, the System screen on `SystemPanel` (branch `claude/project-thread-8dbn9d`)**
Jonathan asked for the latest of every dependency and for the template to adopt what strata-python and strata-react have added since 2026-11-26. strata-python went 0.2.7 to 1.0.13 and strata-react 1.3.3 to 2.7.3; none of the breaking lines in strata-python's changelog (effects, stories, scores) touch the template, and strata-react's `UPGRADING.md` lists nothing the template used, so the move was the version bump and a refreshed lockfile.

- `pyproject.toml`, `uv.lock`, `AGENTS.md`: `strata-python[db]>=1.0.13,<2` (the cap is the next major now that it is 1.x); the lock also moves fastapi, starlette, uvicorn, sqlalchemy, httpx, ruff, ty 1.4, coverage, hypothesis and diff-cover.
- `web/package.json`, `web/package-lock.json`: `strata-react ^2.7.3`, `typescript7` ~7.1, the lock regenerated so every caret range sits on its newest release. Held back on purpose: `vite-plus` 1.8.0 / `vitest` 5.1.1 (the pins strata-react itself uses; 1.9 and later need vitest 5.1.2 and `npm install` failed on that pair here, so try it on Node 26), `msw-storybook-addon` pinned at 3.0.3 (3.0.4 declares a peer of msw ^2 while the template is on msw 3), `playwright` 1.65.1 (the Chromium the baselines are written with), Storybook at 10 (strata-react is on 10; 11 is out).
- `web/src/screens/SystemScreen.tsx`: **changed** to strata-react's `SystemPanel` (server, folders with their disk, `facts` for the greetings count) read through `usePoll` with a `PauseButton`, instead of the hand-written Data disk and Running sections; the finding, the `CompositionBar` and the link cards stay. The stale notice now comes from the panel, and "Not answering" lives only in the finding.
- `web/strata-visual.config.ts`: the clock is frozen (`time`), because `SystemPanel` prints the uptime from the current time and the System shots then differed on every run (found when the baselines workflow's own check failed).
- `web/tests/integration/SystemScreen.test.tsx`: the meter is named by the panel (`home folder disk space used`); the Answering and unread-disk assertions follow the new screen.
- `web/tests/integration/SystemScreen.test.tsx`, `pyproject.toml`: a test with fake timers that the poll reads each minute, stops while paused and reads at once on resume, and the strata-python comment now says a major release is what may break (an automated review's two findings).
- Checked: `scripts/check` (24 unit tests, 100%), `pytest tests/integration` (9), `app openapi --check`, web `lint`, `typecheck`, `api-types:check`, `test:coverage:gate` (41 tests, 100%), `test:integration`, `build`, `build-storybook`. Not done: `test:visual --update`. This sandbox has Chromium 158, the baselines are 159, and 54 shots differ by under 0.2% of pixels (glyph edges, checkboxes) plus the System screen's new layout; run the manual `update-visual-baselines.yml` workflow on this branch so they are written on the CI runner.

## 2026-11-26

**Web toolchain on Vite+ (branch `claude/project-thread-wu2cpj`)**
Jonathan asked whether the template used the full VoidZero stack and then to adopt Vite+ to standardise; strata-react did the same in jburnhams/strata-react#394. The template already had Vite 8, Vitest 5 and Oxlint; Biome did the formatting and the general linting. Dependencies: `vite-plus` added; `@biomejs/biome`, `oxlint` and `oxlint-tsgolint` removed (Vite+ brings Oxlint and its type-aware backend, and Oxfmt does the formatting).

- `web/package.json`: scripts call `vp` (`vp dev`, `vp build`, `vp test`), `lint` is `vp check --deny-warnings`, `format` is `vp fmt`. `vite` and `vitest` are `overrides` pointing at Vite+'s builds, and `vite-plus` is overridden to itself, because Storybook's optional peer `vite-plus ^0.1.15 || ^0.2.0` otherwise pulls in 0.2.9 and `vp migrate` then downgrades Vite and Vitest.
- `web/vite.config.ts`: new `fmt` block (single quotes, no semicolons, width 140, the style the code already had) and `lint` block (the type-aware rules from the old `.oxlintrc.json`, plus Oxlint's default correctness rules, which Biome used to cover in part). `web/biome.json` and `web/.oxlintrc.json` deleted. Not carried over: Biome's own lint rules (accessibility and style rules among them); Strata's components carry the accessibility behaviour.
- `web/tests/**`, `web/vitest*.config.ts`: imports of `vitest` rewritten to `vite-plus/test`; Oxfmt reformatted a few test files that Biome had formatted slightly differently. `web/.gitignore` **new** (`.vitest/`).
- `.github/workflows/unit.yml`, `README.md`, `AGENTS.md`, `docs/overview.md`: wording for the new lint and format commands.
- Checked: `npm run lint`, `typecheck`, `test:coverage:gate` (100% on every measure), `build`, and `test:visual` (78 of 78 shots match). `scripts/check` (lockfile, ruff, pyright, ty, 24 unit tests at 100% coverage): all passed.

## 2026-11-23

**strata-python 0.2.7: the system and page types come from the schema (branch `claude/project-thread-61o806`)**
Jonathan asked for the template to take the strata-python release that fixed the two issues found in the move above (strata-python#45, #46), so the web app no longer writes those types by hand.

- `pyproject.toml`, `uv.lock`: `strata-python[db]>=0.2.7,<0.3`.
- `src/app/server/app.py`: the `extra` callable returns `AppNumbers` and is annotated so, so `/api/system` is `PythonAppTemplateSystemInfo` in the schema with `greetings` and `home_bytes`.
- `web/openapi.json`, `web/src/api.generated.ts`: regenerated; `Page.next`, `Page.total`, `Folder.free_bytes`/`total_bytes` and `SystemInfo.commit` are required (sent, possibly null).
- `web/src/api.ts`: `SystemStatus` is `Schema<'PythonAppTemplateSystemInfo'>`, no hand-written fields.
- `web/src/screens/LogScreen.tsx`: the `page.next ?? null` fill-in is gone.
- `web/src/mocks/handlers.ts`, `web/tests/unit/logic.test.ts`: mock pages send `total: null` as the server does; a folder fixture names its unread disk fields.

**Latest strata-python and strata-react, every dependency current, the template as the example app (branch `claude/project-thread-61o806`)**
Jonathan asked for the template to use the latest strata-python and strata-react, for every other dependency to be at its latest, and for it to adopt the working practices that make it a good starting point for new apps. That meant taking strata-python from PyPI rather than a git source, keeping the sample's greetings in a database through `strata_python.db`, typing the API end to end, and moving the web tooling onto leaflet-node's stack (Biome + oxlint). Correction: the earlier rule that the template ships no database is superseded; greetings now live in SQLite (or Postgres) and `data_dir` is gone.

- `pyproject.toml`, `uv.lock`: `strata-python[db]>=0.2.6,<0.3` from PyPI, dev group `strata-python[dev]` plus hypothesis and diff-cover; lock upgraded; `[tool.strata-db]`; pytest `--import-mode=importlib` so both suites run together.
- `.github/dependabot.yml`: grouped uv, npm and Actions updates. `.github/workflows/upgrade-strata-python.yml`: removed (Dependabot does it).
- `src/app/strata-db.toml`, `src/app/models.py`, `src/app/db.py`, `src/app/migrations/`: **new**; the greetings table, its first revision, and where the records are (`STRATA_DB_URL`/`APP_DATABASE_URL`, else `~/.app/app.db`).
- `src/app/settings.py`: `greeting` and `style` (`choices`); `data_dir` removed.
- `src/app/greet.py`: `ApiModel` contracts (`Greeting`, `Sent`, `Cleared`), database reads and writes, a cursor-paged `Page[Sent]`; times read back from Postgres answered in UTC.
- `src/app/system.py`: the app's own numbers on the shared `/api/system`.
- `src/app/server/app.py`: `base_app(commit=)`, `add_error_handlers`, `add_database`, `add_system`; typed routes. `src/app/server/landing.html`: no data folder.
- `src/app/cli.py`: `hello --save` and `messages` through `db.session()`; `openapi [--check]`.
- `web/openapi.json`, `web/src/api.generated.ts`: **new**, generated (`uv run app openapi`, `npm run api-types`).
- `web/package.json`, `web/package-lock.json`: strata-react 1.3.3 and every dependency at its latest (React Router 8, MSW 3, Vitest 5, Storybook 10.6, Playwright 1.65.1); the TypeScript 6/7 split; `lint`, `format`, `api-types`, `api-types:check`. `web/biome.json`, `web/.oxlintrc.json`: **new**.
- `web/src/api.ts`, `web/src/main.tsx`, `web/src/screens/*`, `web/src/mocks/*`: `createTypedApi`, `appBase()`, `ButtonLink`, `useAsyncAction` field errors, `ChoiceGroup`, the system page from `/api/system`; mocks answer the new shapes (new `systemUnread` state).
- `web/stories/`, `web/tests/`, `web/strata-visual.config.ts`: React Aria roles, `expectOneFilledButton`, new disk-unread story; the selected state presses Space on the row checkboxes.
- `web/tests/visual/baselines/`: all 78 rewritten (React Aria controls, lucide 1.78, Chromium 159, the new system and settings screens).
- `tests/`: the plugin's `db_session`/`db_env`/`live_app` and `strata_python.testing` (`run_cli`, `run_module`, `assert_openapi_current`, the standard database tests) replace the app's own helpers; `tests/utils/fakes.py` removed.
- `.github/workflows/unit.yml`: `strata-db check`, `strata-public-check` on the tree and wheel, unit tests on Postgres, web lint and generated-types check. `update-visual-baselines.yml`: checkout v7.
- `README.md`, `AGENTS.md`, `docs/*`, `deploy/app.service`, `tests/**/README.md`, `web/tests/README.md`: describe the database, the typed API and the new commands; `APP_DATA` and `withBase()` references removed.

## 2026-11-09

**Regenerate visual baselines on the CI runner (branch `claude/project-thread-iw7199`)**
Jonathan wants every dependency kept current, including Dependabot's playwright and lucide-react bumps. Those change the Chromium or the icons behind every screenshot, and a laptop cannot reproduce the CI Chromium, so the baselines are now written by a manual workflow.

- `.github/workflows/update-visual-baselines.yml`: **new**; manual run on a chosen branch: `test:visual:update`, then `test:visual` to prove stability, then commits `web/tests/visual/baselines` to that branch.
- `AGENTS.md`: CI section mentions it.

**Move onto the strata-python library (branch `claude/project-thread-iw7199`)**
Jonathan asked for the shared server code to live in a `strata-python` project (like strata-react) so the template stops duplicating it, and for apps to track its latest. This replaces the template's own copies; behaviour is unchanged except where noted.

- `pyproject.toml`, `uv.lock`: depend on `strata-python` as a git source tracking `main` (the lock pins the commit); pytest options `strata_env_prefix`/`strata_tuning_vars` configure the library's plugin.
- `src/app/oslib.py`, `scripts/check.py`, `tests/utils/http_server.py`, `tests/unit/test_oslib.py`, `tests/unit/test_http_server.py`: **removed**, now `strata_python.oslib`, `strata-check` and the plugin's `http_server` fixture (the library tests them, with real processes and sockets).
- `src/app/settings.py`: declares the two settings with `strata_python.settings.Settings`; same files and `APP_*` variables. Corrections: a bad `data_dir` or blank greeting now raises ValueError from `save` (the API answers 400, as it did for a relative path), `~` in `data_dir` is expanded when saved, and a bad stored or environment value falls back to the default instead of crashing.
- `src/app/server/app.py`, `src/app/cli.py`: health, settings and page routes, `serve`, `doctor` and `set` come from the library; the app keeps its own routes and `hello`/`messages`.
- `tests/conftest.py`: hermetic environment, no-network guard and `http_server` fixture removed (plugin). The `fake_*` fixtures stay as last resorts.
- `scripts/check`, `.github/workflows/unit.yml`: run `strata-check`. `.github/workflows/upgrade-strata-python.yml` **new**: weekly lock upgrade that runs the gate and opens a PR.
- `AGENTS.md`, `README.md`: describe the library, the tracking-main rule and the upgrade workflow.

**Testing policy: real code over mocks (branch `claude/project-thread-iw7199`)**
Asked to steer tests away from mocks towards real HTTP, embedded databases and installed tools, and to make skipping deliberate.

- `AGENTS.md`: **new** Testing policy section (real by default; mocks only for true externals in quick many-case unit tests; install ffmpeg and the like instead of mocking; no silent skips, a skip is a marker with a reason and a switch; machine-heavy tests are marked and run where the machine is).
- `tests/utils/http_server.py`, `tests/unit/test_http_server.py`: **new**. A real loopback HTTP server scripted per test (`http_server` fixture in `tests/conftest.py`); a request no route answers fails the test at teardown.
- `tests/utils/fakes.py`: docstring marks the doubles as a last resort. `tests/README.md`: layout notes point to the policy.
- `pyproject.toml`: ruff `TID` rules selected, `pytest.importorskip` banned with the reason.

**AGENTS.md reorganised as the basis for apps made from the template (branch `claude/project-thread-iw7199`)**
Asked to make the agent instructions suitable as the starting point for future apps, and to point database work at the shared database project.

- `AGENTS.md`: regrouped into rules for every change (run `scripts/check`, changelog and docs in the same commit, comment the why, no secrets or machine-specific details, strict types, tests, report what was run), layout, Python tooling, tests, web, CI and a closing checklist. Says which parts to keep unchanged in a derived app. Content of the earlier bullets is kept.
- `AGENTS.md`: **new** Database section. Apps use [jburnhams/database](https://github.com/jburnhams/database) (one shared database, one schema per app, models and migrations in the app repo, `dbtool check` in CI, never one database per app) and link its adoption guide rather than repeating it.

**Generic deployment notes and a systemd unit example (branch `claude/project-thread-iw7199`)**
A Docker image was dropped from the plan because apps are not deployed that way. These files are deliberately free of machine-specific details.

- `deploy/app.service`: **new**. Example systemd user unit running `uv run --locked --no-dev app serve`.
- `docs/deploying.md`: **new**. Build, install, run, reverse-proxy and how to keep a service file in step with the repo.
- `AGENTS.md`: points to them; the stale `setup_env` mention is gone (corrects the earlier line left behind by the uv change).

**Move the Python side to uv, typed strict, one gate (branch `claude/project-thread-iw7199`)**
Asked for an evaluation of this template against current best practice; the tooling gaps it found are closed here. Behaviour of the app is unchanged.

- `pyproject.toml`: now a real project (`[project]`, hatchling build, `app` console script, `[dependency-groups] dev`), with `--strict-markers --strict-config` for pytest, ruff rules `E,F,I,B,UP,SIM,RUF,C4,PT,S` at line length 120, and pyright strict.
- `uv.lock`, `.python-version`: **new**. Builds are reproducible; CI installs with `uv sync --locked`.
- `requirements.txt`, `requirements-test.txt`, `scripts/setup_env.sh`, `scripts/setup_env.ps1`: **removed**; `uv sync` replaces them. `app` and `app.cmd` stay as thin wrappers over `uv run app`.
- `scripts/check`, `scripts/check.py`: **new**. The one gate (lockfile, ruff lint and format, pyright, ty, unit tests with coverage) for git hooks, agents and CI.
- `src/app/`: fully annotated; `__version__` now reads the package metadata. `oslib.py` relaxes pyright for that one file because its Windows branches use APIs the Linux stubs lack. Formatting is `ruff format` (separate commit, no behaviour change).
- `tests/`: new `test_version.py` and a partial-settings test (coverage is 100% again); a few asserts split for ruff's PT018.
- `.github/workflows/unit.yml`, `integration.yml`: uv with cache; lint, format and types run once on Linux 3.13; weekly `uv audit`. `.github/dependabot.yml`: **new** (uv, npm, actions).
- README, AGENTS.md, test READMEs, docs: commands updated to uv and `scripts/check`.
- Not done yet: Dockerfile and systemd unit, copier conversion, release workflow (next phases).
