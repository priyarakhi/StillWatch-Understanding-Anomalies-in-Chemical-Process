# StillWatch – Understanding Anomalies in Chemical Processes

One-page interactive dashboard of the annotated anomalies in a laboratory batch distillation
(butan-1-ol, propan-2-ol and water), and of how well two forecasting models detect them. Visual Analytics project.

**Live app:** [https://batch-distillation-overview.streamlit.app/](https://stillwatch.streamlit.app/)

## What the page shows

| Part | Content |
|---|---|
| Header | Dataset facts: 6 operating points (299–699 mbar), 13 recordings (7 normal, 6 anomalous), 29.2 h at 1 row per second, 11 sensors, 23 annotated anomalies. (?) icons open the details. |
| **A · Recordings and annotated anomalies** | Every recording per operating point with its anomalies, the disturbance times (▼), leaking-valve spikes and entries without a documented disturbance. Two views: by recording time, or aligned at the disturbance start (shows how long the marked period continues after the disturbance ended). |
| **B · Response fingerprints** | For the 15 analysed anomalies and the 11 sensors: how each sensor deviates from its own level before onset (−5 to +15 min). coral = above, blue = below, grey = no response, navy frame = annotated response (sensor listed in the annotation file), colour without frame = additional response. Bars on top: how often each sensor responds and whether it comes back to normal; the small square in each responding cell shows that cell's recovery in the same colours. Columns: temperatures from the bottom of the plant to the top, then pressures and flows. Clicking a cell makes C large and B narrow (A stays visible); **⛶ full page** shows only C, with previous/next; Esc goes back one step. |
| **C · Detail** | The selected anomaly and sensor: affected sensors in order of reaction, the real curve with the disturbance, the marked period, the level before ± tolerance and the normal run's range; or the whole recording next to the normal run. Facts from the annotation file. |

Everything is linked: clicking an anomaly in A, a cell or row in B, or a sensor tile in C updates all three parts.
Clicking an operating point in A highlights it in A and B.

### Second view: model detection

The switch next to the title changes between **Sensor responses** (A–C above) and **Model detection** (D–F).
Two forecasting models (Ridge and LSTM) forecast the next 30 s from the last 180 s; a 30 s segment is flagged when the
forecast error of any sensor exceeds its threshold. Training, settings and results: [`forecasting/`](forecasting/README.md).

| Part | Content |
|---|---|
| Header | Both models: forecast MAE on the normal test windows, detection F1, events found, with the references "last value repeated" and "flag every segment". |
| **D · Detection timeline** | One operating point: a sensor curve with the normal run's range, the annotated transient events (scored) and other annotations (hatched, not scored), and one lane per model with a dot at the last reading of every flagged segment: inside the event, first detection (ringed), continues after event (○), potential false detection (×); missed events are marked. Clicking an event opens its sensor responses in A–C. |
| **E · Scores by operating point** | F1, forecast MAE or events found for both models on every operating point, with the reference as a black tick. Clicking an operating point selects it in D. |
| **F · Segment** | The selected segment: forecast error / threshold for every sensor and both models, and the measured curve with both 30 s forecasts. ← → step through the flagged segments. |

When switching from A–C, D opens at the selected anomaly's operating point and event.

## Run locally

Step-by-step guide for both parts (dashboard and models): [`HOW_TO_RUN.md`](HOW_TO_RUN.md).

```bash
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
streamlit run app.py
```

The page fills the browser window and scales text and charts to the screen (larger on a big monitor or projector).
If it ever does not fill the window, add `?height=900` (any number of pixels) to the address.

## Project structure

```
app.py                       Streamlit entry point (one page)
src/data_loader.py           finds and reads the CSV and YAML files
src/annotations.py           turns the YAML annotation files into tables (one row per anomaly)
src/analysis.py              helpers (measurement step, straight-line / filled stretches)
src/q1.py                    response test: which sensors change, how, and do they recover
src/stillwatch.py            all numbers, curves and texts of the page (one JSON payload)
src/detection.py             reads the stored model results for the detection view
src/page.py                  puts CSS, data and script into one HTML document
src/assets/stillwatch.js     drawing and interaction (plain SVG, no external libraries)
src/assets/stillwatch.css    layout and styles
tools/false_alarm_check.py   reproduces the false-alarm check (5 % in normal runs)
data/detection_view.json     stored results of the two forecasting models (made by forecasting/)
forecasting/                 training, tuning and evaluation of the forecasting models (see its README; run_all.py runs everything)
HOW_TO_RUN.md                step-by-step guide (Mac, VS Code)
batch_distillation_dataset/  the dataset (13 CSV, 6 YAML, README)
DATASET_GUIDE.md             notes on the dataset
```

## Method (response test, `src/q1.py`)

* **Onset** = start of the documented disturbance (no documented disturbance: start of the marked period).
* **Level before** = the sensor's level in the 5 minutes before onset; if the batch drifts clearly, a straight line
  fitted to the 10 minutes before onset.
* **Tolerance** = the larger of 4 × the robust noise in the 5 minutes before and 3 × the measurement step.
* **Response** = the 15-s rolling median stays outside the tolerance for at least 30 s and gets there quickly.
* **Back to normal** = within the tolerance for at least 60 s, at the latest 10 minutes after the marked period.
* 17 cells were checked against the plots and corrected by eye; each correction has a written reason (✎ on the page).
* **Not analysed (8 of 23):** three leaking sample valves (spikes over almost the whole run, no calm period before),
  OP29 A003 (10 s at the very end of the recording), OP29 A004–A007 (only in heater temperatures outside the 11 sensors).
* **False-alarm check:** the same automatic test on the normal runs finds a response in 5 % of checks
  (480 of 8,965), against 51 % during the anomalies (84 of 165). Reproduce with `python tools/false_alarm_check.py`.

## Data source

Only the files provided for the project are used. Arweiler, J., Jungjohann, I., Muraleedharan, A. et al.
*Batch Distillation Data for Developing Machine Learning Anomaly Detection Methods.* Sci Data 13, 513 (2026).
Full dataset: https://doi.org/10.5281/zenodo.17395544

## References (design)

* Shneiderman, B. (1996). The eyes have it: a task by data type taxonomy for information visualizations.
  *Proc. IEEE Symposium on Visual Languages*, 336–343. – overview first, details on demand (A/B → C, enlarge view).
* Wang, T. D., Plaisant, C., Quinn, A. J., Stanchak, R., Murphy, S., Shneiderman, B. (2008). Aligning temporal data
  by sentinel events: discovering patterns in electronic health records. *Proc. CHI 2008*, 457–466.
  https://doi.org/10.1145/1357054.1357129 – aligning events at a reference event (A, "aligned at disturbance").
* Tufte, E. R. (1990). *Envisioning Information.* Graphics Press. – small multiples (B).
* Tufte, E. R. (2006). *Beautiful Evidence.* Graphics Press. – sparklines (B).
* Machado, G. M., Oliveira, M. M., Fernandes, L. A. F. (2009). A physiologically-based model for simulation of
  color vision deficiency. *IEEE TVCG* 15(6), 1291–1298. – used to check the colours for colour-blind viewers.
