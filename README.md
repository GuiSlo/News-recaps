# Cronaca & Geopolitica — Rassegna Quotidiana e Settimanale

Ambiente personale di rassegna stampa accessibile da **Mac, iPhone e iPad** (PWA su GitHub Pages), con **globo 3D interattivo (MapLibre GL JS)**, schede ultra-compatte con **box informativi extra** e pipeline automatica basata su **Gemini API + Google Search Grounding** (pronta per essere spostata in futuro su un **Mac Mini attivo 24/7**).

## Caratteristiche principali
- **Edizione Quotidiana (entro le 07:00 Europe/Rome)**: 5–6 eventi essenziali delle **ultime 24 ore** (1–2 Italia, 2–3 Esteri/Geopolitica, 1–2 notizie poco coperte dai media mainstream), con verifica temporale a 5 livelli, **almeno 2 fonti diverse** per notizia e zero sport/spettacolo/calcio.
- **Edizione Domenicale (entro le 08:30 Europe/Rome)**: 4 dossier geopolitici approfonditi degli **ultimi 7 giorni** con pregressi, orientamenti politici, profili dei personaggi chiave e **valutazione finale delle fonti (voto 1–10)**.
- **Globo 3D interattivo**: MapLibre GL JS in proiezione `globe` sincronizzato bidirezionalmente con le schede notizia.
- **Box Contesto & Dettagli**: espandibili al tap con luogo, personaggi, orientamenti politici, acronimi spiegati e pregressi.
- **Archivio Storico Completo**: selettore date per consultare tutte le edizioni quotidiane e domenicali passate.

## Struttura del progetto
```text
├── docs/                  # Web App / PWA statica pubblicata su GitHub Pages
│   ├── index.html
│   ├── manifest.webmanifest
│   ├── sw.js
│   ├── styles.css
│   ├── app.js
│   ├── globe.js
│   └── data/
│       ├── index.json     # Indice automatico di tutte le edizioni
│       ├── daily/         # JSON edizioni quotidiane (YYYY-MM-DD.json)
│       └── weekly/        # JSON edizioni domenicali (YYYY-MM-DD.json)
├── prompts/
│   ├── daily_system.md    # Prompt rielaborato rassegna 24h
│   └── weekly_system.md   # Prompt rielaborato rassegna domenicale 7 giorni
├── scripts/
│   ├── config.py
│   ├── schemas.py
│   ├── generate_briefing.py
│   ├── build_index.py
│   └── macmini_runner.sh  # Runner pronto per il futuro Mac Mini 24/7
└── .github/workflows/
    ├── daily-briefing.yml
    └── weekly-briefing.yml
```

## Setup rapido su GitHub (10 minuti)
1. **Crea una Gemini API Key**: vai su [Google AI Studio](https://aistudio.google.com/apikey) e genera una API key (ha un piano gratuito generoso sui modelli Flash; nota che l'abbonamento consumer *Google AI Pro* copre app/web Gemini e non sostituisce la chiave di AI Studio).
2. **Crea un repository pubblico su GitHub** e carica il contenuto di questa cartella (il sito usa `<meta name="robots" content="noindex, nofollow">` e non espone mai la tua API key).
3. **Aggiungi il Secret su GitHub**:
   - `Settings → Secrets and variables → Actions → New repository secret`
   - Nome: `GEMINI_API_KEY` | Valore: la tua chiave AI Studio.
   - *(Opzionale)* Variables: `GEMINI_MODEL_DAILY` e `GEMINI_MODEL_WEEKLY` se vuoi fissare un modello specifico (default: `gemini-2.5-flash` / fallback configurabile).
4. **Abilita i permessi di scrittura per Actions**:
   - `Settings → Actions → General → Workflow permissions → Read and write permissions`.
5. **Attiva GitHub Pages**:
   - `Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: main, Folder: /docs`.
6. **Apri l'URL di GitHub Pages su Safari** (Mac, iPhone, iPad) e su iOS/iPadOS usa **Condividi → Aggiungi alla schermata Home** per installarla come app!

### Trigger mattutino puntuale al minuto (opzionale, gratis con cron-job.org)
I `schedule` gratuiti di GitHub Actions possono subire ritardi di coda. Per avere la rassegna **puntualmente alle 06:20** (e domenica alle **07:55** `Europe/Rome`):
1. Crea un **Fine-grained Personal Access Token** su GitHub (`Settings → Developer settings → Personal access tokens`) limitato solo al repo `News-recaps` con permesso **Actions: Read and write**.
2. Su [cron-job.org](https://cron-job.org) (gratuito, fuso `Europe/Rome` con ora legale automatica) imposta un `POST` verso:
   - Quotidiana (`06:20`): `https://api.github.com/repos/GuiSlo/News-recaps/actions/workflows/daily-briefing.yml/dispatches`
   - Domenicale (`07:55`): `https://api.github.com/repos/GuiSlo/News-recaps/actions/workflows/weekly-briefing.yml/dispatches`
   - Header: `Authorization: Bearer <TOKEN>`, `Accept: application/vnd.github+json`, `Content-Type: application/json`
   - Body: `{"ref":"main","inputs":{"force":"false"}}`

## Esecuzione locale e futura migrazione al Mac Mini
### Anteprima locale immediata
```bash
python3 -m http.server --directory docs 8080
```
Poi apri `http://localhost:8080` in Safari/Chrome.

### Generazione manuale / locale
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export GEMINI_API_KEY="la-tua-chiave"
python3 -m scripts.generate_briefing --mode daily
```

### Migrazione futura sul Mac Mini 24/7
Lo script `scripts/generate_briefing.py` è completamente indipendente da GitHub Actions. Sul futuro Mac Mini ti basterà schedulare `scripts/macmini_runner.sh` via `launchd` (o cron): potrai continuare a usare Gemini API oppure sostituire il provider in `generate_briefing.py` con un modello locale (es. Ollama/MLX) + motore di ricerca locale (es. SearXNG) mantenendo intatti prompt, schemi JSON e interfaccia PWA.
