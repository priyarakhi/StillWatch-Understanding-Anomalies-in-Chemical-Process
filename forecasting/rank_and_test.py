"""1. Rank all candidate models by mean validation MAE over the six operating points (training windows only)
   and write each model's best configuration to best_configs.json.
2. Train each model with its best configuration on all training windows of each operating point and
   report test results: normal-test MAE and RMSE (scaled, mean over sensors; per sensor in original units),
   thresholds, and detection precision / recall / F1 / event recall / delay on the anomalous run.
   Neural models: 5 seeds; the reported single model is seed 0, "(5-run average)" averages the 5 forecasts.
The choice of the final two models uses only the validation ranking."""
import glob, json, sys
from pathlib import Path

import numpy as np
import pandas as pd

import task2_starter as st
from common import OPS, prepare, transient_events, ground_truth, prf, event_results
from sklearn_models import ridge, mlp, Persistence
from torch_forecasters import TorchForecaster

OUT = Path("results/final"); OUT.mkdir(exist_ok=True)


def curves(files):
    c = {}
    for f in files:
        if Path(f).exists():
            c.update(json.load(open(f)))
    by = {}
    for k, v in c.items():
        cfg, op = k.rsplit("|", 1); by.setdefault(cfg, {})[op] = np.array(v)
    return {cfg: d for cfg, d in by.items() if len(d) == 6}


def best_curve_cfg(files):
    """Configuration and epoch count with the lowest mean validation curve over the six OPs."""
    best = None
    for cfg, d in curves(files).items():
        m = np.mean([d[o] for o in OPS], axis=0)
        if best is None or m.min() < best[0]:
            best = (float(m.min()), cfg, int(m.argmin()) + 1, {o: float(d[o][m.argmin()]) for o in OPS})
    return best


def rank():
    rows, cfgs = [], {}
    r = pd.read_csv("results/tuning/tuning_ridge.csv").iloc[0]
    rows.append(dict(model="Ridge", val=r["mean"], **{o: r[o] for o in OPS}))
    cfgs["Ridge"] = dict(alpha=float(r.alpha), step=int(r.step), relative=bool(r.relative))
    if Path("results/tuning/compare_mlp.json").exists():
        c = json.load(open("results/tuning/compare_mlp.json")); by = {}
        for k, v in c.items():
            cfg, op = k.rsplit("|", 1); by.setdefault(cfg, {})[op] = v
        full = {k: d for k, d in by.items() if len(d) == 6}
        if full:
            k = min(full, key=lambda k: np.mean(list(full[k].values())))
            rows.append(dict(model="MLP", val=np.mean(list(full[k].values())), **full[k])); cfgs["MLP"] = json.loads(k)
    for name, files in [("LSTM", ["results/tuning/l1_curves_OP31.json", "results/tuning/l1_curves_OP18.json"]),
                        ("LSTM + linear shortcut", ["results/tuning/compare_lstmlin.json"]), ("TCN", ["results/tuning/compare_tcn.json"])]:
        if name == "LSTM":
            L = json.load(open("results/tuning/best_lstm_l1.json"))
            c = {}
            for f in files: c.update(json.load(open(f)))
            m = np.mean([c[f"0.003|{o}"] for o in OPS], axis=0)
            rows.append(dict(model="LSTM", val=float(m.min()), **{o: float(c[f"0.003|{o}"][m.argmin()]) for o in OPS}))
            cfgs["LSTM"] = dict(arch="LSTM", **L)
            ens = json.load(open("results/tuning/extra_ens.json"))
            if len(ens) == 6:
                rows.append(dict(model="LSTM (5-run average)", val=np.mean([ens[o]["ensemble"] for o in OPS]),
                                 **{o: ens[o]["ensemble"] for o in OPS}))
                cfgs["LSTM (5-run average)"] = dict(arch="LSTM", **L, ensemble=5)
            continue
        b = best_curve_cfg(files)
        if b:
            rows.append(dict(model=name, val=b[0], **b[3])); cfgs[name] = dict(**json.loads(b[1]), epochs=b[2])
    df = pd.DataFrame(rows).sort_values("val")
    json.dump(cfgs, open(OUT / "best_configs.json", "w"), indent=1)
    df.to_csv(OUT / "validation_ranking.csv", index=False)
    return df, cfgs


def make(name, cfg, seed):
    if name == "Persistence": return Persistence()
    if name == "Ridge": return ridge(cfg["alpha"], cfg["step"], cfg["relative"])
    if name == "MLP": return mlp(tuple(cfg["hidden"]), cfg["alpha"], cfg["step"], seed=seed)
    kw = {k: v for k, v in cfg.items() if k != "ensemble"}
    return TorchForecaster(**kw, seed=seed)


class Average:
    def __init__(self, models): self.models = models
    def fit(self, X, y):
        for m in self.models: m.fit(X, y)
        return self
    def predict(self, X): return np.mean([m.predict(X) for m in self.models], axis=0)


def evaluate(models, tag=""):
    rows, sens = [], []
    for op in OPS:
        d = prepare(op); ev, _ = transient_events(op); seg = d.anomalous_test.segments; truth = ground_truth(seg, ev)
        X, y = d.train.X.astype(float), d.train.y.astype(float)
        for name, cfg in models.items():
            neural = name not in ("Persistence", "Ridge")
            seeds = [0, 1, 2, 3, 4] if neural else [0]
            if cfg.get("ensemble"):
                runs = [(0, Average([make(name, cfg, s) for s in range(5)]))]
            else:
                runs = [(s, make(name, cfg, s)) for s in seeds]
            for s, m in runs:
                m.fit(X, y); nf = m.predict(d.normal_test.X.astype(float))
                ns = st.score_forecasts(d.normal_test, nf, d.scaler); thr = st.fit_thresholds(ns)
                det = st.make_detections(d.anomalous_test, st.score_forecasts(d.anomalous_test, m.predict(d.anomalous_test.X.astype(float)), d.scaler), thr)
                pred = det["detected"].to_numpy(); obs, pre = d.scaler.inverse_transform(d.normal_test.y), d.scaler.inverse_transform(nf)
                e = [x for x in event_results(seg, pred, ev) if x["segments"] > 0]
                rows.append(dict(OP=op, model=name, seed=s, MAE=float((ns / d.scaler.scale).mean()),
                                 RMSE=float(np.sqrt((((obs - pre) / d.scaler.scale) ** 2).mean())), **prf(pred, truth),
                                 events=len(e), events_detected=sum(x["detected"] for x in e),
                                 delay=np.mean([x["delay_s"] for x in e if x["detected"]]) if any(x["detected"] for x in e) else np.nan))
                if s == 0:
                    mae = st.forecast_mae(ns); rmse = np.sqrt(((obs - pre) ** 2).mean(axis=(0, 1)))
                    for i, sn in enumerate(st.SENSORS):
                        sens.append(dict(OP=op, model=name, sensor=sn, MAE=mae[sn], RMSE=rmse[i], threshold=thr[sn]))
                    det.assign(ground_truth=truth).to_csv(OUT / f"detections_{op}_{name.replace(' ', '_').replace('(', '').replace(')', '').replace('+', 'plus')}.csv", index=False)
                print(op, name, s, round(rows[-1]["MAE"], 4), round(rows[-1]["F1"], 3), flush=True)
    pd.DataFrame(rows).to_csv(OUT / f"test_results{tag}.csv", index=False)
    pd.DataFrame(sens).to_csv(OUT / f"test_per_sensor{tag}.csv", index=False)


if __name__ == "__main__":
    df, cfgs = rank()
    pd.set_option("display.width", 220)
    print(df.round(4).to_string(index=False)); print(json.dumps(cfgs, indent=1))
    if "--test" in sys.argv:
        evaluate({"Persistence": {}, **cfgs})
