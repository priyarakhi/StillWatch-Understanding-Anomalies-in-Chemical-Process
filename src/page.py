"""Assemble the StillWatch page: one self-contained HTML document (CSS, data and script inline)."""
from __future__ import annotations

import json
from pathlib import Path

ASSETS = Path(__file__).resolve().parent / "assets"


def html(payload: dict) -> str:
    css = (ASSETS / "stillwatch.css").read_text(encoding="utf-8")
    js = (ASSETS / "stillwatch.js").read_text(encoding="utf-8")
    data = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace("</", "<\\/")
    return (f'<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>{css}</style></head>'
            f'<body><div id="app"></div><script>window.SW={data};</script><script>{js}</script></body></html>')
