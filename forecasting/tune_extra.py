"""Extra attempts to lower MAE, same blocked CV on training windows of all six OPs.
  ens     : chosen LSTM (L1, 128 epochs), average of 5 seeds
  lstmlin : LSTM + linear shortcut, L1 loss, lr 3e-3, wd {1e-3, 1e-2}, up to 250 epochs (curve)
  lin     : linear model, L1 loss, history step 2, wd {1e-3, 1e-2, 1e-1}, lr 3e-3, up to 200 epochs (curve)
Usage: python tune_extra.py EXPERIMENT"""
import json, sys, time
import numpy as np
from common import OPS, prepare, blocked_folds
from torch_forecasters import TorchForecaster

exp = sys.argv[1]
L = json.load(open("results/tuning/best_lstm_l1.json"))
out = {}
data = {op: prepare(op) for op in OPS}


def curve(kw, X, y, epochs):
    folds = list(blocked_folds(len(X))); c = np.zeros((len(folds), epochs))
    for k, (tr, va) in enumerate(folds):
        def rec(ep, m, k=k, va=va): c[k, ep - 1] = np.abs(m.predict(X[va]) - y[va]).mean()
        TorchForecaster(**kw, epochs=epochs, seed=0).fit(X[tr], y[tr], callback=rec)
    return c.mean(0).tolist()


if exp == "ens":
    kw = {k: v for k, v in L.items()}
    for op in OPS:
        X, y = data[op].train.X.astype(float), data[op].train.y.astype(float); errs = []; single = []
        for tr, va in blocked_folds(len(X)):
            preds = [TorchForecaster(arch="LSTM", seed=s, **kw).fit(X[tr], y[tr]).predict(X[va]) for s in range(5)]
            errs.append(np.abs(np.mean(preds, 0) - y[va]).mean()); single.append(np.abs(preds[0] - y[va]).mean())
        out[op] = dict(ensemble=float(np.mean(errs)), seed0=float(np.mean(single)))
        print(op, out[op], flush=True); json.dump(out, open("results/tuning/extra_ens.json", "w"))
elif exp == "lstmlin":
    for wd in (1e-3, 1e-2):
        kw = dict(arch="LSTM_LIN", step=2, hidden=32, layers=1, dropout=0.2, weight_decay=wd, lr=3e-3, loss="l1")
        for op in OPS:
            t = time.time(); X, y = data[op].train.X.astype(float), data[op].train.y.astype(float)
            out[f"{wd}|{op}"] = curve(kw, X, y, 250); json.dump(out, open("results/tuning/extra_lstmlin.json", "w"))
            print(wd, op, round(min(out[f'{wd}|{op}']), 4), f"{time.time()-t:.0f}s", flush=True)
elif exp == "lin":
    for step in (2,):
        for wd in (1e-3, 1e-2, 1e-1):
            kw = dict(arch="LIN", step=step, weight_decay=wd, lr=3e-3, loss="l1")
            for op in OPS:
                t = time.time(); X, y = data[op].train.X.astype(float), data[op].train.y.astype(float)
                out[f"{step}|{wd}|{op}"] = curve(kw, X, y, 200); json.dump(out, open("results/tuning/extra_lin.json", "w"))
                print(step, wd, op, round(min(out[f'{step}|{wd}|{op}']), 4), f"{time.time()-t:.0f}s", flush=True)
