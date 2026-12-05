"""Configurazione centralizzata per generazione e archivio rassegna."""

from __future__ import annotations

import os
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT_DIR = Path(__file__).resolve().parent.parent
PROMPTS_DIR = ROOT_DIR / "prompts"
DOCS_DIR = ROOT_DIR / "docs"
DATA_DIR = DOCS_DIR / "data"
DAILY_DIR = DATA_DIR / "daily"
WEEKLY_DIR = DATA_DIR / "weekly"
INDEX_PATH = DATA_DIR / "index.json"

ROME_TZ = ZoneInfo("Europe/Rome")

DEFAULT_DAILY_MODEL = os.environ.get("GEMINI_MODEL_DAILY", "gemini-3.5-flash-lite")
DEFAULT_WEEKLY_MODEL = os.environ.get("GEMINI_MODEL_WEEKLY", "gemini-3.5-flash-lite")

MONTHS_IT = {
    1: "gennaio",
    2: "febbraio",
    3: "marzo",
    4: "aprile",
    5: "maggio",
    6: "giugno",
    7: "luglio",
    8: "agosto",
    9: "settembre",
    10: "ottobre",
    11: "novembre",
    12: "dicembre",
}

MONTHS_EN = {
    1: "January",
    2: "February",
    3: "March",
    4: "April",
    5: "May",
    6: "June",
    7: "July",
    8: "August",
    9: "September",
    10: "October",
    11: "November",
    12: "December",
}
