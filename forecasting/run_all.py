"""Run the whole forecasting part in one go and print the results.

    python run_all.py                 quick: train the two final models (Ridge, LSTM) on all six operating points
                                      with the stored settings, print all results, update the dashboard data
                                      (about 10-15 min)
    python run_all.py --full          first repeat the whole hyperparameter search (several hours; settings that
                                      are already stored in results/tuning are reused)
    python run_all.py --full --fresh  as --full, but start the search from scratch (old results are moved to
                                      results/old_<date-time>/)
Run it from this folder (forecasting/). The dashboard reads ../data/detection_view.json.
"""
import json, shutil, subprocess, sys, time
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
PY = sys.executable


def run(*args):
    print(f"\n>>> python {' '.join(args)}", flush=True)
    t = time.time()
    subprocess.run([PY, *args], cwd=HERE, check=True)
    print(f"    done in {(time.time() - t) / 60:.1f} min", flush=True)


def full_search():
    run("tune_ridge.py")
    run("tune_lstm.py", "0", "1")                       # round 1: 42 settings
    run("tune_lstm_stage2.py", "0", "1")                # round 2: longer training, two learning rates
    run("tune_lstm_l1.py", "OP31", "OP10", "OP17")      # round 3: absolute-error loss
    run("tune_lstm_l1.py", "OP18", "OP22", "OP29")
    run("tune_extra.py", "ens")                         # 5-run LSTM average (five OPs)
    run("tune_compare.py", "ens31")                     # ... and OP31
    for exp in ("mlp", "mlp2", "tcn", "lstmlin"):       # the other candidate models
        run("tune_compare.py", exp)
    run("rank_and_test.py", "--test")                   # ranking by validation MAE, test results of all candidates


def summary():
    d = json.load(open(HERE / "results/final/detection_view_full.json"))
    test = pd.read_csv(HERE / "results/final/test_results.csv")
    pers = test[(test.model == "Persistence") & (test.seed == 0)].set_index("OP").MAE
    ops, models, S = list(d["ops"]), d["models"], d["sensors"]
    pd.set_option("display.width", 200)

    print("\n" + "=" * 100 + "\nSETTINGS (one per model, used for all six operating points)")
    for m, c in d["configs"].items():
        print(f"  {m}: {c}")

    rows = []
    for op in ops:
        o = d["ops"][op]
        for m in models:
            mm = o["models"][m]
            ev = [e for e in mm["event_results"] if e["segments"] > 0]
            rows.append({"OP": op, "model": m, "MAE": mm["mae_scaled"], "RMSE": mm["rmse_scaled"],
                         "precision": mm["precision"], "recall": mm["recall"], "F1": mm["F1"],
                         "events found": f"{sum(e['detected'] for e in ev)}/{len(ev)}",
                         "first detection (s)": ", ".join(f"{e['event']}: {e['delay_s']}" if e["detected"] else f"{e['event']}: missed" for e in ev)})
        rows.append({"OP": op, "model": "last value repeated", "MAE": round(float(pers[op]), 4)})
        rows.append({"OP": op, "model": "flag every segment", "F1": o["flag_all_F1"]})
    t = pd.DataFrame(rows)
    print("\nRESULTS PER OPERATING POINT")
    print("MAE and RMSE: normal test windows, scaled by each sensor's spread, mean over the 11 sensors.")
    print("Precision, recall, F1: anomalous run, ground truth = transient events.\n")
    print(t.fillna("").to_string(index=False))

    print("\nAVERAGE OVER THE SIX OPERATING POINTS")
    avg = t[t.model.isin(models)].groupby("model")[["MAE", "RMSE", "precision", "recall", "F1"]].mean().round(3)
    avg.loc["last value repeated", "MAE"] = round(float(pers.mean()), 3)
    avg.loc["flag every segment", "F1"] = round(float(np.mean([d["ops"][op]["flag_all_F1"] for op in ops])), 3)
    print(avg.fillna("").to_string())

    print("\nMAE PER SENSOR IN ORIGINAL UNITS (normal test, mean over the six operating points)")
    per = pd.DataFrame({m: {s: np.mean([d["ops"][op]["models"][m]["mae"][s] for op in ops]) for s in S} for m in models})
    print(per.round(4).to_string())
    print("\nRMSE PER SENSOR IN ORIGINAL UNITS (normal test, mean over the six operating points)")
    per = pd.DataFrame({m: {s: np.mean([d["ops"][op]["models"][m]["rmse"][s] for op in ops]) for s in S} for m in models})
    print(per.round(4).to_string())
    print("\nPer operating point and sensor (MAE, RMSE, thresholds): results/final/detection_view_full.json and test_per_sensor.csv")


if __name__ == "__main__":
    t0 = time.time()
    if "--full" in sys.argv:
        if "--fresh" in sys.argv:
            old = HERE / "results" / f"old_{datetime.now():%Y%m%d_%H%M}"
            old.mkdir(parents=True)
            shutil.move(str(HERE / "results/tuning"), str(old / "tuning"))
            for f in ("validation_ranking.csv", "best_configs.json", "test_results.csv", "test_per_sensor.csv"):
                if (HERE / "results/final" / f).exists():
                    shutil.move(str(HERE / "results/final" / f), str(old / f))
            (HERE / "results/tuning").mkdir()
            print(f"old results moved to {old}")
        full_search()
    run("export_dashboard.py")                          # final Ridge and LSTM on all six OPs
    run("slim_for_dashboard.py")                        # -> ../data/detection_view.json for the dashboard
    summary()
    print(f"\nTotal time {(time.time() - t0) / 60:.1f} min. Start the dashboard from the main folder: streamlit run app.py")
