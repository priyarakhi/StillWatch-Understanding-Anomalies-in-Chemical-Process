# How to run everything (Mac, VS Code)

Two parts:
1. **Forecasting models** (`forecasting/`): trains Ridge and LSTM on the six operating points, prints all results and
   writes the data for the dashboard (`data/detection_view.json`).
2. **Dashboard** (`app.py`): StillWatch with both views, *Sensor responses* and *Model detection*.

The dashboard works on its own with the stored results. Step 4 is only needed to reproduce the results.

## 1. Open the folder

Unzip, then in VS Code: **File → Open Folder…** → choose `understanding-anomalies-in-chemical-process`.
Open a terminal: **Terminal → New Terminal**.

## 2. Create a virtual environment (first time only)

```bash
python3 -m venv .venv
source .venv/bin/activate
```

The terminal line now starts with `(.venv)`. In VS Code also pick it once:
**Cmd+Shift+P → "Python: Select Interpreter" → the one with `.venv`**.

## 3. Install the packages (first time only)

```bash
pip install -r requirements.txt               # dashboard
pip install -r forecasting/requirements.txt   # models (adds scikit-learn and PyTorch, a few minutes)
```

## 4. Run the models and print the results

```bash
cd forecasting
python run_all.py
cd ..
```

This trains the final Ridge and LSTM on all six operating points with the stored settings (about 3–15 min, depending
on the computer), prints the results in the terminal and updates `data/detection_view.json`.

What you should see at the end (averages over the six operating points):

| | MAE | RMSE | precision | recall | F1 |
|---|---|---|---|---|---|
| Ridge | 0.394 | 0.640 | 0.237 | 0.685 | 0.336 |
| LSTM | 0.386 | 0.649 | 0.229 | 0.890 | 0.344 |
| last value repeated | 0.486 | | | | |
| flag every segment | | | | | 0.293 |

Ridge gives exactly these numbers on every computer. The LSTM can differ slightly on another computer or PyTorch
version (different floating-point arithmetic); the conclusions stay the same.

Optional: `python run_all.py --full` repeats the whole hyperparameter search first (several hours; settings already
stored in `forecasting/results/tuning/` are reused). `python run_all.py --full --fresh` starts the search from scratch.

## 5. Start the dashboard

From the main folder (not `forecasting/`):

```bash
streamlit run app.py
```

The browser opens at http://localhost:8501. Click **Model detection** next to the title for the new view.
Stop the dashboard with **Ctrl+C** in the terminal.

## Next time

```bash
source .venv/bin/activate
streamlit run app.py
```

## If something goes wrong

| Message | Fix |
|---|---|
| `No module named ...` | the environment is not active: `source .venv/bin/activate`, or select the `.venv` interpreter (step 2) |
| `command not found: streamlit` | same as above, or use `python -m streamlit run app.py` |
| `FileNotFoundError` in `run_all.py` | run it from inside `forecasting/` (`cd forecasting`) |
| The dashboard shows only *Sensor responses* | `data/detection_view.json` is missing: run step 4 |
| Port 8501 already in use | `streamlit run app.py --server.port 8502` |
