"""Reproduce the false-alarm check shown in the dashboard (B, method line).

The automatic response test of src/q1.py (analyse_one) is run
  * on the 15 analysed anomalies (automatic result, before the checks by eye), and
  * on the 7 normal runs: an 'onset' every 10 minutes, with each of the 15 real anomaly lengths,
    skipping windows that come within 10 minutes of a straight-line (filled) stretch or the 30 minutes after it.
Expected output: anomalies 84 of 165, normal runs 480 of 8965 (5 %).

Run from the project folder:  python tools/false_alarm_check.py   (takes about one minute)
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from src.analysis import find_straight_line_segments, resolution_step  # noqa: E402
from src.annotations import build_annotation_table, build_event_table  # noqa: E402
from src.data_loader import default_data_dir, discover_recordings, load_recording  # noqa: E402
from src.q1 import SENSORS11, analyse, analyse_one  # noqa: E402

RESPONSE = {"rise", "fall", "swing", "pattern"}

recs = discover_recordings(default_data_dir())
frames = {r.key: load_recording(r.csv_path) for r in recs}
events = build_event_table(build_annotation_table(recs, frames))
rows = [r for r in analyse(recs, frames, events) if "special" not in r]
res = {s: float(np.median([resolution_step(frames[r.key][s]) for r in recs])) for s in SENSORS11}

auto = sum(analyse_one(frames[r["run"]], s, r["pb"] if r["pb"] is not None else r["b"], r["e"], res[s])["kind"] in RESPONSE
           for r in rows for s in SENSORS11)
print(f"anomalies (automatic): {auto} of {len(rows) * len(SENSORS11)}")

lengths = [max(r["e"] - (r["pb"] if r["pb"] is not None else r["b"]), 180) for r in rows]
hits = checks = 0
for r in recs:
    if r.run_type != "normal":
        continue
    df = frames[r.key]
    sec = df["seconds_of_day"].to_numpy()
    bad = [(sec[g["start_row"]], sec[g["end_row"]] + 1800) for g in find_straight_line_segments(df)]
    ok = lambda lo, hi: all(hi < a or lo > b for a, b in bad)
    for on in range(int(sec[0]) + 900, int(sec[-1]) - 600, 600):
        for ln in lengths:
            if on + ln + 600 > sec[-1] or not ok(on - 600, on + ln + 600):
                continue
            for s in SENSORS11:
                a = analyse_one(df, s, on, on + ln, res[s])
                if a["kind"] == "n/a":
                    continue
                checks += 1
                hits += a["kind"] in RESPONSE
print(f"normal runs: {hits} of {checks} ({100 * hits / checks:.1f} %)")
