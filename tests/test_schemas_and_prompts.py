"""Unit test per prompt, estrazione JSON, indice archivio e struttura dati."""

from __future__ import annotations

import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

import scripts.build_index as build_index_mod
from scripts.config import DAILY_DIR
from scripts.generate_briefing import extract_json_object, render_prompt


class PromptAndPipelineTests(unittest.TestCase):
    def test_daily_prompt_substitutes_current_month_and_dates(self) -> None:
        rendered = render_prompt("daily", date(2026, 12, 4))
        self.assertIn("04/12/2026", rendered)
        self.assertIn("03/12/2026", rendered)
        self.assertIn("dicembre", rendered)
        self.assertNotIn("{today_ddmmyyyy}", rendered)
        self.assertNotIn("gennaio", rendered)

    def test_weekly_prompt_substitutes_7_day_window(self) -> None:
        rendered = render_prompt("weekly", date(2026, 12, 6))
        self.assertIn("30/11/2026 – 06/12/2026", rendered)
        self.assertNotIn("{week_start_ddmmyyyy}", rendered)

    def test_extract_json_from_fenced_block(self) -> None:
        sample = 'Ecco i risultati:\n```json\n{"date": "2026-12-04", "ok": true}\n```\nFine.'
        parsed = extract_json_object(sample)
        self.assertEqual(parsed["date"], "2026-12-04")
        self.assertTrue(parsed["ok"])

    def test_initial_daily_edition_schema_and_sources(self) -> None:
        edition_path = DAILY_DIR / "2026-12-04.json"
        self.assertTrue(edition_path.exists())
        payload = json.loads(edition_path.read_text(encoding="utf-8"))
        self.assertEqual(payload["date"], "2026-12-04")
        self.assertIn("04/12/2026", payload["confirmed_date_banner"])
        events = payload["events"]
        self.assertGreaterEqual(len(events), 5)
        self.assertLessEqual(len(events), 6)
        for ev in events:
            self.assertGreaterEqual(len(ev["sources"]), 2)
            distinct_names = {s["name"].strip().lower() for s in ev["sources"]}
            self.assertGreaterEqual(len(distinct_names), 2)
            self.assertIn("lat", ev["location"])
            self.assertIn("lng", ev["location"])

    def test_build_index_lists_editions(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            with (
                mock.patch.object(build_index_mod, "INDEX_PATH", tmp_dir / "index.json"),
                mock.patch.object(build_index_mod, "DOCS_DIR", tmp_dir),
            ):
                idx = build_index_mod.build_index()
        self.assertGreaterEqual(len(idx["daily"]), 1)
        self.assertEqual(idx["latest_daily"], idx["daily"][0]["date"])
        dates = {item["date"] for item in idx["daily"]}
        self.assertIn("2026-12-04", dates)


if __name__ == "__main__":
    unittest.main()
