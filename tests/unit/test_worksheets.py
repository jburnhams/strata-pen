import json

from fastapi.testclient import TestClient

from app import db, worksheets


def stroke(*points: list[float], colour: str = "#1b1b1f", width: float = 6) -> dict[str, object]:
    return {"id": f"s{points[0]}{points[-1]}", "brush": {"colour": colour, "width": width}, "points": list(points)}


def answer(*strokes: dict[str, object]) -> dict[str, object]:
    return {"drawing": {"width": 1000, "height": 700, "strokes": list(strokes)}, "events": [{"op": "add"}]}


STICKS = [stroke([80 + 50 * i, 100], [80 + 50 * i, 220]) for i in range(4)]
JOINS = [stroke([660, y], [855, to]) for y, to in ((390, 500), (500, 610), (610, 390))]


def test_the_browser_gets_the_scene_and_the_questions_but_no_answers(client: TestClient):
    (sheet,) = client.get("/api/worksheets").json()
    assert sheet["id"] == "picnic"
    assert [q["id"] for q in sheet["questions"]] == ["sticks", "apples", "balloon", "groups"]
    assert "expected" not in json.dumps(sheet)
    assert "correct" not in json.dumps(sheet)


def test_marking_keeps_the_answer_to_be_marked_again(client: TestClient):
    marked = client.post("/api/worksheets/picnic/answers", json=answer(*STICKS, *JOINS)).json()
    assert {r["part"]: r["correct"] for r in marked["results"]} == {
        "sticks": True,
        "apples": False,
        "balloon": False,
        "groups": True,
    }
    assert marked["answer_id"] == 1
    with db.session() as s:
        (kept,) = worksheets.answers(s)
    assert kept.events == [{"op": "add"}]
    assert kept.then == kept.now


def test_recording_off_marks_without_keeping(client: TestClient):
    assert client.put("/api/settings", json={"record": "off"}).json() == {"record": "off"}
    assert client.post("/api/worksheets/picnic/answers", json=answer()).json()["answer_id"] is None
    with db.session() as s:
        assert worksheets.answers(s) == []


def test_an_unknown_sheet_or_a_drawing_of_another_size_is_refused(client: TestClient):
    assert client.post("/api/worksheets/nope/answers", json=answer()).status_code == 404
    body = {"drawing": {"width": 10, "height": 10, "strokes": []}}
    refused = client.post("/api/worksheets/picnic/answers", json=body)
    assert (refused.status_code, refused.json()["detail"]) == (400, "the drawing is not the size of the sheet")
