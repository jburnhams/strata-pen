"""The guessing game's second opinion, with a few-kilobyte stand-in for the 22 MB model: `tests/data/tiny_guesser.onnx`
(ONNX, 1x28x28 in, 345 scores out) says "house", or "sun" for a picture that is mostly ink."""

import hashlib
import json
import math
from pathlib import Path

import numpy as np
import pytest
from strata_python.http_server import ScriptedServer

from app import second_opinion

TINY = Path(__file__).parents[1] / "data" / "tiny_guesser.onnx"
RENDER = Path(__file__).parents[2] / "web/src/recognise/models/render.sample.json"
LINE = {"strokes": [[[0, 0], [100, 80, 0.5]], [[50, 50]]]}


@pytest.fixture(autouse=True)
def fresh(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(second_opinion, "_sessions", {})
    monkeypatch.setattr(second_opinion, "_fetching", None)
    monkeypatch.setattr(second_opinion, "_failed_at", -second_opinion.RETRY_S)


def serve(monkeypatch: pytest.MonkeyPatch, http_server: ScriptedServer, body: bytes, status: int = 200) -> None:
    http_server.route("GET", "/model.onnx", body, status=status)
    monkeypatch.setattr(second_opinion, "URL", f"{http_server.url}/model.onnx")
    monkeypatch.setattr(second_opinion, "SHA256", hashlib.sha256(TINY.read_bytes()).hexdigest())


def fetched() -> None:
    assert second_opinion._fetching is not None
    second_opinion._fetching.join(30)


def test_the_picture_is_white_on_black_and_fills_the_square():
    image = second_opinion.picture([[[0, 0], [10, 10]]])
    assert image.shape == (28, 28)
    assert image.min() == -1
    assert image[14, 14] > 0.5
    np.testing.assert_allclose(image, second_opinion.picture([[[500, 500], [900, 900]]]))


def test_nothing_until_the_model_is_fetched_then_its_scores(monkeypatch, http_server: ScriptedServer, client):
    serve(monkeypatch, http_server, TINY.read_bytes())
    assert client.post("/api/guess", json=LINE).json()["scores"] is None
    fetched()
    scores = client.post("/api/guess", json=LINE).json()["scores"]
    assert len(scores) == 345
    assert max(scores, key=scores.__getitem__) == "house"
    assert math.isclose(sum(math.exp(v) for v in scores.values()), 1, abs_tol=0.02)


def test_a_wrong_file_is_refused_and_not_asked_for_again_at_once(monkeypatch, http_server: ScriptedServer, client):
    serve(monkeypatch, http_server, b"not the model")
    assert client.post("/api/guess", json=LINE).json()["scores"] is None
    fetched()
    first = second_opinion._fetching
    assert not second_opinion.model_path().exists()
    assert client.post("/api/guess", json=LINE).json()["scores"] is None
    assert second_opinion._fetching is first


def test_a_failed_download_says_so(monkeypatch, http_server: ScriptedServer, tmp_path):
    serve(monkeypatch, http_server, b"gone", status=404)
    with pytest.raises(RuntimeError, match="404"):
        second_opinion.fetch(tmp_path / "m.onnx")


def test_off_asks_for_nothing(monkeypatch: pytest.MonkeyPatch, client):
    monkeypatch.setenv("PEN_SECOND_OPINION", "off")
    assert client.post("/api/guess", json=LINE).json()["scores"] is None
    assert second_opinion._fetching is None


@pytest.mark.parametrize("strokes", [[], [[]], [[[1]]], [[["a", 2]]]])
def test_refuses_what_is_not_a_drawing(client, strokes):
    assert client.post("/api/guess", json={"strokes": strokes}).status_code == 422


def test_refuses_more_points_than_a_drawing_has_across_its_strokes(client):
    stroke = [[0.0, 0.0]] * (second_opinion.MAX_POINTS // 2 + 1)
    assert client.post("/api/guess", json={"strokes": [stroke, stroke]}).status_code == 422


def test_our_own_picture_is_the_browsers():
    sample = json.loads(RENDER.read_text(encoding="utf8"))
    image = second_opinion.fitted_picture(sample["ink"], side=32)
    np.testing.assert_allclose(np.round(image * 255).flatten(), sample["image"], atol=1)


def test_our_own_model_answers_when_its_file_is_there(monkeypatch, client):
    monkeypatch.setattr(second_opinion, "OWN_SHA256", hashlib.sha256(TINY.read_bytes()).hexdigest())
    # the stand-in reads 28 by 28
    monkeypatch.setattr(second_opinion, "fitted_picture", lambda strokes: second_opinion.picture(strokes))
    second_opinion.own_path().parent.mkdir(parents=True, exist_ok=True)
    second_opinion.own_path().write_bytes(TINY.read_bytes())
    scores = client.post("/api/guess", json=LINE).json()["scores"]
    assert len(scores) == 345
    assert client.post("/api/guess", json=LINE).json()["share"] == second_opinion.OWN_SHARE
    assert second_opinion._fetching is None


def test_a_file_that_is_not_our_model_is_left_alone():
    second_opinion.own_path().parent.mkdir(parents=True, exist_ok=True)
    second_opinion.own_path().write_bytes(b"something else")
    assert second_opinion.own_session() is None
