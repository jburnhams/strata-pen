import json
from typing import Any

from fastapi.testclient import TestClient
from strata_python import pen_canvas

from app import db, worksheets
from app.models import Answer

PARAMS = worksheets.sheet("picnic").params


def answer(events: list[dict[str, Any]]) -> dict[str, object]:
    return {"response": {"kind": "canvas", "version": 1, "events": events, "submittedAt": 1000}}


def solved() -> list[dict[str, Any]]:
    """The events of a right answer, worked out by the library from the sheet's own rules."""
    return pen_canvas.solve(PARAMS)["events"]


def test_the_browser_gets_the_scene_and_the_questions_but_no_answers(client: TestClient):
    (sheet,) = client.get("/api/worksheets").json()
    assert sheet["id"] == "picnic"
    assert [q["id"] for q in sheet["questions"]] == [t["id"] for t in sheet["stimulus"]["tasks"]]
    assert all(set(task) == {"id", "type"} for task in sheet["stimulus"]["tasks"])
    sent = json.dumps(sheet)
    assert all(word not in sent for word in ('"pairs"', '"rule"', '"correct"', '"targets"'))


def test_every_question_can_be_answered(client: TestClient):
    marked = client.post("/api/worksheets/picnic/answers", json=answer(solved())).json()
    assert [(r["part"], r["correct"]) for r in marked["results"]] == [
        ("sticks", True),
        ("apples", True),
        ("balloon", True),
        ("groups", True),
    ]
    assert (marked["message"], marked["highlight"], marked["answer_id"]) == ("Well done.", [], 1)


def test_marking_keeps_the_answer_to_be_marked_again(client: TestClient):
    marked = client.post("/api/worksheets/picnic/answers", json=answer([])).json()
    assert {r["reason"] for r in marked["results"]} == {"empty"}
    assert marked["message"] == "Have a go first."
    with db.session() as s:
        (kept,) = worksheets.answers(s)
    assert kept.response["events"] == []
    assert kept.then == kept.now


def test_an_answer_from_before_the_event_log_is_kept_but_not_marked_again(client: TestClient):
    assert client.post("/api/worksheets/picnic/answers", json=answer([])).status_code == 200
    with db.session() as s:
        row = s.get_one(Answer, 1)
        row.drawing = '{"strokes": []}'
        s.commit()
        assert worksheets.answers(s) == []


def test_recording_off_marks_without_keeping(client: TestClient):
    assert client.put("/api/settings", json={"record": "off"}).json() == {"record": "off", "second_opinion": "on"}
    assert client.post("/api/worksheets/picnic/answers", json=answer([])).json()["answer_id"] is None
    with db.session() as s:
        assert worksheets.answers(s) == []


def test_an_unknown_sheet_or_an_unreadable_response_is_refused(client: TestClient):
    assert client.post("/api/worksheets/nope/answers", json=answer([])).status_code == 404
    refused = client.post("/api/worksheets/picnic/answers", json={"response": {"kind": "canvas"}})
    assert (refused.status_code, refused.json()["detail"]) == (400, "invalid_value")


def test_an_answer_too_large_to_keep_is_refused(client: TestClient):
    body = {"response": {"kind": "canvas", "version": 1, "events": [], "extra": "x" * worksheets.MAX_RESPONSE_BYTES}}
    refused = client.post("/api/worksheets/picnic/answers", json=body)
    assert refused.status_code in (400, 422)
    with db.session() as s:
        assert worksheets.answers(s) == []


def stroke(seq: int, points: list[tuple[float, float]], t: float, ink: str = "black") -> dict[str, Any]:
    timed = [[x, y, i * 50] for i, (x, y) in enumerate(points)]
    return {"seq": seq, "t": t, "type": "stroke", "pointer": "pen", "ink": ink, "points": timed}


def marked(events: list[dict[str, Any]], task: str) -> pen_canvas.TaskResult:
    response = answer(events)["response"]
    return next(r for r in pen_canvas.interpret(PARAMS, response).tasks if r.id == task)


def test_a_stick_gone_over_later_is_still_one_stick():
    sticks = [stroke(i + 1, [(80 + 60 * i, 110), (80 + 60 * i, 220)], 1000 * i) for i in range(4)]
    again = stroke(5, [(81, 112), (81, 218)], 600_000)
    assert marked([*sticks, again], "sticks").passed


def test_a_ring_drawn_in_two_goes_counts():
    big = [(210, 340), (290, 420), (210, 500)]
    events = [stroke(1, big, 0), stroke(2, [(210, 340), (130, 420), (208, 498)], 60_000)]
    assert marked(events, "balloon").passed


def test_the_colour_on_top_wins():
    apples = [{"seq": i, "t": i, "type": "fill", "object": f"apple{i}", "ink": "red"} for i in (1, 2)]
    under = [stroke(10 + i, [(720, y), (780, y)], 100_000 + i, "red") for i, y in enumerate(range(130, 200, 12))]
    over = [stroke(30 + i, [(720, y), (780, y)], 200_000 + i, "green") for i, y in enumerate(range(130, 200, 12))]
    assert marked([*apples, *under], "apples").reason == "wrong_count"
    assert marked([*apples, *under, *over], "apples").passed
