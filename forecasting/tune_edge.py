"""Edge check for the LSTM (16 Dec): three settings of the chosen LSTM lay at the edge of the searched range
(32 units = smallest, history step 2 s = finest, learning rate 0.003 = largest). Each is moved one step
further, all else unchanged (absolute-error loss, up to 300 epochs), with the same blocked CV on the
training windows of all six operating points. Compared with the chosen setting under the same procedure
(single run, results/tuning/l1_curves_*.json, learning rate 0.003).
Usage: python tune_edge.py NAME [NAME ...]   with NAME in h16, step1, lr01, h8, h16long, h4
Result (mean validation MAE, single run): 32 units 0.4198 (chosen), 16 units 0.4166, 8 units 0.4155, 4 units 0.4166,
1-s steps 0.4195, learning rate 0.01 0.4189. 5-run average: 8 units 0.4120 vs 32 units 0.4116 (chosen) -> no change.
The 5-run average with 8 units: ensemble_cv(8, 201, OPS, "ens_h8") (run one process, the file is not shared-safe)."""
import json, sys, time
from pathlib import Path
import numpy as np
from common import OPS, prepare, blocked_folds
from torch_forecasters import TorchForecaster

BASE = dict(arch="LSTM", step=2, hidden=32, layers=1, dropout=0.2, weight_decay=1e-3, lr=3e-3, loss="l1")
VARIANTS = {"h16": dict(hidden=16), "step1": dict(step=1), "lr01": dict(lr=1e-2),
            # second step: 16 units was better, so 8 units is checked, and 16 units with a longer limit
            "h8": dict(hidden=8), "h16long": dict(hidden=16), "h4": dict(hidden=4)}
EPOCHS = {"h16long": 500}

if __name__ == "__main__":
    data = {op: prepare(op) for op in OPS}
    for name in sys.argv[1:]:
        out = Path(f"results/tuning/edge_{name}.json")
        store = json.load(open(out)) if out.exists() else {}
        kw = {**BASE, **VARIANTS[name]}
        for op in OPS:
            if op in store:
                continue
            t = time.time(); X, y = data[op].train.X.astype(float), data[op].train.y.astype(float)
            folds = list(blocked_folds(len(X))); E = EPOCHS.get(name, 300); c = np.zeros((len(folds), E))
            for k, (tr, va) in enumerate(folds):
                def rec(ep, m, k=k, va=va): c[k, ep - 1] = np.abs(m.predict(X[va]) - y[va]).mean()
                TorchForecaster(**kw, epochs=E, seed=0).fit(X[tr], y[tr], callback=rec)
            store[op] = c.mean(0).tolist(); json.dump(store, open(out, "w"))
            print(name, op, round(min(store[op]), 4), f"{time.time() - t:.0f}s", flush=True)


def ensemble_cv(hidden, epochs, ops, out_name):
    """5-run average (seeds 0-4) with fixed epochs, same blocked CV: validation MAE per operating point."""
    out = Path(f"results/tuning/{out_name}.json")
    store = json.load(open(out)) if out.exists() else {}
    kw = {**BASE, "hidden": hidden}
    for op in ops:
        if op in store:
            continue
        d = prepare(op); X, y = d.train.X.astype(float), d.train.y.astype(float); errs = []
        for tr, va in blocked_folds(len(X)):
            preds = [TorchForecaster(**kw, epochs=epochs, seed=s).fit(X[tr], y[tr]).predict(X[va]) for s in range(5)]
            errs.append(np.abs(np.mean(preds, 0) - y[va]).mean())
        store[op] = float(np.mean(errs)); json.dump(store, open(out, "w")); print(out_name, op, round(store[op], 4), flush=True)
