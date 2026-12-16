"""LSTM round 3: the chosen configuration trained with absolute-error (L1) loss instead of squared error,
since forecasts are scored by MAE. Same blocked CV on training windows, up to 300 epochs.
Usage: python tune_lstm_l1.py OP [OP ...]"""
import json, sys, time
import numpy as np
from common import prepare, blocked_folds
from torch_forecasters import TorchForecaster
cfg = json.load(open("results/tuning/best_lstm.json")); cfg.pop("epochs")
for lr in (3e-3, 1e-3):
    for op in sys.argv[1:]:
        d = prepare(op); X, y = d.train.X.astype(float), d.train.y.astype(float)
        folds = list(blocked_folds(len(X))); c = np.zeros((len(folds), 300)); t = time.time()
        for k, (tr, va) in enumerate(folds):
            def rec(ep, m, k=k, va=va): c[k, ep - 1] = np.abs(m.predict(X[va]) - y[va]).mean()
            TorchForecaster(arch="LSTM", **{**cfg, "lr": lr}, loss="l1", epochs=300, seed=0).fit(X[tr], y[tr], callback=rec)
        out = f"results/tuning/l1_curves_{sys.argv[1]}.json"
        try: store = json.load(open(out))
        except FileNotFoundError: store = {}
        store[f"{lr}|{op}"] = c.mean(0).tolist(); json.dump(store, open(out, "w"))
        print(lr, op, round(c.mean(0).min(), 4), int(c.mean(0).argmin()) + 1, f"{time.time()-t:.0f}s", flush=True)
