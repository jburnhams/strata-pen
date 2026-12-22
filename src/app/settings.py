"""User settings: one JSON file, `~/.pen/settings.json` (the folder moves with the PEN_HOME environment variable).

PEN_RECORD and PEN_SECOND_OPINION override the file (handy for tests and one-off runs).

  record     whether worksheet answers are kept, strokes and timing included: 'on' (default) or 'off'. Kept answers are
             what the tolerances are tested against; they are a child's drawings, so they stay on this computer.

  second_opinion  whether the guessing game also asks this server's larger recogniser: 'on' (default) or 'off'. The
             first time it is wanted it fetches 22 MB from Hugging Face; drawings are not kept or passed on.

The file handling, precedence, validation and the `GET`/`PUT /api/settings` routes are
[strata_python.settings](https://github.com/jburnhams/strata-python); this module only declares the app's settings."""

from strata_python.settings import Setting, Settings

SETTINGS = Settings(
    "pen",
    [
        Setting("record", default="on", choices=["on", "off"]),
        Setting("second_opinion", default="on", choices=["on", "off"]),
    ],
)


def recording() -> bool:
    """Whether worksheet answers are kept."""
    return SETTINGS.get("record") == "on"
