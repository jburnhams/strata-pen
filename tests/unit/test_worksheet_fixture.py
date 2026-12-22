import json
from pathlib import Path

from app import worksheets


def test_the_web_mock_serves_the_sheet_the_server_does():
    """Regenerate web/src/mocks/worksheet.json from `worksheets.everything()` when the sheet changes."""
    kept = json.loads((Path(__file__).parents[2] / "web/src/mocks/worksheet.json").read_text())
    assert kept == worksheets.everything()[0].model_dump(mode="json")
