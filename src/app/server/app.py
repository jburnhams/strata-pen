"""The application server: `./app serve` starts the FastAPI backend and serves the built React app.

    ./app serve [--host 127.0.0.1] [--port 8360]

From strata-python: GET /api/health, GET and PUT /api/settings, GET /api/system, /api/docs, /api/openapi.json, the
error answers ({detail, payload}) and the web app's pages. This app's own routes:

    GET /api/pictures                       the gallery, newest work first (id, thumbnail)
    GET /api/pictures/{id}                  one picture's strokes
    POST /api/pictures {drawing, thumbnail} keep a new one; PUT /api/pictures/{id} keeps changes
    DELETE /api/pictures/{id}               remove one
    GET /api/worksheets                     the printed scenes and their questions, without answers
    GET /api/exercises                      the tracing and colouring-in sheets, answered like a worksheet
    PUT /api/sessions/{key} {kind, …}       keep a sitting as it now is (unless recording is off)
    POST /api/guess {strokes}               the guessing game's second opinion (kept nowhere)
    POST /api/worksheets/{id}/answers {drawing, events}   mark what was drawn (and keep it, unless recording is off)

Every other path serves the web app (`src/app/server/static/index.html` when built with `cd web && npm run build`,
else the plain stand-in `landing.html`), so a reload or a shared link to /settings?tab=appearance opens that screen.
The routes are typed (response models from `pictures` and `worksheets`), so `./app openapi` writes `web/openapi.json` and the web app's
types are generated from it."""

import os
from collections.abc import Sequence
from typing import Annotated

from fastapi import FastAPI, Path
from sqlalchemy.orm import Session
from strata_python import web
from strata_python.db.web import DbSession, add_database

from app import __version__, db, exercises, pictures, second_opinion, settings, sittings, system, worksheets

HERE = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(HERE, "static")
LANDING = os.path.join(HERE, "landing.html")
COMMIT = web.source_commit(__file__)  # None when installed from a wheel


def create_app() -> FastAPI:
    app = web.base_app("strata-pen", __version__, settings.SETTINGS, commit=COMMIT)
    # A ValueError is a 400 and a missing picture or worksheet a KeyError (404): no try/except in the routes.
    web.add_error_handlers(app)
    # Opened and migrated on the first request that needs it, so a server nobody records on makes no database.
    records = add_database(app, db.PROJECT, default=db.default_url)

    # Annotated with its model, so the schema's StrataPenSystemInfo lists these fields and the web types have them.
    def numbers() -> system.AppNumbers:
        with Session(records.engine()) as s:
            n = pictures.count(s)
        return system.AppNumbers(pictures=n, home_bytes=system.folder_bytes(settings.SETTINGS.home()))

    web.add_system(app, __version__, commit=COMMIT, folders={"home": settings.SETTINGS.home}, extra=numbers)

    @app.get("/api/pictures")
    def get_pictures(s: DbSession) -> list[pictures.PictureSummary]:
        return pictures.everything(s)

    @app.post("/api/pictures")
    def post_picture(b: pictures.PictureIn, s: DbSession) -> pictures.PictureSummary:
        return pictures.keep(s, b)

    @app.get("/api/pictures/{picture_id}")
    def get_picture(picture_id: int, s: DbSession) -> pictures.PictureOut:
        return pictures.get(s, picture_id)

    @app.put("/api/pictures/{picture_id}")
    def put_picture(picture_id: int, b: pictures.PictureIn, s: DbSession) -> pictures.PictureSummary:
        return pictures.keep(s, b, picture_id)

    @app.delete("/api/pictures/{picture_id}")
    def delete_picture(picture_id: int, s: DbSession) -> pictures.PictureSummary:
        return pictures.remove(s, picture_id)

    @app.get("/api/worksheets")
    def get_worksheets() -> list[worksheets.WorksheetOut]:
        return worksheets.everything()

    @app.post("/api/worksheets/{worksheet_id}/answers")
    def post_answer(worksheet_id: str, b: worksheets.AnswerIn, s: DbSession) -> worksheets.Marked:
        return worksheets.mark(s, worksheet_id, b)

    @app.get("/api/exercises")
    def get_exercises() -> list[worksheets.WorksheetOut]:
        return worksheets.everything(exercises.EXERCISES)

    @app.put("/api/sessions/{key}")
    def put_session(
        key: Annotated[str, Path(max_length=64)], b: sittings.SittingIn, s: DbSession
    ) -> sittings.SittingKept:
        return sittings.keep(s, key, b)

    @app.post("/api/guess")
    def post_guess(b: second_opinion.GuessIn) -> second_opinion.GuessOut:
        return second_opinion.guess(b)

    web.add_web(app, STATIC, LANDING)  # last: its catch-all serves the web app at every other path
    return app


def main(argv: Sequence[str] | None = None) -> None:
    web.serve(create_app(), argv, default_port=8360, banner=f"settings and records: {settings.SETTINGS.home()}")
