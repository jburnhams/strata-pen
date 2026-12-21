"""Command line. From strata-python: `doctor` (versions and imports), `set` (a setting), `serve` (the web server) and
`openapi` (the schema file the web app's types are generated from). The app's own: `pictures` lists the gallery,
`answers` marks the kept worksheet answers again with today's tolerances, or exports them."""

import argparse
import json
from collections.abc import Sequence
from typing import TYPE_CHECKING

from strata_python import cli as shared

from app import __version__, db, pictures, settings, worksheets

if TYPE_CHECKING:
    from fastapi import FastAPI


def run_server(host: str, port: int) -> None:
    from app.server import app as server_app  # here, so the other commands do not import FastAPI's routes

    server_app.main(["--host", host, "--port", str(port)])


def create_app() -> "FastAPI":
    from app.server.app import create_app as create  # only when `openapi` runs

    return create()


def cmd_pictures(args: argparse.Namespace) -> int:
    with db.session() as s:
        items = pictures.everything(s)
    if args.json:
        print(json.dumps([m.model_dump(mode="json", exclude={"thumbnail"}) for m in items], indent=1))
    elif not items:
        print("  (no pictures kept yet: draw one and press Keep)")
    for m in [] if args.json else items:
        print(f"  #{m.id:<4} {m.updated.isoformat()}")
    return 0


def cmd_answers(args: argparse.Namespace) -> int:
    with db.session() as s:
        kept = worksheets.answers(s)
    if args.json:
        # The whole record, strokes and timings: what tolerances are tested against. It is a child's drawing, so it
        # stays off the repo.
        print(json.dumps([a.model_dump(mode="json", exclude_none=True) for a in kept]))
        return 0
    if not kept:
        print("  (no worksheet answers kept yet)")
    for a in kept:
        then = {r.part: r.correct for r in a.then}
        marks = "  ".join(
            f"{r.part} {'right' if r.correct else r.reason}{'' if then.get(r.part) == r.correct else ' (changed)'}"
            for r in a.now
        )
        print(f"  #{a.id:<4} {a.worksheet:10} {marks}")
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="app")
    sub = p.add_subparsers(dest="cmd", required=True)
    shared.add_doctor(sub, "app", __version__, ("fastapi", "uvicorn", "pydantic", "sqlalchemy", "strata_python"))
    pics = sub.add_parser("pictures", help="list the kept pictures")
    pics.add_argument("--json", action="store_true")
    pics.set_defaults(fn=cmd_pictures)
    ans = sub.add_parser("answers", help="mark the kept worksheet answers again, or export them with their strokes")
    ans.add_argument("--json", action="store_true")
    ans.set_defaults(fn=cmd_answers)
    shared.add_set(sub, settings.SETTINGS)
    shared.add_serve(sub, run_server, default_port=8360)
    shared.add_openapi(sub, create_app)
    a = p.parse_args(argv)
    return a.fn(a)
