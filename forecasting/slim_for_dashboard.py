"""Compact version of detection_view.json for the dashboard (forecasts every 6 s, ratios to 3 digits),
plus the persistence MAE per OP and the averages over the six operating points."""
import json, sys
import numpy as np, pandas as pd
src = json.load(open("results/final/detection_view_full.json"))
test = pd.read_csv("results/final/test_results.csv"); s0 = test[test.seed == 0]
g = lambda x: float(f"{x:.3g}")
out = dict(sensors=src["sensors"], models=["Ridge", "LSTM"], label={"Ridge": "Ridge", "LSTM": "LSTM"},
           configs=src["configs"], ops={}, avg={})
for op, o in src["ops"].items():
    d = dict(t0=o["t0"], t1=o["t1"], events=o["events"], not_scored=o["not_scored"], seg_end=o["seg_end"],
             truth=[int(x) for x in o["truth"]], flag_all_F1=o["flag_all_F1"],
             persistence_mae=g(s0[(s0.OP == op) & (s0.model == "Persistence")].MAE.iloc[0]), m={})
    for name, m in o["models"].items():
        d["m"][name] = dict(flag=[int(x) for x in m["flag"]], ratio=[[g(v) for v in r] for r in m["ratio"]],
                            fc={s: [[v[k] for k in (0, 2, 4, 6, 8)] for v in m["forecast"][s]] for s in src["sensors"]},
                            thr=m["threshold"], mae=m["mae"], rmse=m["rmse"], mae_s=m["mae_scaled"], rmse_s=m["rmse_scaled"],
                            P=m["precision"], R=m["recall"], F1=m["F1"], TP=m["TP"], FP=m["FP"], FN=m["FN"], ev=m["event_results"])
    out["ops"][op] = d
for name in out["models"]:
    M = [out["ops"][op]["m"][name] for op in out["ops"]]
    ev = [e for m in M for e in m["ev"] if e["segments"] > 0]
    out["avg"][name] = dict(mae_s=g(np.mean([m["mae_s"] for m in M])), rmse_s=g(np.mean([m["rmse_s"] for m in M])),
                            P=g(np.mean([m["P"] for m in M])), R=g(np.mean([m["R"] for m in M])), F1=g(np.mean([m["F1"] for m in M])),
                            found=sum(e["detected"] for e in ev), events=len(ev))
out["avg"]["flag_all_F1"] = g(np.mean([o["flag_all_F1"] for o in out["ops"].values()]))
out["avg"]["persistence_mae"] = g(np.mean([o["persistence_mae"] for o in out["ops"].values()]))
json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else "../data/detection_view.json", "w"), separators=(",", ":"), allow_nan=False)
print({k: v for k, v in out["avg"].items()})
