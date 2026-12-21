import pytest
from fastapi.testclient import TestClient

from app import __version__

PNG = "data:image/png;base64,iVBORw0KGgo="
DRAWING = {
    "width": 100,
    "height": 80,
    "strokes": [{"id": "s1", "brush": {"colour": "#d92d20", "width": 4}, "points": [[1, 2], [50, 60]]}],
}


def test_keep_open_change_and_remove_a_picture(client: TestClient):
    assert client.get("/api/pictures").json() == []
    first = client.post("/api/pictures", json={"drawing": DRAWING, "thumbnail": PNG}).json()
    assert first["id"] == 1
    assert client.get("/api/pictures/1").json()["drawing"]["strokes"][0]["points"] == [[1, 2], [50, 60]]
    client.post("/api/pictures", json={"drawing": DRAWING, "thumbnail": PNG})
    changed = client.put("/api/pictures/1", json={"drawing": {**DRAWING, "strokes": []}, "thumbnail": PNG})
    assert changed.status_code == 200
    assert [p["id"] for p in client.get("/api/pictures").json()] == [1, 2]  # the one worked on last first
    s = client.get("/api/system").json()
    assert (s["version"], s["pictures"]) == (__version__, 2)
    assert client.delete("/api/pictures/1").json()["id"] == 1
    gone = client.get("/api/pictures/1")
    assert (gone.status_code, gone.json()["detail"]) == (404, "There is no picture 1.")
    assert client.put("/api/pictures/9", json={"drawing": DRAWING, "thumbnail": PNG}).status_code == 404


@pytest.mark.parametrize(
    "body",
    [
        {"drawing": DRAWING, "thumbnail": "https://example.com/x.png"},
        {"drawing": {**DRAWING, "width": 0}, "thumbnail": PNG},
    ],
)
def test_what_is_not_a_picture_is_refused(client: TestClient, body: dict[str, object]):
    assert client.post("/api/pictures", json=body).status_code == 422
