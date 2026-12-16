"""Shared helpers for Task 2 on all six operating points.

Professor's rules (email 14 Dec 2026):
  * ground truth = annotations with category "transient" only; intervals whose end
    precedes their start are left out;
  * OP18: the 38-minute straight-line stretch of the normal run (10:59:01-11:36:54)
    is excluded from training and normal test;
  * same two model types for all operating points, trained separately per operating
    point, one hyperparameter configuration per model type.
Everything else is the unchanged starter pipeline (task2_starter.py).
"""
from pathlib import Path

import numpy as np
import yaml

import task2_starter as st

DATA = Path(__file__).resolve().parents[1] / "batch_distillation_dataset"
OPS = ["OP10", "OP17", "OP18", "OP22", "OP29", "OP31"]
# OP18 normal run: straight-line (filled) stretch, rows identified by their time stamps
EXCLUDE = {"OP18": ("10:59:01", "11:36:54")}


def to_s(t):
    h, m, s = str(t).strip().split(":")
    return int(h) * 3600 + int(m) * 60 + int(s)


def prepare(op):
    """prepare_operating_point() of the starter, plus the OP18 exclusion.
    Windows (history + target, 210 s) that touch the excluded stretch are dropped from both
    training and normal test; the scaler is fitted on the remaining training rows.
    The window grid and the every-5th-window split are the starter's."""
    op_dir = DATA / op
    if op not in EXCLUDE:
        return st.prepare_operating_point(op_dir)
    meas = op_dir / "measurements"
    first, last = (to_s(t) for t in EXCLUDE[op])
    train, normal_test = [], []
    for path in sorted(meas.glob("train_normal_experiment_*.csv")):
        frame = st.load_recording(path)
        t = frame["Time"].map(to_s).to_numpy()
        bad_rows = np.flatnonzero((t >= first) & (t <= last))
        a, b = bad_rows.min(), bad_rows.max()
        tr, te = st.split_normal_starts(len(frame))
        keep = lambda s: (s + st.HISTORY + st.HORIZON - 1 < a) | (s > b)
        train.append((path, frame, tr[keep(tr)]))
        normal_test.append((path, frame, te[keep(te)]))
    anomalous = [(p, st.load_recording(p), st.window_starts(len(st.load_recording(p))))
                 for p in sorted(meas.glob("test_anormal_experiment_*.csv"))]
    scaler = st.fit_training_scaler(train)
    return st.PreparedData(train=st.build_windows(train, scaler),
                           normal_test=st.build_windows(normal_test, scaler),
                           anomalous_test=st.build_windows(anomalous, scaler), scaler=scaler)


def transient_events(op):
    """[(event id, start s, end s)] for transient annotations; also returns what was left out."""
    ann = yaml.safe_load(open(next((DATA / op / "annotations").glob("*.yaml"))))["anomalies"]
    events, left_out = [], []
    for a in ann:
        b, e = a["hasBeginning"], a["hasEnd"]
        bl, el = (b if isinstance(b, list) else [b]), (e if isinstance(e, list) else [e])
        for x, y in zip(bl, el):
            item = (a["id"][-4:], to_s(x), to_s(y))
            if a.get("hasCategory") != "transient":
                left_out.append(item + (f"category {a.get('hasCategory')}",))
            elif to_s(y) < to_s(x):
                left_out.append(item + ("end before start",))
            else:
                events.append(item)
    return events, left_out


def ground_truth(segments, events):
    t = segments["detection_time"].map(to_s).to_numpy()
    truth = np.zeros(len(t), bool)
    for _, b, e in events:
        truth |= (t >= b) & (t <= e)
    return truth


def prf(pred, truth):
    tp, fp, fn = int((pred & truth).sum()), int((pred & ~truth).sum()), int((~pred & truth).sum())
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    return dict(TP=tp, FP=fp, FN=fn, precision=p, recall=r, F1=2 * p * r / (p + r) if p + r else 0.0)


def event_results(segments, pred, events):
    """Per event: detected or not, and delay from event start to the first flagged segment end."""
    t = segments["detection_time"].map(to_s).to_numpy()
    out = []
    for eid in dict.fromkeys(e[0] for e in events):
        spans = [(b, e) for i, b, e in events if i == eid]
        inside = np.zeros(len(t), bool)
        for b, e in spans:
            inside |= (t >= b) & (t <= e)
        hit = inside & pred
        start = min(b for b, _ in spans)
        out.append(dict(event=eid, segments=int(inside.sum()), detected=bool(hit.any()),
                        delay_s=int(t[hit].min() - start) if hit.any() else None))
    return out


def blocked_folds(n, folds=4, gap=7):
    """Same blocked cross-validation as for OP29: 4 contiguous validation blocks of the training
    windows; 7 windows on each side are dropped from training because neighbouring windows overlap."""
    edges = np.linspace(0, n, folds + 1).astype(int)
    for k in range(folds):
        lo, hi = edges[k], edges[k + 1]
        yield (np.r_[np.arange(0, max(0, lo - gap)), np.arange(min(n, hi + gap), n)], np.arange(lo, hi))
