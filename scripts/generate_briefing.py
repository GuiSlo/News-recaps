"""Genera la rassegna quotidiana o domenicale tramite Gemini API + Google Search Grounding."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

from scripts.build_index import build_index
from scripts.config import (
    DAILY_DIR,
    DEFAULT_DAILY_MODEL,
    DEFAULT_WEEKLY_MODEL,
    MONTHS_EN,
    MONTHS_IT,
    PROMPTS_DIR,
    ROME_TZ,
    WEEKLY_DIR,
)


def _format_dates(target_date: date) -> dict[str, str]:
    yesterday = target_date - timedelta(days=1)
    week_start = target_date - timedelta(days=6)
    return {
        "iso_today": target_date.isoformat(),
        "iso_yesterday": yesterday.isoformat(),
        "iso_week_start": week_start.isoformat(),
        "today_ddmmyyyy": target_date.strftime("%d/%m/%Y"),
        "yesterday_ddmmyyyy": yesterday.strftime("%d/%m/%Y"),
        "week_start_ddmmyyyy": week_start.strftime("%d/%m/%Y"),
        "today_dd": target_date.strftime("%d"),
        "yesterday_dd": yesterday.strftime("%d"),
        "current_year": str(target_date.year),
        "prev_year": str(target_date.year - 1),
        "month_it": MONTHS_IT[target_date.month],
        "today_en": f"{MONTHS_EN[target_date.month]} {target_date.day}, {target_date.year}",
        "yesterday_en": f"{MONTHS_EN[yesterday.month]} {yesterday.day}, {yesterday.year}",
    }


def render_prompt(mode: str, target_date: date) -> str:
    """Compila il prompt template sostituendo i segnaposto temporali dinamici."""
    template_name = "daily_system.md" if mode == "daily" else "weekly_system.md"
    template = (PROMPTS_DIR / template_name).read_text(encoding="utf-8")
    values = _format_dates(target_date)
    for key, val in values.items():
        template = template.replace(f"{{{key}}}", val)
    return template


def extract_json_object(raw_text: str) -> dict:
    """Estrae un oggetto JSON valido anche se racchiuso in fence markdown."""
    text = raw_text.strip()
    fenced = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, flags=re.DOTALL)
    if fenced:
        text = fenced.group(1).strip()
    else:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            text = text[start : end + 1]
    return json.loads(text)


def extract_grounding_sources(response: object) -> list[dict[str, str]]:
    """Estrae titoli e URL reali dai metadati di Google Search Grounding."""
    sources: list[dict[str, str]] = []
    candidates = getattr(response, "candidates", None) or []
    if not candidates:
        return sources
    metadata = getattr(candidates[0], "grounding_metadata", None)
    if not metadata:
        return sources
    chunks = getattr(metadata, "grounding_chunks", None) or []
    for chunk in chunks:
        web = getattr(chunk, "web", None)
        if not web:
            continue
        uri = getattr(web, "uri", None)
        title = getattr(web, "title", None) or "Fonte web"
        if uri:
            sources.append({"title": title, "url": uri})
    return sources


def _list_generate_models(client: object) -> list[str]:
    """Elenca i model ID testuali validi che supportano generateContent per questa API key."""
    names: list[str] = []
    excluded = ("image", "nano-banana", "tts", "audio", "robotics", "computer-use")
    try:
        for m in client.models.list():
            actions = getattr(m, "supported_actions", None) or []
            if "generateContent" in actions or not actions:
                name = getattr(m, "name", "")
                if name.startswith("models/"):
                    name = name.removeprefix("models/")
                if name and "gemini" in name and not any(bad in name for bad in excluded):
                    names.append(name)
    except Exception:  # noqa: BLE001
        pass
    return names


def _call_gemini(prompt: str, model_name: str, api_key: str) -> tuple[str, list[dict[str, str]]]:
    from google import genai
    from google.genai import errors, types

    client = genai.Client(api_key=api_key)
    preferred_order = [
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-2.5-flash-lite",
        "gemini-2.5-pro",
    ]
    available = _list_generate_models(client)
    candidates: list[str] = [model_name]
    for pref in preferred_order:
        if (not available or pref in available) and pref not in candidates:
            candidates.append(pref)
    for fallback in available:
        if fallback not in candidates and any(k in fallback for k in ("flash", "pro")):
            candidates.append(fallback)

    last_exc: Exception | None = None
    for idx, candidate in enumerate(candidates[:8]):
        try:
            if idx > 0:
                print(f"Provo modello alternativo: {candidate}...")
            response = client.models.generate_content(
                model=candidate,
                contents=prompt,
                config=types.GenerateContentConfig(
                    tools=[types.Tool(google_search=types.GoogleSearch())],
                    temperature=0.2,
                ),
            )
            text = response.text or ""
            grounding = extract_grounding_sources(response)
            return text, grounding
        except errors.ClientError as exc:
            last_exc = exc
            if exc.code in {400, 404, 429}:
                print(
                    f"Modello '{candidate}' non utilizzabile ({exc.code}): {exc.message}",
                    file=sys.stderr,
                )
                continue
            raise

    available_preview = ", ".join(available[:12]) if available else "nessuno rilevato"
    raise RuntimeError(
        f"Nessun modello Gemini ha risposto con successo (ultimo errore: {last_exc}). "
        f"Model ID validi per questa chiave: {available_preview}. "
        "Verifica i limiti/fatturazione su https://ai.dev/rate-limit."
    ) from last_exc


def _validate_payload(mode: str, payload: dict) -> dict:
    from scripts.schemas import DailyBriefing, WeeklyBriefing

    model_cls = DailyBriefing if mode == "daily" else WeeklyBriefing
    validated = model_cls.model_validate(payload)
    return validated.model_dump()


def _send_ntfy_notification(mode: str, target_date: date, summary: str) -> None:
    """Invia una notifica push opzionale via ntfy.sh se NTFY_TOPIC è configurato."""
    topic = os.environ.get("NTFY_TOPIC", "").strip()
    if not topic:
        return

    import urllib.request

    site_url = os.environ.get(
        "SITE_URL", "https://guislo.github.io/News-recaps/"
    ).strip()
    title = (
        f"Rassegna 24h ({target_date.strftime('%d/%m')})"
        if mode == "daily"
        else f"Dossier Domenicale ({target_date.strftime('%d/%m')})"
    )
    req = urllib.request.Request(
        f"https://ntfy.sh/{topic}",
        data=summary.encode("utf-8"),
        headers={
            "Title": title,
            "Click": f"{site_url}#{mode}/{target_date.isoformat()}",
            "Tags": "newspaper,earth_africa",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10):
            print(f"Notifica ntfy inviata sul topic '{topic}'.")
    except Exception as exc:  # noqa: BLE001
        print(f"Avviso: invio notifica ntfy fallito ({exc}).", file=sys.stderr)


def generate_briefing(
    mode: str,
    target_date: date,
    model_name: str,
    force: bool = False,
    dry_run: bool = False,
) -> Path | None:
    """Esegue la generazione completa, valida lo schema e salva in docs/data/."""
    out_dir = DAILY_DIR if mode == "daily" else WEEKLY_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{target_date.isoformat()}.json"

    if out_path.exists() and not force and not dry_run:
        print(f"Edizione già presente: {out_path}. Usa --force per rigenerare.")
        return out_path

    base_prompt = render_prompt(mode, target_date)
    if dry_run:
        print(base_prompt)
        return None

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "Variabile d'ambiente GEMINI_API_KEY mancante. "
            "Impostala nei GitHub Secrets o nella shell locale."
        )

    prompt = (
        base_prompt
        + "\n\nISTRUZIONE FINALE: Rispondi SOLO con l'oggetto JSON valido, "
        "senza alcun commento o testo aggiuntivo."
    )

    last_error: Exception | None = None
    for attempt in range(1, 4):
        print(f"[Tentativo {attempt}/3] Generazione {mode} per {target_date} con {model_name}...")
        raw_text, grounding = _call_gemini(prompt, model_name, api_key)
        try:
            payload = extract_json_object(raw_text)
            payload["generated_at"] = datetime.now(ROME_TZ).isoformat(timespec="seconds")
            payload["model"] = model_name
            validated = _validate_payload(mode, payload)
            out_path.write_text(
                json.dumps(validated, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            print(f"Salvata edizione valida in {out_path} (grounding chunks: {len(grounding)}).")
            build_index()
            _send_ntfy_notification(
                mode=mode,
                target_date=target_date,
                summary=validated.get("edition_summary", "Nuova rassegna disponibile."),
            )
            return out_path
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            print(f"Validazione fallita al tentativo {attempt}: {exc}", file=sys.stderr)
            prompt = (
                base_prompt
                + f"\n\nIl tentativo precedente ha prodotto un errore di validazione:\n{exc}\n"
                "Correggi rigorosamente il JSON rispettando tutti i campi richiesti, "
                "almeno 2 fonti distinte per ogni notizia con URL https validi e coordinate numeriche."
            )

    raise RuntimeError(f"Impossibile generare un'edizione valida dopo 3 tentativi: {last_error}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Genera rassegna stampa quotidiana o settimanale.")
    parser.add_argument("--mode", choices=["daily", "weekly"], required=True)
    parser.add_argument("--date", help="Data target YYYY-MM-DD (default: oggi Europe/Rome)")
    parser.add_argument("--model", help="Override del modello Gemini")
    parser.add_argument(
        "--min-rome-hour",
        "--target-rome-hour",
        dest="min_rome_hour",
        type=int,
        help="Esegue solo se l'ora corrente Europe/Rome >= valore (gestione ora legale/solare e ritardi cron).",
    )
    parser.add_argument("--force", action="store_true", help="Rigenera anche se già presente.")
    parser.add_argument("--dry-run", action="store_true", help="Stampa il prompt compilato ed esce.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    rome_now = datetime.now(ROME_TZ)

    if args.min_rome_hour is not None and not args.force and not args.dry_run:
        if rome_now.hour < args.min_rome_hour:
            print(
                f"Ora corrente Europe/Rome {rome_now.hour:02d}:{rome_now.minute:02d} < "
                f"minimo {args.min_rome_hour:02d}:00 (cambio ora legale/solare). Skip."
            )
            return 0

    target_date = date.fromisoformat(args.date) if args.date else rome_now.date()
    model_name = args.model or (
        DEFAULT_DAILY_MODEL if args.mode == "daily" else DEFAULT_WEEKLY_MODEL
    )

    generate_briefing(
        mode=args.mode,
        target_date=target_date,
        model_name=model_name,
        force=args.force,
        dry_run=args.dry_run,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
