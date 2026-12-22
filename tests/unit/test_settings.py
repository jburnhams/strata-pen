import os

import pytest

from app import settings


def test_recording_is_on_unless_the_environment_or_the_file_says_off(monkeypatch: pytest.MonkeyPatch):
    assert settings.recording()
    monkeypatch.setenv("PEN_RECORD", "off")
    assert not settings.recording()
    monkeypatch.delenv("PEN_RECORD")
    assert settings.SETTINGS.save({"record": "off"}) == {"record": "off"}
    assert not settings.recording()
    assert os.path.isfile(os.path.join(settings.SETTINGS.home(), "settings.json"))
    with pytest.raises(ValueError, match="record"):
        settings.SETTINGS.save({"record": "maybe"})
