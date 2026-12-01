# Design Document

## Overview

SéanceDB is a browser-based occult-themed SQL playground. A FastAPI backend (`main.py` + `src/engine.py`) exposes three REST endpoints for CSV parsing, SQL linting, and sample data retrieval. All SQL execution runs client-side via a WebAssembly SQLite engine (`sql.js`). Diagnostic results are narrated through a Planchette SVG that animates across Ouija board coordinates and synthesizes audio via the Web Audio API. The backend core is intentionally a set of pure, deterministic Python functions so that property-based tests can verify them without I/O.

## Architecture

```mermaid
graph TD
    Browser["Browser_Client (static/)"]
    API["FastAPI (main.py)"]
    Engine["Engine (src/engine.py)"]
    WASM["WASM_SQLite (sql.js)"]
    Data["data/ (sample CSV)"]

    Browser -->|"POST /api/parse-csv"| API
    Browser -->|"POST /api/diagnose"| API
    Browser -->|"GET /api/sample-dataset"| API
    API --> Engine
    API --> Data
    Browser --> WASM
```

**Backend endpoints:**

| Endpoint | Method | Calls | Returns |
|---|---|---|---|
| `/api/parse-csv` | POST | `parse_csv_content()`, `infer_csv_schema()` | column names, inferred types, row count |
| `/api/diagnose` | POST | `analyze_sql_query()`, `text_to_board_path()` | risk level, verdict, board waypoints |
| `/api/sample-dataset` | GET | — | Haunted University Server Room CSV file |

**Frontend files:**

| File | Role |
|---|---|
| `static/index.html` | Single-page UI shell |
| `static/app.js` | sql.js loader, CSV upload, SQL execution, planchette animation, Web Audio synthesis |
| `static/style.css` | Occult visual theme |

## Components and Interfaces

### Engine (`src/engine.py`)

All functions are pure (no I/O, no side effects) and deterministic.

```python
# Module-level constant — maps every Board_Token to (x, y) in [0.0, 100.0]²
BOARD_COORDS: dict[str, tuple[float, float]]
# Keys: A–Z, 0–9, "YES", "NO", "GOODBYE", " " (space)

def parse_csv_content(content: str) -> dict:
    """Parse raw CSV string into header + rows.
    Returns {"headers": list[str], "rows": list[list[str]],
             "column_count": int, "row_count": int}.
    Pure function — no I/O."""

def infer_csv_schema(rows: list[list[str]]) -> list[dict]:
    """Given raw string rows (excluding header), infer SQLite type per column.
    Returns list of {"name": str, "type": "INTEGER"|"REAL"|"TEXT"}.
    Pure function — no I/O."""

def analyze_sql_query(sql: str) -> dict:
    """Lint a SQL string for structural issues and destructive patterns.
    Returns {"risk_level": "SAFE"|"CAUTION"|"FORBIDDEN",
             "verdict": "YES"|"NO"|"GOODBYE",
             "issues": list[str]}.
    Pure function — no I/O."""

def text_to_board_path(text: str) -> list[dict]:
    """Map diagnostic text to board waypoints.
    Returns list of {"token": str, "x": float, "y": float}
    always ending with GOODBYE waypoint.
    Pure function — no I/O."""
```

### FastAPI (`main.py`)

Thin routing layer. Each endpoint validates its input, delegates to Engine functions, and serializes the result to JSON. No business logic lives in `main.py`.

### Browser Client (`static/app.js`)

- Initializes `sql.js` on page load.
- On CSV upload: POSTs to `/api/parse-csv`, then uses the returned schema to `CREATE TABLE` and `INSERT` rows into the in-browser SQLite instance.
- On SQL submit: POSTs SQL to `/api/diagnose` to get risk level + board path, then executes the query locally via `sql.js` only if risk level is not FORBIDDEN.
- On sample dataset: GETs `/api/sample-dataset`, treats the response as a CSV upload.
- Planchette animation: iterates waypoints from the board path, moves the SVG element to each `(x, y)` coordinate as a CSS percentage position.
- Audio: creates an `AudioContext` per waypoint and plays a synthesized tone (frequency derived from token index in `BOARD_COORDS`).

## Data Models

### CSV parse result

```json
{
  "headers": ["col_a", "col_b"],
  "rows": [["1", "foo"], ["2", "bar"]],
  "column_count": 2,
  "row_count": 2
}
```

### Schema descriptor (one entry per column)

```json
{"name": "col_a", "type": "INTEGER"}
```

Type inference priority: if all non-empty values in a column parse as `int` → INTEGER; else if all parse as `float` → REAL; else TEXT.

Column name sanitization: replace any character outside `[A-Za-z0-9_]` with `_`, then deduplicate names by appending `_N` suffixes.

### SQL linting result

```json
{
  "risk_level": "FORBIDDEN",
  "verdict": "GOODBYE",
  "issues": ["Destructive keyword: DROP"]
}
```

Risk/verdict mapping:

| Condition | risk_level | verdict |
|---|---|---|
| Destructive keyword present | FORBIDDEN | GOODBYE |
| Empty query | CAUTION | NO |
| Stacked statements | CAUTION | NO |
| Unbalanced quotes or parentheses | CAUTION | NO |
| No issues | SAFE | YES |

If multiple CAUTION-level issues are present, risk_level stays CAUTION and all issues are listed. FORBIDDEN takes precedence over CAUTION.

### Board waypoint

```json
{"token": "H", "x": 42.0, "y": 15.0}
```

`text_to_board_path` uppercases the input, maps each character to a `Board_Token` (unmappable characters map to space), then appends a GOODBYE waypoint.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Schema Preservation

For any valid CSV string with N columns and M data rows, calling `parse_csv_content` followed by `infer_csv_schema` must return exactly N column descriptors (each with a `type` in `{"INTEGER", "REAL", "TEXT"}`) and the `row_count` field must equal M.

**Validates: Requirements 1.1, 1.3, 1.4**

### Property 2: Coordinate Boundedness and Terminal GOODBYE

For any input string, every `(x, y)` coordinate returned by `text_to_board_path` must satisfy `0.0 ≤ x ≤ 100.0` and `0.0 ≤ y ≤ 100.0`, and the final waypoint's `token` must always be `"GOODBYE"`.

**Validates: Requirements 3.2, 3.3**

### Property 3: Verdict Consistency

For any SQL string containing at least one of the destructive keywords `DROP`, `TRUNCATE`, `ALTER`, or `ATTACH`, `analyze_sql_query` must return `risk_level == "FORBIDDEN"` and `verdict == "GOODBYE"`. For any empty string, it must return `risk_level == "CAUTION"` and `verdict == "NO"`. For any SQL string with no issues, it must return `risk_level == "SAFE"` and `verdict == "YES"`.

**Validates: Requirements 2.1, 2.4, 2.5**

## Error Handling

| Scenario | Behavior |
|---|---|
| Malformed CSV (wrong column count in a row) | `parse_csv_content` raises `ValueError`; endpoint returns HTTP 422 |
| Empty CSV (no header row) | `parse_csv_content` raises `ValueError`; endpoint returns HTTP 422 |
| SQL string exceeds 10 000 characters | `analyze_sql_query` returns `CAUTION` / `NO` with issue `"Query too long"` |
| `text_to_board_path` receives empty string | Returns a single-element list containing the GOODBYE waypoint |
| Sample dataset file missing from `data/` | `/api/sample-dataset` returns HTTP 500 with a plain error message |

Frontend errors (sql.js query failures, fetch failures) are displayed in the UI result pane and do not trigger planchette animation.

## Testing Strategy

The pure functions in `src/engine.py` are the primary test target.

### Unit tests (`tests/test_engine.py`)

Cover specific examples and edge cases:

- `parse_csv_content` with a quoted-field CSV, a single-column CSV, and a header-only CSV.
- `infer_csv_schema` with a column of mixed integers and empty cells (expect TEXT), and a column of floats (expect REAL).
- `analyze_sql_query` with each individual destructive keyword, a multi-statement query, an unbalanced-quote query, and a valid SELECT.
- `text_to_board_path` with an empty string (single GOODBYE), a string of unsupported characters, and the literal string `"YES"`.

### Property-based tests (`tests/test_properties.py`)

Uses [Hypothesis](https://hypothesis.readthedocs.io/). Each test runs a minimum of 100 iterations.

**Test 1 — Schema Preservation**
Tag: `Feature: seancedb-core, Property 1: Schema Preservation`
Strategy: generate a rectangular list of string rows with N ≥ 1 columns and M ≥ 0 rows; build a matching header list; construct a CSV string; call `parse_csv_content` then `infer_csv_schema`; assert column descriptor count == N and `row_count` == M and all types are in the valid set.

**Test 2 — Coordinate Boundedness and Terminal GOODBYE**
Tag: `Feature: seancedb-core, Property 2: Coordinate Boundedness and Terminal GOODBYE`
Strategy: generate arbitrary Unicode text strings; call `text_to_board_path`; assert every `x` and `y` is in `[0.0, 100.0]` and the last element's `token` is `"GOODBYE"`.

**Test 3 — Verdict Consistency**
Tag: `Feature: seancedb-core, Property 3: Verdict Consistency`
Strategy: generate SQL strings that contain at least one destructive keyword (by concatenation); assert `risk_level == "FORBIDDEN"` and `verdict == "GOODBYE"`. Separately generate arbitrary non-empty, non-destructive SQL and assert the returned `risk_level` is in `{"SAFE", "CAUTION"}` and `verdict` is in `{"YES", "NO"}`. Use `""` as a fixed example to assert CAUTION/NO.

### Integration tests

Minimal — one test per FastAPI endpoint using `httpx.AsyncClient` to verify correct HTTP status codes and response shapes against a known fixture CSV and a known SQL string.
