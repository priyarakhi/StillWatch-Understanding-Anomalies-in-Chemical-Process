"""Data for the detection view: results of the two forecasting models (Ridge and LSTM) on the six operating points.

The models are trained and evaluated by the scripts in forecasting/ (see forecasting/README.md); their results are
stored in data/detection_view.json. The dashboard only reads this file, so no model is trained when the page loads.
"""
from __future__ import annotations

import json
from pathlib import Path

DETECTION_FILE = Path(__file__).resolve().parents[1] / "data" / "detection_view.json"


def load_detection() -> dict | None:
    """The stored detection results, or None if the file is missing (the view is then hidden)."""
    if not DETECTION_FILE.is_file():
        return None
    return json.loads(DETECTION_FILE.read_text(encoding="utf-8"))
