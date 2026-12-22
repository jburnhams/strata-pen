import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from strata_python import pen_canvas

from app import db, exercises, worksheets
from app.models import Answer


def answer(ident: str, **extra: Any) -> dict[str, Any]:
    return {"response": pen_canvas.solve(exercises.EXERCISES[ident].params), **extra}


RECORDING: dict[str, Any] = {
    "format": "strata.ink",
    "version": 1,
    "sheet": {"width": 1000, "height": 700},
    "device": {"dpr": 1, "unitsPerPx": 1},
    "startedAt": 1,
    "events": [
        {
            "seq": 1,
            "t": 10,
            "type": "stroke",
            "pointer": "pen",
            "tool": "draw",
            "ink": "#1b1b1f",
            "width": 8,
            "end": "up",
            "samples": [[120, 350, 0, 0.4, 3, -2], [880, 350, 9, 0.5, 3, -2]],
        }
    ],
}


@pytest.mark.parametrize("ident", sorted(exercises.EXERCISES))
def test_every_exercise_can_be_done_and_is_scored(client: TestClient, ident: str):
    marked = client.post(f"/api/worksheets/{ident}/answers", json=answer(ident)).json()
    (result,) = marked["results"]
    assert result["correct"], result
    assert len(result["measures"]) == 2
    assert all(0.7 <= m["share"] <= 1 for m in result["measures"])


def test_the_raw_recording_is_kept_with_the_answer(client: TestClient):
    marked = client.post("/api/worksheets/line/answers", json=answer("line", recording=RECORDING)).json()
    with db.session() as s:
        row = s.get_one(Answer, marked["answer_id"])
        assert row.recording is not None
        assert json.loads(row.recording) == RECORDING


def test_a_recording_that_cannot_be_read_is_refused(client: TestClient):
    bad = {**RECORDING, "version": 2}
    assert client.post("/api/worksheets/line/answers", json=answer("line", recording=bad)).status_code == 422


def test_the_browser_gets_no_answers(client: TestClient):
    sheets = client.get("/api/exercises").json()
    assert [s["id"] for s in sheets] == list(exercises.EXERCISES)
    assert all(set(t) == {"id", "type"} for s in sheets for t in s["stimulus"]["tasks"])


def test_the_web_mock_serves_the_sheets_the_server_does():
    """Regenerate web/src/mocks/exercises.json from `worksheets.everything(EXERCISES)` when a sheet changes."""
    kept = json.loads((Path(__file__).parents[2] / "web/src/mocks/exercises.json").read_text())
    server = {s.id: s.model_dump(mode="json") for s in worksheets.everything(exercises.EXERCISES)}
    # Two are enough for the screen: one to trace and one to colour.
    assert [s["id"] for s in kept] == ["line", "house"]
    assert kept == [server[s["id"]] for s in kept]
