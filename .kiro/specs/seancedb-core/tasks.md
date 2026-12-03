# Implementation Plan: SéanceDB Core

## Overview

Implement the full SéanceDB stack in six incremental steps: Python environment and sample data, the pure engine functions, the Hypothesis property-based test suite, the FastAPI routing layer, the browser Ouija board UI with sql.js, and finally Web Audio synthesis with deployment readiness checks.

## Tasks

- [x] 1. Python environment and sample data
  - Create a virtual environment targeting Python 3.11+.
  - Create `requirements.txt` listing `fastapi`, `uvicorn[standard]`, `python-multipart`, `hypothesis`, `pytest`, `httpx`, and `pytest-asyncio`.
  - Create `data/haunted_university_server_room.csv` with columns `server_id` (INTEGER), `name` (TEXT), `cpu_cores` (INTEGER), `ram_gb` (REAL), `is_haunted` (INTEGER) and at least 10 realistic rows.
  - Verify `pytest` discovers zero tests and exits successfully.
  - _Requirements: 4.2_

- [x] 2. Implement `src/engine.py` deterministic functions
  - [x] 2.1 Add `BOARD_COORDS` constant
    - Define a module-level `dict[str, tuple[float, float]]` mapping every Board_Token (A–Z, 0–9, `"YES"`, `"NO"`, `"GOODBYE"`, `" "`) to an `(x, y)` pair with both values in `[0.0, 100.0]`.
    - _Requirements: 3.1, 3.2_

  - [x] 2.2 Implement `parse_csv_content`
    - Parse a raw CSV string; return `{"headers": list[str], "rows": list[list[str]], "column_count": int, "row_count": int}`.
    - Raise `ValueError` on an empty CSV (no header row) or on a row whose column count mismatches the header.
    - Apply column-name sanitization: replace characters outside `[A-Za-z0-9_]` with `_`, then append `_N` suffixes to deduplicate.
    - Pure function — no I/O.
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [x] 2.3 Implement `infer_csv_schema`
    - Accept raw string rows (excluding header); return `list[{"name": str, "type": "INTEGER"|"REAL"|"TEXT"}]`.
    - Type-inference priority: all non-empty values parse as `int` → INTEGER; else all parse as `float` → REAL; else TEXT.
    - Pure function — no I/O.
    - _Requirements: 1.1, 1.3_

  - [x] 2.4 Implement `analyze_sql_query`
    - Return `{"risk_level": "SAFE"|"CAUTION"|"FORBIDDEN", "verdict": "YES"|"NO"|"GOODBYE", "issues": list[str]}`.
    - Detect: empty query (CAUTION/NO), stacked statements (CAUTION/NO), unbalanced quotes or parentheses (CAUTION/NO), destructive keywords DROP/TRUNCATE/ALTER/ATTACH (FORBIDDEN/GOODBYE), query length > 10 000 characters (CAUTION/NO).
    - FORBIDDEN takes precedence over CAUTION. Collect all matching issues.
    - Pure function — no I/O.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [x] 2.5 Implement `text_to_board_path`
    - Uppercase the input; map each character to a Board_Token (unmappable → space); look up coordinates from `BOARD_COORDS`; append a GOODBYE waypoint.
    - Empty string input returns a single-element list containing only the GOODBYE waypoint.
    - Return `list[{"token": str, "x": float, "y": float}]`.
    - Pure function — no I/O.
    - _Requirements: 3.1, 3.2, 3.3_

- [ ] 3. Write property-based and unit tests in `tests/test_properties.py`
  - [x]* 3.1 Property 1 — Schema Preservation
    - **Property 1: Schema Preservation**
    - **Validates: Requirements 1.1, 1.3, 1.4**
    - Strategy: use `hypothesis` to generate a rectangular list of string cells with N ≥ 1 columns and M ≥ 0 rows; build a matching header list; construct a CSV string; call `parse_csv_content` then `infer_csv_schema`; assert column descriptor count == N, `row_count` == M, and all types are in `{"INTEGER", "REAL", "TEXT"}`.
    - Run with `@settings(max_examples=100)`.

  - [x]* 3.2 Property 2 — Coordinate Boundedness and Terminal GOODBYE
    - **Property 2: Coordinate Boundedness and Terminal GOODBYE**
    - **Validates: Requirements 3.2, 3.3**
    - Strategy: generate arbitrary Unicode text strings; call `text_to_board_path`; assert every `x` and `y` is in `[0.0, 100.0]` and the final element's `token` is `"GOODBYE"`.
    - Run with `@settings(max_examples=100)`.

  - [x]* 3.3 Property 3 — Verdict Consistency
    - **Property 3: Verdict Consistency**
    - **Validates: Requirements 2.1, 2.4, 2.5**
    - Strategy: generate SQL strings containing at least one of DROP/TRUNCATE/ALTER/ATTACH (by concatenation); assert `risk_level == "FORBIDDEN"` and `verdict == "GOODBYE"`. Use `""` as a fixed example asserting CAUTION/NO. Generate non-empty non-destructive strings and assert `risk_level` ∈ `{"SAFE", "CAUTION"}` and `verdict` ∈ `{"YES", "NO"}`.
    - Run with `@settings(max_examples=100)`.

  - [ ]* 3.4 Unit tests for edge cases in `tests/test_engine.py`
    - `parse_csv_content`: quoted-field CSV, single-column CSV, header-only CSV (zero data rows).
    - `infer_csv_schema`: column with mixed integers and empty cells → TEXT; column of floats → REAL.
    - `analyze_sql_query`: each destructive keyword individually, multi-statement query, unbalanced-quote query, valid SELECT.
    - `text_to_board_path`: empty string → single GOODBYE, string of unsupported characters, literal `"YES"`.

- [ ] 4. Checkpoint — engine tests pass
  - Run `pytest tests/` and confirm all property and unit tests pass. Resolve any failures before proceeding.

- [ ] 5. Implement `main.py` FastAPI routes
  - [x] 5.1 `POST /api/parse-csv`
    - Accept multipart file upload; read content as UTF-8 text; call `parse_csv_content` then `infer_csv_schema`; return column names, inferred types, and row count.
    - Return HTTP 422 on `ValueError` from the engine.
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [x] 5.2 `POST /api/diagnose`
    - Accept a JSON body with a `sql` field; call `analyze_sql_query` then `text_to_board_path` on the verdict token; return risk level, verdict, issues list, and board waypoints.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3_

  - [x] 5.3 `GET /api/sample-dataset`
    - Serve `data/haunted_university_server_room.csv` as `text/csv`.
    - Return HTTP 500 with a plain error message if the file is missing.
    - _Requirements: 4.2_

  - [ ] 5.4 Mount `static/` and wire error handlers
    - Mount the `static/` directory at `/` so `index.html` is served at the root.
    - Add a global exception handler that returns HTTP 500 with a JSON `{"detail": ...}` body for unexpected errors.
    - _Requirements: 4.1_

  - [ ]* 5.5 Integration tests in `tests/test_api.py`
    - Use `httpx.AsyncClient` with the FastAPI app; test each endpoint for correct HTTP status and response shape against a known fixture CSV and a known SQL string.
    - _Requirements: 1.1, 2.5, 4.2_

- [ ] 6. Build `static/index.html`, `static/app.js`, and `static/style.css`
  - [x] 6.1 `static/index.html` — Ouija board shell
    - Create the HTML page with an SVG Ouija board; position all Board_Tokens at their `BOARD_COORDS` percentage coordinates; include the Planchette SVG element; add a CSV upload input, a SQL textarea, a "Run Query" button, a "Load Haunted Dataset" button, and a results pane.
    - _Requirements: 4.1, 5.1_

  - [x] 6.2 `static/app.js` — sql.js, CSV upload, SQL execution
    - Load `sql.js` via CDN on page load.
    - On CSV upload: POST file to `/api/parse-csv`, use the returned schema to `CREATE TABLE` and `INSERT` all rows into the in-browser SQLite instance.
    - On "Load Haunted Dataset": GET `/api/sample-dataset`, treat the CSV response identically to a manual upload.
    - On "Run Query": POST SQL to `/api/diagnose`; execute the query client-side via sql.js only if `risk_level != "FORBIDDEN"`; display results in the results pane.
    - _Requirements: 4.1, 4.2_

  - [x] 6.3 `static/app.js` — Planchette animation
    - After receiving waypoints from `/api/diagnose`, iterate each `{"token", "x", "y"}`; set the Planchette SVG's CSS `left` and `top` to `x%` and `y%`; use `requestAnimationFrame` or CSS transitions for smooth movement.
    - _Requirements: 5.1_

  - [ ] 6.4 `static/app.js` — Web Audio tone synthesis
    - Create an `AudioContext` per waypoint transition.
    - Map each Board_Token to a unique oscillator frequency derived from its index in `BOARD_COORDS` (no external audio files).
    - Play the tone in sync with the Planchette arriving at each waypoint.
    - _Requirements: 5.2_

  - [x] 6.5 `static/style.css` — occult theme
    - Apply a dark occult visual theme: dark background, aged-parchment or candlelit colour palette, serif fonts for board text, smooth Planchette transition styling.
    - _Requirements: 5.1_

- [ ] 7. Final checkpoint — full stack verification
  - Run `pytest tests/` (including all three Hypothesis properties and integration tests) and confirm all pass.
  - Start the server with `uvicorn main:app --reload` and manually confirm static assets load at `http://localhost:8000`.
  - Add `README.md` with local run instructions (`pip install -r requirements.txt`, `uvicorn main:app --reload`) and a brief project description.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 4.1, 4.2, 5.1, 5.2_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability.
- The engine functions in `src/engine.py` must remain pure (no I/O) so Hypothesis can test them without stubs or mocks.
- Do not modify `static/` files during backend or test tasks (standards.md §4).
- Property tests validate universal correctness properties; unit tests validate specific examples and edge cases.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3"] },
    { "id": 3, "tasks": ["2.4", "2.5"] },
    { "id": 4, "tasks": ["3.1", "3.2", "3.3", "3.4"] },
    { "id": 5, "tasks": ["4"] },
    { "id": 6, "tasks": ["5.1", "5.2", "5.3"] },
    { "id": 7, "tasks": ["5.4"] },
    { "id": 8, "tasks": ["5.5"] },
    { "id": 9, "tasks": ["6.1"] },
    { "id": 10, "tasks": ["6.2", "6.5"] },
    { "id": 11, "tasks": ["6.3"] },
    { "id": 12, "tasks": ["6.4"] },
    { "id": 13, "tasks": ["7"] }
  ]
}
```
