"""LSTM: one configuration for all six operating points.
For every configuration and operating point, blocked 4-fold CV on the training windows records the
validation MAE (scaled) after every epoch. Curves are averaged over folds, then over the six
operating points; the configuration and epoch count with the lowest average are chosen.
Usage: python tune_lstm.py PART NPARTS   (splits the grid over parallel processes)"""
import itertools, json, sys, time, os
from pathlib import Path
import numpy as np
from common import OPS, prepare, blocked_folds
from torch_forecasters import TorchForecaster

MAX_EPOCHS = 150
GRID = [dict(arch="LSTM", step=s, hidden=h, layers=l, dropout=0.2, weight_decay=wd)
        for s, h, l, wd in itertools.product([5, 10], [32, 64, 128], [1, 2], [1e-4, 1e-3, 1e-2])]
GRID += [dict(arch="LSTM", step=2, hidden=h, layers=1, dropout=0.2, weight_decay=wd)
         for h, wd in itertools.product([32, 64], [1e-4, 1e-3, 1e-2])]


def curve(cfg, X, y):
    folds = list(blocked_folds(len(X)))
    c = np.zeros((len(folds), MAX_EPOCHS))
    for k, (tr, va) in enumerate(folds):
        def rec(ep, m, k=k, va=va):
            c[k, ep - 1] = np.abs(m.predict(X[va]) - y[va]).mean()
        TorchForecaster(**cfg, epochs=MAX_EPOCHS, seed=0).fit(X[tr], y[tr], callback=rec)
    return c.mean(0)


if __name__ == "__main__":
    part, nparts = int(sys.argv[1]), int(sys.argv[2])
    out = Path(f"results/tuning/lstm_curves_part{part}.json")
    cache = json.load(open(out)) if out.exists() else {}
    data = {op: prepare(op) for op in OPS}
    for i, cfg in enumerate(GRID):
        if i % nparts != part:
            continue
        key = json.dumps({k: v for k, v in cfg.items() if k != "arch"})
        for op in OPS:
            if f"{key}|{op}" in cache:
                continue
            t = time.time(); d = data[op]
            cache[f"{key}|{op}"] = curve(cfg, d.train.X.astype(float), d.train.y.astype(float)).tolist()
            json.dump(cache, open(out, "w"))
            c = np.array(cache[f"{key}|{op}"])
            print(f"{i} {key} {op} best {c.min():.4f}@{c.argmin()+1} {time.time()-t:.0f}s", flush=True)
