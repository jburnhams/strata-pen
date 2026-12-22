"""The real server: the app under uvicorn on a loopback port (the plugin's `live_app`), answering real HTTP requests,
over the settings file and the SQLite fallback database in the test's home folder, which the CLI shares."""

import json
import urllib.error
import urllib.request
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager
from typing import Any

import pytest
from fastapi import FastAPI
from strata_python.testing import CliResult

Cli = Callable[..., CliResult]  # the `cli` fixture (tests/integration/conftest.py)


@pytest.fixture
def server(live_app: Callable[[FastAPI], AbstractContextManager[str]]) -> Iterator[str]:
    from app.server.app import create_app

    with live_app(create_app()) as base:
        yield base


def call(base: str, method: str, path: str, body: object = None) -> tuple[int, Any]:
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(base + path, data=data, method=method, headers={"Content-Type": "application/json"})  # noqa: S310 - loopback
    try:
        with urllib.request.urlopen(req, timeout=10) as r:  # noqa: S310 - loopback
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


PICTURE = {"drawing": {"width": 100, "height": 80, "strokes": []}, "thumbnail": "data:image/png;base64,AAAA"}


def test_pictures_kept_over_http_are_seen_by_the_cli(server: str, cli: Cli):
    status, health = call(server, "GET", "/api/health")
    assert (status, health["ok"], health["version"]) == (200, True, "0.1.0")
    assert call(server, "POST", "/api/pictures", PICTURE)[0] == 200
    assert call(server, "POST", "/api/pictures", PICTURE)[0] == 200
    assert call(server, "DELETE", "/api/pictures/1")[0] == 200
    assert [p["id"] for p in json.loads(cli("pictures", "--json").stdout)] == [2]
    assert call(server, "GET", "/api/system")[1]["pictures"] == 1


def test_a_worksheet_is_marked_over_http_and_kept_for_the_cli(server: str, cli: Cli):
    status, sheets = call(server, "GET", "/api/worksheets")
    assert (status, sheets[0]["id"]) == (200, "picnic")
    sheet = {"response": {"kind": "canvas", "version": 1, "events": []}}
    assert call(server, "POST", "/api/worksheets/picnic/answers", sheet)[1]["answer_id"] == 1
    assert "#1    picnic" in cli("answers").stdout


def test_errors_answer_with_the_sentence(server: str):
    status, body = call(server, "GET", "/api/pictures/99")
    assert (status, body["detail"]) == (404, "There is no picture 99.")
    assert call(server, "PUT", "/api/settings", {"record": "loud"})[0] == 400


def test_a_reload_on_any_screen_gets_the_app(server: str):
    with urllib.request.urlopen(server + "/settings?tab=appearance", timeout=10) as r:  # noqa: S310 - loopback
        assert r.status == 200
        assert '<base href="./">' in r.read().decode()
