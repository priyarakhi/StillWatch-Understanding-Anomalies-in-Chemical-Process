"""Data for the StillWatch dashboard: every number, curve and text shown on the page, as one JSON-ready dict.

Everything comes from the dataset files (CSV measurements and YAML annotation files) and from the response analysis
in q1.py. Nothing here is typed in by hand except
  * the grouping of anomalies by kind of disturbance (GROUPS, read from the annotation texts),
  * the result of the false-alarm check (FALSE_ALARM, reproduced by tools/false_alarm_check.py),
  * one cell marked as uncertain (UNCERTAIN, found by the same script).
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .analysis import find_straight_line_segments, resolution_step
from .annotations import build_annotation_table, build_event_table
from .data_loader import discover_recordings, load_recording, seconds_to_time
from .detection import load_detection
from .q1 import SENSORS11, analyse, analyse_one

OPS = ["OP17", "OP22", "OP18", "OP29", "OP10", "OP31"]          # ordered by pressure
EXTRA = ["T701", "T702", "T704", "T706", "T708"]                # listed in the OP29 annotation file, not among the 11
UNITS = {"T703": "°C", "T705": "°C", "T709": "°C", "T711": "°C", "T712": "°C", "T701": "°C", "T702": "°C",
         "T704": "°C", "T706": "°C", "T708": "°C", "PY23": "mbar", "PDI702": "mbar"}   # others: no unit in the dataset
DESC = {   # dataset README (11 sensors) and the 'feature of interest' in the OP29 annotation file (heater sensors)
    "FT703": "Flow in the top product stream", "FT704": "Flow in the reflux stream: liquid returned to the column",
    "FYI702": "Cooling-water flow signal", "PDI701": "Pressure difference along the column",
    "PDI702": "Pressure-difference measurement associated with buffer vessel V002", "PY23": "Pressure in the top vessel G001",
    "T703": "Liquid temperature in the reboiler vessel V001", "T705": "Temperature at the top of column section C003",
    "T709": "Temperature below column section C001", "T711": "Temperature between column sections C001 and C002",
    "T712": "Temperature between column sections C002 and C003",
    "T701": "Heater H701 at reboiler vessel V001 (not one of the 11 project sensors)",
    "T702": "Heater H702 at reboiler vessel V001 (not one of the 11 project sensors)",
    "T704": "Heater H704 at column section C002 (not one of the 11 project sensors)",
    "T706": "Heater H706 at column section C001 (not one of the 11 project sensors)",
    "T708": "Heater H708 at column section C003 (not one of the 11 project sensors)"}
GROUPS = [  # kind of disturbance, from the 'Perturbation' text of each annotation
    ("Reflux sample withdrawn", ["OP17A001", "OP17A003", "OP22A001", "OP22A003", "OP17A002", "OP17A004"]),
    ("N₂ below column", ["OP18A002", "OP18A003", "OP18A001"]),
    ("N₂ into reboiler", ["OP10A001"]),
    ("Cooling water off", ["OP31A001", "OP31A002"]),
    ("Settings changed", ["OP29A001"]),
    ("Air into reflux", ["OP22A002"]),
    ("No documented disturbance", ["OP29A002"]),
]
FALSE_ALARM = dict(normal_resp=480, normal_checks=8965, anom_resp=84, anom_checks=165)
UNCERTAIN = {("OP17OP017TA001A001", "T709"): "A similar rise also appears in the normal run at the same time since "
                                               "the start of the recording, so this response is uncertain."}
DEFAULT = ("OP18OP018TA001A002", "T709")


def _key(short: str) -> str:            # 'OP18A002' -> 'OP18OP018TA001A002'
    return short[:4] + "OP0" + short[2:4] + "TA001" + short[4:]


def _r(x, n=4):
    if x is None or (isinstance(x, float) and not np.isfinite(x)):
        return None
    return float(f"{x:.{n}g}")


def _series(df, s, lo, hi, step):
    """Values of sensor s every `step` s between seconds-of-day lo and hi (None outside the recording)."""
    sec = df["seconds_of_day"].to_numpy()
    y = df[s].to_numpy(dtype=float)
    t = np.arange(lo, hi + 1, step)
    idx = np.searchsorted(sec, t)
    ok = (idx < len(sec)) & (sec[np.minimum(idx, len(sec) - 1)] == t)
    out = [None] * len(t)
    for i in np.nonzero(ok)[0]:
        out[i] = _r(y[idx[i]])
    return out


def _gaps(df):
    sec = df["seconds_of_day"].to_numpy()
    return [(int(sec[g["start_row"]]), int(sec[g["end_row"]])) for g in find_straight_line_segments(df)]


def build(data_dir) -> dict:
    recs = discover_recordings(data_dir)
    frames = {r.key: load_recording(r.csv_path) for r in recs}
    ann = build_annotation_table(recs, frames)
    ev = build_event_table(ann)
    res = {r["key"]: r for r in analyse(recs, frames, ev)}
    step_res = {s: float(np.median([resolution_step(frames[r.key][s]) for r in recs])) for s in SENSORS11}
    anom = {r.op: r for r in recs if r.run_type == "anomalous"}
    norm = {op: [r for r in recs if r.op == op and r.run_type == "normal"] for op in OPS}
    resp = lambda row, s: row["sensors"][s]["kind"] not in ("none", "n/a")

    # ---------------------------------------------------------------- normal range per OP and sensor (1-99 %)
    nrange = {}
    for op in OPS:
        parts = []
        for r in norm[op]:
            d = frames[r.key].copy()
            keep = np.ones(len(d), bool)
            for b, e in _gaps(d):
                keep &= ~((d["seconds_of_day"] >= b) & (d["seconds_of_day"] <= e))
            parts.append(d[keep])
        nd = pd.concat(parts)
        nrange[op] = {s: [_r(np.percentile(nd[s], 1)), _r(np.percentile(nd[s], 99))]
                      for s in SENSORS11 + EXTRA if s in nd}

    # ---------------------------------------------------------------- anomalies (all 23)
    A = {}
    for _, e in ev.iterrows():
        key = e["OP"] + e["ID"]
        row = res[key]
        op = e["OP"]
        df = frames[anom[op].key]
        t0 = int(df["seconds_of_day"].iloc[0])
        cat = e["Category"] if isinstance(e["Category"], str) else "none"
        iv = ann[(ann.OP == op) & (ann.ID == e["ID"]) & ann["Valid interval"]].drop_duplicates(["begin_s", "end_s"])
        ivs = sorted((int(b), int(en)) for b, en in zip(iv.begin_s, iv.end_s))
        pb, pe = row.get("pb"), row.get("pe")
        analysed = "special" not in row
        annotated = row["annotated"]
        if cat in ("recurrent", "permanent"):
            reason = ("Leaking sample valve: short spikes over almost the whole recording, so there is no calm period "
                      "before it to compare with.")
        elif e["ID"].endswith("A003") and op == "OP29":
            reason = "Lasts 10 s at the very end of the recording, so there is no 'after' to check the response or recovery."
        elif not analysed:
            a001 = res["OP29OP029TA001A001"]["pb"]
            reason = (f"Seen only in {', '.join(annotated)}, a heater temperature that is not one of the 11 project "
                      f"sensors. It starts {ivs[0][0] - a001} s after the OP29 A001 disturbance.")
        else:
            reason = None
        n = sum(resp(row, s) for s in SENSORS11) if analysed else None
        nb = sum(1 for s in SENSORS11 if resp(row, s) and row["sensors"][s].get("recovery") == "yes") if analysed else None
        na = sum(1 for s in SENSORS11 if resp(row, s) and s in annotated) if analysed else None
        if pb is not None:
            ref, ref_txt = pb, "disturbance start"
        elif cat == "none":
            ref, ref_txt = res["OP29OP029TA001A001"]["pb"], "OP29 A001 disturbance start"
        else:
            ref, ref_txt = ivs[0][0], "first marked period"
        main = next((s for s in annotated if s in SENSORS11), annotated[0])
        A[key] = dict(
            key=key, op=op, id=e["ID"][-4:], cls=e["Class"], cat=cat, analysed=analysed, reason=reason,
            iv=[[(b - t0) / 60, (en - t0) / 60] for b, en in ivs], n_iv=len(ivs),
            first=e["First begin"], last=e["Last end"],
            pb=seconds_to_time(pb) if pb is not None else None, pe=seconds_to_time(pe) if pe is not None else None,
            pb_min=(pb - t0) / 60 if pb is not None else None, pe_min=(pe - t0) / 60 if pe is not None else None,
            tail=(ivs[-1][1] - pe) / 60 if pe is not None else None,
            ref=ref, ref_txt=ref_txt, ref_iv=[[(b - ref) / 60, (en - ref) / 60] for b, en in ivs],
            ref_dist=[(pb - ref) / 60, (pe - ref) / 60] if pb is not None else None,
            what=e["Perturbation"] if isinstance(e["Perturbation"], str) and e["Perturbation"] else None,
            equipment=e["Equipment"] if isinstance(e["Equipment"], str) else None,
            effect=e["Observed effect(s)"] if isinstance(e["Observed effect(s)"], str) else None,
            annotated=annotated, main=main, n=n, nb=nb, na=na,
            responders=[s for s in SENSORS11 if analysed and resp(row, s)],
        )

    # ---------------------------------------------------------------- response fingerprints (15 analysed)
    rows, cells = [], {}
    grid = np.arange(-300, 901, 10)
    for g, shorts in GROUPS:
        for sh in shorts:
            key = _key(sh)
            row, a = res[key], A[key]
            df = frames[anom[row["op"]].key]
            sec = df["seconds_of_day"].to_numpy()
            t_on = row["pb"] if row.get("pb") is not None else row["b"]
            shade = (row["pe"] if row.get("pe") is not None else row["e"]) - t_on
            rows.append(dict(key=key, group=g, label=f"{row['op']} {row['id'][-4:]}", n=a["n"], nb=a["nb"],
                             nodist=row.get("pb") is None, shade=shade, t_on=int(t_on)))
            for s in SENSORS11:
                c = row["sensors"][s]
                fit = analyse_one(df, s, t_on, row["e"], step_res[s])
                y = df[s].to_numpy(dtype=float)
                smooth = pd.Series(y).rolling(15, center=True, min_periods=1).median().to_numpy()
                yy = np.interp(t_on + grid, sec, smooth, left=np.nan, right=np.nan)
                lc, lk = fit["line"]
                dev = np.clip((yy - (lc + lk * grid)) / fit["tol"], -8, 8)
                cells[key + "|" + s] = dict(
                    kind=c["kind"], rec=c.get("recovery") or None, delay=c.get("delay"),
                    size=_r(c.get("size")), unit=UNITS.get(s, ""), ann=s in row["annotated"],
                    back=seconds_to_time(c["t_back"]) if c.get("t_back") else None,
                    rev=c.get("note") if c.get("reviewed") else None, unc=UNCERTAIN.get((key, s)),
                    line=[_r(lc, 6), _r(lk, 6)], tol=_r(fit["tol"]),
                    d=[None if not np.isfinite(v) else round(float(v), 1) for v in dev])

    # ---------------------------------------------------------------- the 8 not-analysed anomalies: shape only (no response test)
    NA_SHORT = {"recurrent": "no calm before", "permanent": "no calm before"}
    rows_na = []
    order_na = sorted([k for k in A if not A[k]["analysed"]], key=lambda k: (OPS.index(A[k]["op"]), A[k]["id"]))
    for key in order_na:
        a = A[key]
        df = frames[anom[a["op"]].key]
        sec = df["seconds_of_day"].to_numpy()
        whole_run = a["cat"] in ("recurrent", "permanent")
        start = int(sec[0]) if whole_run else int(res[key]["b"])
        edges = (np.linspace(sec[0], sec[-1] + 1, 122) if whole_run else start + np.arange(-300, 911, 10)).astype(float)
        short = NA_SHORT.get(a["cat"]) or ("10 s at the end" if a["n_iv"] == 1 and a["iv"][0][1] - a["iv"][0][0] < 1 else "heater sensor only")
        rows_na.append(dict(key=key, label=f"{a['op']} {a['id']}", whole=whole_run, short=short,
                            shade=None if whole_run else (res[key]["e"] - start)))
        for s in SENSORS11:
            y = df[s].to_numpy(dtype=float)
            idx = np.searchsorted(sec, edges)
            pts = []
            ref = None
            for i in range(len(edges) - 1):
                seg = y[idx[i]:idx[i + 1]]
                pts.append(None if len(seg) == 0 else seg)
            allv = np.concatenate([p for p in pts if p is not None]) if any(p is not None for p in pts) else np.array([])
            if len(allv) == 0:
                d = [None] * len(pts)
            else:
                ref = float(np.median(allv)); span = float(np.max(np.abs(allv - ref))) or 1.0
                # keep the most extreme value in each bin so that short spikes stay visible
                d = [None if p is None else round(float((p[np.argmax(np.abs(p - ref))] - ref) / span * 7), 1) for p in pts]
            cells[key + "|" + s] = dict(kind="na", ann=s in a["annotated"], d=d, unit=UNITS.get(s, ""))

    # bars per sensor
    bars = {}
    for s in SENSORS11:
        cnt = dict(yes=0, partly=0, no=0, spikes=0)
        star = 0
        for r in rows:
            c = cells[r["key"] + "|" + s]
            if c["kind"] in ("none", "n/a"):
                continue
            cnt["spikes" if c["kind"] == "spikes" else c["rec"]] += 1
            star += c["ann"]
        bars[s] = dict(cnt, n=sum(cnt.values()), star=star)

    # ---------------------------------------------------------------- curves for C
    win = {}
    for key, a in A.items():
        if a["cat"] in ("recurrent", "permanent"):   # leaking valves cover the whole run: C shows the whole recording
            continue
        df = frames[anom[a["op"]].key]
        row = res[key]
        start = row["pb"] if row.get("pb") is not None else row["b"]
        lo, hi = start - 600, row["e"] + 600
        sec0, sec1 = int(df["seconds_of_day"].iloc[0]), int(df["seconds_of_day"].iloc[-1])
        lo, hi = max(lo, sec0), min(hi, sec1)
        sens = SENSORS11 + [s for s in a["annotated"] if s not in SENSORS11]
        win[key] = dict(t_on=int(start), lo=int(lo), step=3, y={s: _series(df, s, lo, hi, 3) for s in sens})
    whole = {}
    for op in OPS:
        da = frames[anom[op].key]
        sens = SENSORS11 + [s for s in EXTRA if any(s in A[k]["annotated"] for k in A if A[k]["op"] == op)]
        runs = []
        for r in [anom[op]] + norm[op]:
            d = frames[r.key]
            s0, s1 = int(d["seconds_of_day"].iloc[0]), int(d["seconds_of_day"].iloc[-1])
            runs.append(dict(kind=r.run_type, name=f"{r.run_type} run {r.run_number}", t0=s0, step=6,
                             gaps=[[float((b - s0) / 60), float((e - s0) / 60)] for b, e in _gaps(d)],
                             y={s: _series(d, s, s0, s1, 6) for s in sens}))
        whole[op] = runs

    # ---------------------------------------------------------------- header
    med = {op: float(pd.concat([frames[r.key].PY23 for r in norm[op]]).median()) for op in OPS}
    cls = ev["Class"].value_counts().to_dict()
    cats = ev["Category"].fillna("none").value_counts().to_dict()
    resp_cells = [c for c in cells.values() if c["kind"] not in ("none", "n/a", "na")]
    header = dict(
        n_ops=len(OPS), p_lo=round(min(med.values())), p_hi=round(max(med.values())),
        n_recs=len(recs), n_norm=sum(r.run_type == "normal" for r in recs), n_anom=len(anom),
        hours=round(sum(len(f) for f in frames.values()) / 3600, 1), rows=int(sum(len(f) for f in frames.values())),
        n_anoms=len(A), n_doc=int(cls.get("ConfirmedAnomaly", 0)), n_undoc=int(cls.get("Anomaly", 0)), cats=cats,
        ops=[dict(op=op, mbar=round(med[op]), normal=len(norm[op]), anomalies=sum(a["op"] == op for a in A.values()))
             for op in OPS],
        n_analysed=len(rows), n_resp=len(resp_cells), n_annresp=sum(c["ann"] for c in resp_cells),
        n_back=sum(c["rec"] == "yes" for c in resp_cells), n_rev=sum(1 for c in cells.values() if c.get("rev")))

    # ---------------------------------------------------------------- A: recordings per OP
    recA = []
    for op in OPS:
        da = frames[anom[op].key]
        recA.append(dict(op=op, mbar=round(med[op]), anom_len=len(da) / 60, t0=int(da["seconds_of_day"].iloc[0]),
                         normal=[dict(len=len(frames[r.key]) / 60,
                                      gaps=[[float((b - frames[r.key]["seconds_of_day"].iloc[0]) / 60),
                                             float((e - frames[r.key]["seconds_of_day"].iloc[0]) / 60),
                                             seconds_to_time(b), seconds_to_time(e)] for b, e in _gaps(frames[r.key])])
                                 for r in norm[op]],
                         keys=[k for k in A if A[k]["op"] == op]))

    return dict(S11=SENSORS11, OPS=OPS, units=UNITS, desc=DESC, header=header, rec=recA, anomalies=A, rows_na=rows_na,
                rows=rows, cells=cells, bars=bars, nrange=nrange, win=win, whole=whole,
                fa=FALSE_ALARM, default=dict(key=DEFAULT[0], s=DEFAULT[1]),
                not_analysed=[k for k in A if not A[k]["analysed"]], det=load_detection())
