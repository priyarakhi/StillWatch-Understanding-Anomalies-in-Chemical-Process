"""Export everything the detection view needs into one JSON file (no model runs in the dashboard).

Per operating point:
  events      transient events (ground truth) and the annotations that are not scored (other categories)
  segments    for every 30 s segment of the anomalous run: end time, ground truth, and for each model the
              flag, the per-sensor score / threshold ratio, and the 30 s forecast (every 3 s, original units)
  observed    the anomalous run every 3 s (original units) for the 11 sensors
  metrics     normal-test MAE / RMSE (scaled mean and per sensor), thresholds, precision / recall / F1, events
Models: Ridge and LSTM (average of 5 runs), with the configurations chosen by validation.
"""
import json
import numpy as np
import pandas as pd
import yaml

import task2_starter as st
from common import OPS, DATA, prepare, transient_events, ground_truth, prf, event_results, to_s
from rank_and_test import make, Average

CFG = json.load(open("results/final/best_configs.json"))
MODELS = {"Ridge": lambda: make("Ridge", CFG["Ridge"], 0),
          "LSTM": lambda: Average([make("LSTM", CFG["LSTM"], s) for s in range(5)])}
r4 = lambda x: float(f"{x:.4g}")

out = dict(sensors=list(st.SENSORS), models=list(MODELS), configs=dict(Ridge=CFG["Ridge"], LSTM=CFG["LSTM"] | {"runs averaged": 5}),
           ops={})
for op in OPS:
    d = prepare(op)
    ev, left = transient_events(op)
    seg = d.anomalous_test.segments
    truth = ground_truth(seg, ev)
    ann = yaml.safe_load(open(next((DATA / op / "annotations").glob("*.yaml"))))["anomalies"]
    raw = st.load_recording(next((DATA / op / "measurements").glob("test_anormal_experiment_*.csv")))
    t_raw = raw["Time"].map(to_s).to_numpy()
    o = dict(t0=int(t_raw[0]), t1=int(t_raw[-1]),
             events=[dict(id=i, b=b, e=e) for i, b, e in ev],
             not_scored=[dict(id=i, b=b, e=e, why=w) for i, b, e, w in left],
             seg_end=[int(x) for x in seg["detection_time"].map(to_s)], truth=[bool(x) for x in truth],
             observed=dict(t=[int(x) for x in t_raw[::3]], y={s: [r4(v) for v in raw[s].to_numpy()[::3]] for s in st.SENSORS}),
             models={})
    X, y = d.train.X.astype(float), d.train.y.astype(float)
    for name, mk in MODELS.items():
        m = mk(); m.fit(X, y)
        nf = m.predict(d.normal_test.X.astype(float))
        ns = st.score_forecasts(d.normal_test, nf, d.scaler); thr = st.fit_thresholds(ns)
        af = m.predict(d.anomalous_test.X.astype(float))
        sc = st.score_forecasts(d.anomalous_test, af, d.scaler)
        det = st.make_detections(d.anomalous_test, sc, thr)
        pred = det["detected"].to_numpy()
        obs, pre = d.scaler.inverse_transform(d.normal_test.y), d.scaler.inverse_transform(nf)
        fc = d.scaler.inverse_transform(af)[:, ::3, :]          # 10 points per segment, original units
        o["models"][name] = dict(
            flag=[bool(x) for x in pred],
            ratio=[[r4(sc[i, j] / thr.iloc[j]) for j in range(len(st.SENSORS))] for i in range(len(sc))],
            forecast={s: [[r4(v) for v in fc[i, :, j]] for i in range(len(fc))] for j, s in enumerate(st.SENSORS)},
            threshold={s: r4(thr[s]) for s in st.SENSORS},
            mae={s: r4(v) for s, v in st.forecast_mae(ns).items()},
            rmse={s: r4(v) for s, v in zip(st.SENSORS, np.sqrt(((obs - pre) ** 2).mean(axis=(0, 1))))},
            mae_scaled=r4((ns / d.scaler.scale).mean()),
            rmse_scaled=r4(np.sqrt((((obs - pre) / d.scaler.scale) ** 2).mean())),
            **{k: (r4(v) if isinstance(v, float) else v) for k, v in prf(pred, truth).items()},
            event_results=event_results(seg, pred, ev))
        print(op, name, o["models"][name]["mae_scaled"], o["models"][name]["F1"], flush=True)
    p = float(truth.mean()); o["flag_all_F1"] = r4(2 * p / (1 + p))
    out["ops"][op] = o

json.dump(out, open("results/final/detection_view_full.json", "w"), separators=(",", ":"), allow_nan=False)
print("written")
