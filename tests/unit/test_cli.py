import importlib
import json
from pathlib import Path

import pytest
from strata_python.ink import Drawing

from app import cli, db, pictures, worksheets
from app.server import app as server_app


def test_doctor_success_and_missing_module(capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch):
    assert cli.main(["doctor"]) == 0
    assert "sqlalchemy" in capsys.readouterr().out

    real_import = importlib.import_module

    def fake_import(name: str):
        if name == "uvicorn":
            raise ImportError("no uvicorn")
        return real_import(name)

    monkeypatch.setattr(importlib, "import_module", fake_import)
    assert cli.main(["doctor"]) == 1
    assert "MISSING  uvicorn" in capsys.readouterr().out


def test_pictures_and_answers_commands(capsys: pytest.CaptureFixture[str], db_env: str):
    assert cli.main(["pictures"]) == 0
    assert "no pictures kept yet" in capsys.readouterr().out
    assert cli.main(["answers"]) == 0
    assert "no worksheet answers kept yet" in capsys.readouterr().out

    drawing = Drawing(width=1000, height=700)
    with db.session() as s:
        pictures.keep(s, pictures.PictureIn(drawing=drawing, thumbnail="data:image/png;base64,AAAA"))
        worksheets.mark(s, "picnic", worksheets.AnswerIn(response={"kind": "canvas", "version": 1, "events": []}))
    assert cli.main(["pictures"]) == 0
    assert "#1" in capsys.readouterr().out
    assert cli.main(["pictures", "--json"]) == 0
    assert [p["id"] for p in json.loads(capsys.readouterr().out)] == [1]
    assert cli.main(["answers"]) == 0
    assert "picnic     sticks empty" in capsys.readouterr().out
    assert cli.main(["answers", "--json"]) == 0
    assert json.loads(capsys.readouterr().out)[0]["response"]["kind"] == "canvas"


def test_set_serve_and_openapi_commands(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch, tmp_path: Path
):
    assert cli.main(["set", "record"]) == 0
    assert "record = on  (one of: on, off)" in capsys.readouterr().out
    assert cli.main(["set", "record", "off"]) == 0
    assert "record = off" in capsys.readouterr().out
    with pytest.raises(SystemExit, match="unknown setting"):
        cli.main(["set", "bad_key", "val"])

    called: list[list[str]] = []
    monkeypatch.setattr(server_app, "main", lambda argv: called.append(argv))
    assert cli.main(["serve", "--host", "0.0.0.0", "--port", "9000"]) == 0
    assert called == [["--host", "0.0.0.0", "--port", "9000"]]

    out = tmp_path / "openapi.json"
    assert cli.main(["openapi", "-o", str(out)]) == 0
    assert '"/api/pictures"' in out.read_text(encoding="utf8")
