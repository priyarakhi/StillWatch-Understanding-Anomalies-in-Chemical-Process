"""LSTM tuning, round 2: the 4 best configurations of round 1 (mean validation MAE over the six
operating points) plus the 2 best configurations whose curve was still improving at the 150-epoch
limit (best epoch >= 140) are trained up to 400 epochs with learning rate 1e-3 and 3e-3. Same blocked CV, training windows only.
Usage: python tune_lstm_stage2.py PART NPARTS"""
import glob, json, sys, time
from pathlib import Path
import numpy as np
from common import OPS, prepare, blocked_folds
from torch_forecasters import TorchForecaster

MAX_EPOCHS = 400


def round1_ranking():
    c = {}
    for f in glob.glob("results/tuning/lstm_curves_part*.json"):
        c.update(json.load(open(f)))
    by = {}
    for k, v in c.items():
        cfg, op = k.split("|"); by.setdefault(cfg, {})[op] = np.array(v)
    full = {cfg: np.mean([d[o] for o in OPS], axis=0) for cfg, d in by.items() if len(d) == 6}
    return sorted(full.items(), key=lambda kv: kv[1].min())


def curve(cfg, X, y):
    folds = list(blocked_folds(len(X)))
    c = np.zeros((len(folds), MAX_EPOCHS))
    for k, (tr, va) in enumerate(folds):
        def rec(ep, m, k=k, va=va):
            c[k, ep - 1] = np.abs(m.predict(X[va]) - y[va]).mean()
        TorchForecaster(arch="LSTM", **cfg, epochs=MAX_EPOCHS, seed=0).fit(X[tr], y[tr], callback=rec)
    return c.mean(0)


if __name__ == "__main__":
    part, nparts = int(sys.argv[1]), int(sys.argv[2])
    ranking = round1_ranking()
    top = [k for k, _ in ranking[:4]]
    top += [k for k, v in ranking[4:] if v.argmin() >= 139][:2]
    top = [json.loads(k) for k in top]
    print("round 2 configurations:", top, flush=True)
    jobs = [dict(**cfg, lr=lr) for cfg in top for lr in (1e-3, 3e-3)]
    out = Path(f"results/tuning/lstm2_curves_part{part}.json")
    cache = json.load(open(out)) if out.exists() else {}
    data = {op: prepare(op) for op in OPS}
    for i, cfg in enumerate(jobs):
        if i % nparts != part:
            continue
        key = json.dumps(cfg)
        for op in OPS:
            if f"{key}|{op}" in cache:
                continue
            t = time.time(); d = data[op]
            cache[f"{key}|{op}"] = curve(cfg, d.train.X.astype(float), d.train.y.astype(float)).tolist()
            json.dump(cache, open(out, "w"))
            c = np.array(cache[f"{key}|{op}"])
            print(f"{i} {key} {op} best {c.min():.4f}@{c.argmin()+1} {time.time()-t:.0f}s", flush=True)
