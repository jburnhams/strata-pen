import json
from collections.abc import Callable
from pathlib import Path

from strata_python.testing import CliResult

from app import settings

Cli = Callable[..., CliResult]  # the `cli` fixture (tests/integration/conftest.py)


def test_doctor_reports_the_environment(cli: Cli):
    r = cli("doctor", check=False)
    assert "app 0.1.0" in r.stdout
    assert "sqlalchemy" in r.stdout
    assert r.code == 0


def test_the_gallery_lives_in_the_fallback_database_in_the_app_home(cli: Cli):
    assert json.loads(cli("pictures", "--json").stdout) == []
    # no database configured: SQLite in the app's home, migrated on first use
    assert (Path(settings.SETTINGS.home()) / "pen.db").is_file()


def test_settings_are_viewed_and_updated_from_the_command_line(cli: Cli):
    assert "record = off" in cli("set", "record", "OFF").stdout
    assert cli("set", "record", "loud", check=False).stderr == "record: must be one of on, off\n"
    assert "record = on" in cli("set", "record", "default").stdout
    assert cli("set", "nope", "x", check=False).code != 0


def test_the_committed_schema_check_passes(cli: Cli):
    # What CI runs on the Python side, so a stale web/openapi.json fails without Node.
    assert cli("openapi", "--check").code == 0


def test_the_command_line_runs_as_a_real_process(cli_subprocess: Cli):
    assert "app 0.1.0" in cli_subprocess("doctor").stdout
    assert "no worksheet answers" in cli_subprocess("answers").stdout
