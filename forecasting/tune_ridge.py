"""Ridge: one configuration for all six operating points.
Blocked 4-fold CV on the training windows of each operating point; the configuration with the
lowest mean validation MAE (scaled units, averaged over the six operating points) is chosen."""
import itertools, json
import numpy as np, pandas as pd
from common import OPS, prepare, blocked_folds
from sklearn_models import ridge, Persistence

data = {op: prepare(op) for op in OPS}
grid = list(itertools.product([0.01, 0.1, 1, 10, 100, 300, 1000, 3000, 10000, 30000], [1, 2, 5, 10, 30], [True, False]))
rows = []
for alpha, step, rel in grid:
    row = dict(alpha=alpha, step=step, relative=rel)
    for op, d in data.items():
        X, y = d.train.X.astype(float), d.train.y.astype(float)
        errs = [np.abs(ridge(alpha, step, rel).fit(X[tr], y[tr]).predict(X[va]) - y[va]).mean() for tr, va in blocked_folds(len(X))]
        row[op] = float(np.mean(errs))
    row["mean"] = float(np.mean([row[op] for op in OPS])); rows.append(row)
# persistence for reference
p = dict(alpha="persistence", step="-", relative="-")
for op, d in data.items():
    X, y = d.train.X.astype(float), d.train.y.astype(float)
    p[op] = float(np.mean([np.abs(Persistence().predict(X[va]) - y[va]).mean() for _, va in blocked_folds(len(X))]))
p["mean"] = float(np.mean([p[op] for op in OPS]))
df = pd.DataFrame(rows).sort_values("mean")
df.to_csv("results/tuning/tuning_ridge.csv", index=False)
best = df.iloc[0][["alpha", "step", "relative"]].to_dict()
json.dump({k: (v.item() if hasattr(v, "item") else v) for k, v in best.items()}, open("results/tuning/best_ridge.json", "w"))
pd.set_option("display.width", 200)
print(df.head(12).round(4).to_string(index=False)); print(pd.DataFrame([p]).round(4).to_string(index=False))
print("best:", best)
# how close is the per-OP best to the shared choice
print("per-OP best vs shared:", {op: (round(df[op].min(),4), round(df.iloc[0][op],4)) for op in OPS})
