"""StillWatch: one-page dashboard of the annotated anomalies in the batch distillation dataset.

Run locally:   streamlit run app.py
The page fills the browser window and scales its text and charts to the screen size.
"""
import streamlit as st
import streamlit.components.v1 as components

from src.data_loader import default_data_dir
from src.page import html
from src.stillwatch import build

st.set_page_config(page_title="StillWatch", layout="wide", initial_sidebar_state="collapsed")
st.markdown("""<style>
  [data-testid="stHeader"], [data-testid="stToolbar"], #MainMenu, footer { display: none !important; }
  .block-container { padding: 0.4rem 0.8rem 0 0.8rem !important; max-width: 100% !important; }
  /* the dashboard fills the window; it scales itself to the screen size */
  iframe { height: calc(100vh - 0.9rem) !important; display: block; }
</style>""", unsafe_allow_html=True)


@st.cache_data(show_spinner="Loading the 13 recordings and analysing the 23 anomalies (once) ...")
def page() -> str:
    data_dir = default_data_dir()
    if not (data_dir / "OP10" / "measurements").is_dir():
        return ""
    return html(build(data_dir))


doc = page()
if not doc:
    st.error(f"The dataset was not found at `{default_data_dir()}`. Put the folder `batch_distillation_dataset` "
             "(with OP10 ... OP31 inside) next to app.py.")
    st.stop()

try:
    height = int(st.query_params.get("height", 1000))
except ValueError:
    height = 1000
components.html(doc, height=max(700, min(height, 1600)), scrolling=False)
