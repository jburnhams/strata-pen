import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import sittings
from app.models import Sitting

LINE = {"id": "s1", "brush": {}, "points": [[0, 0], [10, 10]]}
DRAWING = {"width": 100, "height": 100, "strokes": [LINE]}


def test_a_sitting_is_started_then_brought_up_to_date(db_session: Session) -> None:
    first = sittings.SittingIn.model_validate({"kind": "guess", "drawing": DRAWING})
    later = sittings.SittingIn.model_validate({"kind": "guess", "drawing": DRAWING, "outcome": ["line"]})
    assert sittings.keep(db_session, "a", first).kept
    assert sittings.keep(db_session, "a", later).kept
    (row,) = db_session.scalars(select(Sitting)).all()
    assert (row.kind, json.loads(row.outcome)) == ("guess", ["line"])
    assert json.loads(row.data)["strokes"][0]["points"] == [[0, 0], [10, 10]]


def test_nothing_is_kept_while_recording_is_off(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PEN_RECORD", "off")
    sheet = sittings.SittingIn(kind="sheet", context="picnic", response={"events": []})
    assert not sittings.keep(db_session, "a", sheet).kept
    assert not db_session.scalars(select(Sitting)).all()


@pytest.mark.parametrize("body", [{"kind": "draw"}, {"kind": "draw", "drawing": DRAWING, "response": {}}])
def test_a_sitting_has_one_content(body: dict[str, object]) -> None:
    with pytest.raises(ValueError, match="drawing or a response"):
        sittings.SittingIn.model_validate(body)


def test_the_route_keeps_it(client: TestClient) -> None:
    answer = client.put("/api/sessions/draw-s1", json={"kind": "draw", "drawing": DRAWING})
    assert answer.json() == {"kept": True}


def test_a_huge_sitting_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sittings, "MAX_BYTES", 10)
    with pytest.raises(ValueError, match="too large"):
        sittings.SittingIn(kind="draw", response={})


def test_two_first_sends_at_once_make_one_row(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    sitting = sittings.SittingIn(kind="sheet", response={})
    sittings.keep(db_session, "a", sitting)
    # As the second send saw it: not there when looked for, there when written.
    monkeypatch.setattr(db_session, "scalar", lambda *_: None)
    assert sittings.keep(db_session, "a", sitting).kept
    assert len(db_session.scalars(select(Sitting)).all()) == 1
