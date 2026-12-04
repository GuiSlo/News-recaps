"""Ricostruisce docs/data/index.json dall'archivio storico in docs/data/daily e weekly."""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

from scripts.config import DAILY_DIR, INDEX_PATH, ROME_TZ, WEEKLY_DIR


def _collect_editions(directory: Path, mode: str) -> list[dict]:
    if not directory.exists():
        return []

    editions: list[dict] = []
    for path in sorted(directory.glob("*.json"), reverse=True):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue

        item_count = (
            len(payload.get("events", []))
            if mode == "daily"
            else len(payload.get("dossiers", []))
        )
        entry = {
            "date": payload.get("date", path.stem),
            "path": f"data/{mode}/{path.name}",
            "summary": payload.get("edition_summary", ""),
            "count": item_count,
        }
        if mode == "weekly":
            entry["week_start"] = payload.get("week_start")
            audit = payload.get("sources_audit") or {}
            entry["sources_score"] = audit.get("score")
        editions.append(entry)

    editions.sort(key=lambda item: item["date"], reverse=True)
    return editions


def build_index() -> dict:
    """Scansiona le edizioni esistenti e aggiorna docs/data/index.json."""
    DAILY_DIR.mkdir(parents=True, exist_ok=True)
    WEEKLY_DIR.mkdir(parents=True, exist_ok=True)

    daily = _collect_editions(DAILY_DIR, "daily")
    weekly = _collect_editions(WEEKLY_DIR, "weekly")

    index_payload = {
        "updated_at": datetime.now(ROME_TZ).isoformat(timespec="seconds"),
        "latest_daily": daily[0]["date"] if daily else None,
        "latest_weekly": weekly[0]["date"] if weekly else None,
        "daily": daily,
        "weekly": weekly,
    }

    INDEX_PATH.parent.mkdir(parents=True, exist_ok=True)
    INDEX_PATH.write_text(
        json.dumps(index_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return index_payload


if __name__ == "__main__":
    result = build_index()
    print(
        f"Indice aggiornato: {len(result['daily'])} quotidiane, "
        f"{len(result['weekly'])} domenicali."
    )
