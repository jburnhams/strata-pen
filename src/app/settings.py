"""User settings: one JSON file, `~/.pen/settings.json` (the folder moves with the PEN_HOME environment variable).

PEN_RECORD overrides the file (handy for tests and one-off runs).

  record     whether worksheet answers are kept, strokes and timing included: 'on' (default) or 'off'. Kept answers are
             what the tolerances are tested against; they are a child's drawings, so they stay on this computer.

The file handling, precedence, validation and the `GET`/`PUT /api/settings` routes are
[strata_python.settings](https://github.com/jburnhams/strata-python); this module only declares the app's settings."""

from typing import Literal

from strata_python.settings import Setting, Settings

Record = Literal["on", "off"]

SETTINGS = Settings("pen", [Setting("record", default="on", choices=["on", "off"])])


def recording() -> bool:
    """Whether worksheet answers are kept."""
    return SETTINGS.get("record") == "on"
