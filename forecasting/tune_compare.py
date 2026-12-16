"""Model comparison on all six operating points (same blocked CV on training windows).
Experiments:
  ens31   : finish the 5-seed LSTM ensemble on OP31
  lstmlin : LSTM + linear shortcut, L1 loss, lr 3e-3, wd {1e-3, 1e-2}, up to 250 epochs
  tcn     : TCN, L1 loss, lr 3e-3, step {2, 5, 10} x channels {16, 32} x wd {1e-3, 1e-2}, kernel 3, dropout 0.2, up to 200 epochs
  mlp     : scikit-learn MLP (squared loss, early stopping), hidden {(64,), (256,), (128, 128)} x alpha {0.1, 1, 10, 100} x step {5, 10}
Results are cached in compare_<experiment>.json."""
import itertools, json, sys, time
from pathlib import Path
import numpy as np
from common import OPS, prepare, blocked_folds
from torch_forecasters import TorchForecaster
from sklearn_models import mlp

exp = sys.argv[1]
store_file = Path(f"results/tuning/compare_{exp}.json")
store = json.load(open(store_file)) if store_file.exists() else {}
data = {op: prepare(op) for op in OPS}


def save(key, val):
    store[key] = val; json.dump(store, open(store_file, "w"))


def curve(kw, X, y, epochs):
    folds = list(blocked_folds(len(X))); c = np.zeros((len(folds), epochs))
    for k, (tr, va) in enumerate(folds):
        def rec(ep, m, k=k, va=va): c[k, ep - 1] = np.abs(m.predict(X[va]) - y[va]).mean()
        TorchForecaster(**kw, epochs=epochs, seed=0).fit(X[tr], y[tr], callback=rec)
    return c.mean(0).tolist()


def xy(op):
    return data[op].train.X.astype(float), data[op].train.y.astype(float)


if exp == "ens31":
    L = json.load(open("results/tuning/best_lstm_l1.json")); X, y = xy("OP31"); errs, single = [], []
    for tr, va in blocked_folds(len(X)):
        preds = [TorchForecaster(arch="LSTM", seed=s, **L).fit(X[tr], y[tr]).predict(X[va]) for s in range(5)]
        errs.append(np.abs(np.mean(preds, 0) - y[va]).mean()); single.append(np.abs(preds[0] - y[va]).mean())
    ens = json.load(open("results/tuning/extra_ens.json")); ens["OP31"] = dict(ensemble=float(np.mean(errs)), seed0=float(np.mean(single)))
    json.dump(ens, open("results/tuning/extra_ens.json", "w")); print("OP31", ens["OP31"])
elif exp in ("lstmlin", "tcn"):
    if exp == "lstmlin":
        jobs = [dict(arch="LSTM_LIN", step=2, hidden=32, layers=1, dropout=0.2, weight_decay=wd, lr=3e-3, loss="l1") for wd in (1e-3, 1e-2)]
        ep = 250
    else:
        jobs = [dict(arch="TCN", step=s, channels=c, kernel=3, dropout=0.2, weight_decay=wd, lr=3e-3, loss="l1")
                for s, c, wd in itertools.product([5, 10, 2], [16, 32], [1e-3, 1e-2])]
        ep = 200
    for kw in jobs:
        for op in OPS:
            key = f"{json.dumps(kw)}|{op}"
            if key in store: continue
            t = time.time(); X, y = xy(op); save(key, curve(kw, X, y, ep))
            print(kw, op, round(min(store[key]), 4), f"{time.time()-t:.0f}s", flush=True)
elif exp in ("mlp", "mlp2"):
    grid = (itertools.product([(64,), (256,), (128, 128)], [0.1, 1, 10, 100], [5, 10]) if exp == "mlp" else
            # extension: best of the first grid was at its edge (alpha 100, 64 units, step 10)
            itertools.product([(16,), (32,), (64,)], [100, 300, 1000, 3000], [10, 30]))
    if exp == "mlp2":
        store_file = Path("results/tuning/compare_mlp.json"); store = json.load(open(store_file))
    for h, a, s in grid:
        for op in OPS:
            key = f"{json.dumps(dict(hidden=h, alpha=a, step=s))}|{op}"
            if key in store: continue
            t = time.time(); X, y = xy(op)
            e = [np.abs(mlp(h, a, s).fit(X[tr], y[tr]).predict(X[va]) - y[va]).mean() for tr, va in blocked_folds(len(X))]
            save(key, float(np.mean(e)))
            print(h, a, s, op, round(store[key], 4), f"{time.time()-t:.0f}s", flush=True)
