# Forecast-based anomaly detection (Ridge and LSTM)

Two forecasting models read the last 180 s of the 11 sensors and forecast the next 30 s. They are trained on the normal
run of each operating point. A 30 s segment of the anomalous run is flagged when the forecast error of any sensor exceeds
its threshold (99.9th percentile of the errors on the normal test windows). The shared pipeline is `task2_starter.py`
(unchanged); `common.py` adds the decisions below.

The dashboard only reads the stored results in `../data/detection_view.json`; nothing here runs when the page loads.

## Decisions

| Topic | Decision |
|---|---|
| Ground truth | A segment is anomalous if its last reading lies inside an annotation of category *transient*. Recurrent and permanent anomalies and annotations without a category are not scored. Intervals whose end precedes their start are left out (all three belong to recurrent anomalies: OP17 A005, OP18 A004). |
| OP18 normal run | The 38-minute straight-line stretch (10:59:01–11:36:54) is excluded: every 210-s window touching it is dropped from training and normal test (225 of 292 training and 57 of 73 normal-test windows remain), and the scaler is fitted on the remaining training rows. The starter's window grid and every-5th-window split are kept. |
| Models | The same two model types for all six operating points, trained separately for each operating point, with one hyperparameter setting per model type. |
| Choosing settings | Blocked 4-fold cross-validation on the training windows of each operating point (7 windows dropped on each side of the validation block, because neighbouring 210-s windows overlap). Score = validation MAE (scaled units) averaged over the six operating points. The normal test windows are used only for MAE, RMSE and thresholds; the anomalous runs only for detection metrics. The final models are trained on all training windows. |

## Final settings

| Model | Setting |
|---|---|
| Ridge | alpha = 3000; full 180-s history at 1-s resolution, relative to the last reading, plus the last reading; predicts the change from the last reading |
| LSTM | 1 layer, 32 units; every 2nd second of the history (relative to the last reading, standardised); last reading added before the output layer; dropout 0.2; Adam, learning rate 0.003, weight decay 0.001; batch 32; absolute-error loss; 128 epochs; forecast = average of 5 networks (seeds 0–4) |

## Model comparison (validation MAE, scaled, mean over the six operating points)

| Model | Settings tried | Validation MAE |
|---|---|---|
| Ridge | 100 | 0.408 |
| LSTM, average of 5 runs | 61 | 0.412 |
| MLP | 48 | 0.417 |
| LSTM, single run | (same search) | 0.420 |
| TCN | 12 | 0.428 |
| LSTM with linear shortcut | 2 | 0.811 |
| Last value repeated (reference) | – | 0.488 |

**Edge check of the LSTM** (`tune_edge.py`): three chosen settings were at the edge of the searched range and were
each moved one step further. Single run, mean validation MAE: 32 units 0.4198 (chosen) · 16 units 0.4166 · 8 units
0.4155 · 4 units 0.4166 · 1-s history steps 0.4195 · learning rate 0.01 0.4189. For the model actually used, the average
of 5 runs, 8 units gives 0.4120 against 0.4116 for 32 units, so the chosen setting stays. Smaller networks forecast
slightly better on their own, but averaging five runs evens this out.

Full tables: `results/final/validation_ranking.csv`, test results for all candidates (5 seeds for the neural models):
`results/final/test_results.csv`, per sensor in original units: `results/final/test_per_sensor.csv`.

## Run everything

`python run_all.py` (quick: final models with the stored settings, prints all results, updates the dashboard data) or
`python run_all.py --full` (repeats the whole search first). Step-by-step guide: [`../HOW_TO_RUN.md`](../HOW_TO_RUN.md).

## Scripts (what run_all.py calls, in this order)

| Script | What it does | Time (2 CPU cores) |
|---|---|---|
| `tune_ridge.py` | Ridge grid: alpha × history step × relative target | ~5 min |
| `tune_lstm.py 0 2` and `tune_lstm.py 1 2` | LSTM round 1 (42 settings, up to 150 epochs), split over two processes | ~45 min |
| `tune_lstm_stage2.py 0 2` and `… 1 2` | LSTM round 2: best settings, up to 400 epochs, two learning rates | ~25 min |
| `tune_lstm_l1.py OP31 OP10 OP17` and `… OP18 OP22 OP29` | LSTM round 3: absolute-error loss | ~10 min |
| `tune_extra.py ens` | 5-run LSTM average | ~10 min |
| `tune_compare.py mlp`, `mlp2`, `tcn`, `lstmlin`, `ens31` | MLP, TCN and LSTM-with-shortcut searches | ~1.5 h |
| `tune_edge.py step1 h16 lr01 h8 h16long h4` | edge check of the LSTM settings (not needed for the final result) | ~15 min |
| `rank_and_test.py [--test]` | ranking by validation MAE; with `--test`, test results for all candidates | ~30 min |
| `export_dashboard.py`, then `slim_for_dashboard.py` | results of the two chosen models for the dashboard (`../data/detection_view.json`) | ~10 min |

Tuning results are cached in `results/tuning/`, so a script that is run again skips what is already done.

Requirements: `pip install -r requirements.txt` (adds scikit-learn and PyTorch to the dashboard's requirements).
