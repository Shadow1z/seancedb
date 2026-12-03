# SéanceDB — Victorian Ouija × WebAssembly SQLite Workbench

![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)
![Kiroween 2026: Frankenstein](https://img.shields.io/badge/Kiroween%202026-Frankenstein-8b0000)
![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![sql.js](https://img.shields.io/badge/sql.js-WebAssembly%20SQLite-d4af37)

**Live App URL:** https://seancedb.onrender.com

SéanceDB is a browser SQL playground. You load a CSV (or the bundled `haunted_lab.csv`), write SQLite queries, and a Victorian Ouija board answers. A planchette slides across an SVG board and spells out the diagnosis of your query, with a YES, NO or GOODBYE verdict.

> The Render free tier sleeps when idle. The first request after a pause can take about a minute.

## The Frankenstein architecture

Four unrelated pieces are stitched into one app.

| Part | Where | What it does |
| --- | --- | --- |
| In-browser SQLite | `static/app.js` + `sql.js` 1.11.0 (WebAssembly, loaded from cdnjs) | Runs every query on the client. Your data never reaches the server for execution. |
| Deterministic Python engine | `src/engine.py` | Pure functions for CSV schema inference, SQL static risk and syntax diagnostics, and Ouija board pathfinding. |
| SVG planchette kinematics | `static/index.html`, `static/app.js`, `static/style.css` | Animates the planchette between board waypoints with `requestAnimationFrame`. |
| Procedural audio | `static/app.js` (Web Audio API) | Synthesizes all sound effects at runtime. No audio files and no copyrighted assets. |

FastAPI (`main.py`) serves the static frontend and exposes the engine:

| Endpoint | Purpose |
| --- | --- |
| `GET /` | Serves the UI |
| `GET /api/health` | Health check |
| `GET /api/sample-dataset` | Returns the bundled sample CSV |
| `POST /api/parse-csv` | Parses a CSV and infers column names and types |
| `POST /api/diagnose` | Statically analyzes SQL and returns the planchette path |

### Engine functions (`src/engine.py`)

- `parse_csv_content` and `infer_csv_schema` sanitize column names to valid identifiers and infer `INTEGER`, `REAL` or `TEXT`.
- `analyze_sql_query` returns a risk level (`SAFE`, `CAUTION`, `FORBIDDEN`), a verdict (`YES`, `NO`, `GOODBYE`) and a list of issues. It flags empty queries, stacked statements, unbalanced quotes or parentheses, over-long queries, and destructive keywords (`DROP`, `TRUNCATE`, `ALTER`, `ATTACH`).
- `text_to_board_path` turns a message into board coordinates, always within `[0.0, 100.0]`.

### Design rules

- No external LLM APIs, cloud database credentials or copyrighted audio.
- Table cells are rendered with `textContent`, never `innerHTML`, so CSV content cannot inject markup.
- Palette: `#0d0a08`, `#1a1410`, `#d4af37`, `#f3e7d3` (mahogany, brass, parchment).

## How Kiro built it: the `.kiro/` workflow

| Path | Role |
| --- | --- |
| `.kiro/steering/standards.md` | Always-on project rules: architecture, zero paid dependencies, pure-function engine, UI and SVG standards, and spec-driven discipline. Kiro applies them to every task. |
| `.kiro/specs/seancedb-core/` | Spec-driven development. `requirements.md` holds EARS acceptance criteria (`WHEN ... THE system SHALL ...`). `design.md` holds the design. `tasks.md` is the ordered implementation plan, and its checkboxes were ticked as each task finished. |
| `.kiro/hooks/pbt-on-save.json` | A `PostFileSave` hook. Saving `src/engine.py` runs `pytest tests/test_properties.py -v` automatically, so a regression shows up immediately. |
| `.kiro/settings/mcp.json` | Registers the `seancedb-sqlite` MCP server (`mcp-server-sqlite`) on `data/dev_seance.db`. Kiro can list tables, describe schemas and run read queries while developing. Read-only tools are auto-approved. The paths in this file are absolute and specific to the author's machine, so edit them to use it locally. |
| `tests/test_properties.py` | Hypothesis property-based tests for the engine. |

### Properties verified

- Schema inference keeps the source column count and only emits valid types.
- CSV parsing preserves the row count.
- Planchette coordinates stay inside the board bounds for any input text, including arbitrary Unicode.
- Destructive SQL keywords are always classified `FORBIDDEN`.

## Local quick start

```bash
# 1. Install dependencies (Python 3.11+, ideally in a virtual environment)
pip install -r requirements.txt

# 2. Run the property-based tests
pytest tests/test_properties.py -v

# 3. Start the app with auto-reload, then open http://127.0.0.1:8000
uvicorn main:app --reload
```

## Deployment

`render.yaml` defines a free Render Python web service:

- Build: `pip install -r requirements.txt`
- Start: `uvicorn main:app --host 0.0.0.0 --port $PORT`
- Python: `3.11.9`

Create a new Blueprint on Render from this repository and it picks the file up. The browser loads `sql.js` from cdnjs, so the client needs internet access.

## Project layout

```
main.py                 FastAPI app and routes
src/engine.py           Pure deterministic engine
static/                 index.html, style.css, app.js
data/haunted_lab.csv    Sample dataset
tests/                  Hypothesis property tests
.kiro/                  Steering, specs, hooks, MCP config
render.yaml             Render deployment
```

## License

MIT. See [LICENSE](LICENSE).
