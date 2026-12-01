# Requirements Document

## Introduction

SéanceDB is a browser-based occult-themed SQL playground. Users upload CSV files, explore their data through a client-side WebAssembly SQLite engine, and receive diagnostic feedback narrated through an animated Ouija board planchette. The backend (FastAPI, `src/engine.py`) provides pure, deterministic functions for CSV schema inference, SQL linting, and board coordinate pathfinding. The frontend (`static/`) handles all query execution and audio-visual feedback without a bundler or external assets.

## Glossary

- **Engine**: The pure Python module `src/engine.py` containing deterministic CSV, SQL, and pathfinding functions.
- **CSV_Parser**: The Engine component responsible for reading and inferring schema from CSV input.
- **SQL_Linter**: The Engine component responsible for static analysis of SQL strings.
- **Board_Pathfinder**: The Engine component responsible for mapping diagnostic text to Ouija board coordinates.
- **Browser_Client**: The zero-bundler Vanilla HTML/CSS/JS frontend served from `static/`.
- **WASM_SQLite**: The sql.js WebAssembly SQLite instance running entirely inside the browser.
- **Planchette**: The SVG element in the Browser_Client that animates across board waypoints.
- **Board_Token**: One of the valid Ouija board symbols: letters A–Z, digits 0–9, or the words YES, NO, GOODBYE.
- **Risk_Level**: One of three classification values: SAFE, CAUTION, or FORBIDDEN.
- **Verdict_Token**: One of three output tokens: YES, NO, or GOODBYE.

## Requirements

### Requirement 1: CSV Schema Inference

**User Story:** As a data explorer, I want to upload a CSV file and have column types inferred automatically, so that I can query the data immediately without writing a schema.

#### Acceptance Criteria

1. WHEN a CSV file is submitted to the CSV_Parser, THE CSV_Parser SHALL infer an SQLite column type of INTEGER, REAL, or TEXT for every column in the file.
2. WHEN a CSV file is submitted to the CSV_Parser, THE CSV_Parser SHALL sanitize each column name into a valid SQL identifier by replacing or removing characters that are not alphanumeric or underscores.
3. WHEN a CSV file is submitted to the CSV_Parser, THE CSV_Parser SHALL return a schema whose column count equals the column count of the source file.
4. WHEN a CSV file is submitted to the CSV_Parser, THE CSV_Parser SHALL return a parsed dataset whose row count equals the data row count of the source file.

### Requirement 2: SQL Diagnostic Linting

**User Story:** As a user running SQL queries, I want the backend to flag dangerous or malformed SQL before execution, so that I do not accidentally destroy or corrupt my in-browser dataset.

#### Acceptance Criteria

1. WHEN a SQL string is submitted to the SQL_Linter, THE SQL_Linter SHALL detect and flag empty queries.
2. WHEN a SQL string is submitted to the SQL_Linter, THE SQL_Linter SHALL detect and flag stacked statements indicated by more than one semicolon-delimited statement.
3. WHEN a SQL string is submitted to the SQL_Linter, THE SQL_Linter SHALL detect and flag unbalanced quotes and unbalanced parentheses.
4. WHEN a SQL string is submitted to the SQL_Linter, THE SQL_Linter SHALL detect and flag the destructive keywords DROP, TRUNCATE, ALTER, and ATTACH.
5. WHEN a SQL string is submitted to the SQL_Linter, THE SQL_Linter SHALL return a structured result containing exactly one Risk_Level value (SAFE, CAUTION, or FORBIDDEN) and exactly one Verdict_Token value (YES, NO, or GOODBYE).

### Requirement 3: Ouija Board Coordinate Pathfinding

**User Story:** As a user viewing diagnostic output, I want the backend to convert the result text into a sequence of board coordinates, so that the Planchette can animate the message on the Ouija board.

#### Acceptance Criteria

1. WHEN diagnostic text is provided to the Board_Pathfinder, THE Board_Pathfinder SHALL map each character in the text to a Board_Token drawn from the set A–Z, 0–9, YES, NO, GOODBYE, or space.
2. WHEN diagnostic text is provided to the Board_Pathfinder, THE Board_Pathfinder SHALL return a normalized (x, y) coordinate for each waypoint such that 0.0 ≤ x ≤ 100.0 and 0.0 ≤ y ≤ 100.0.
3. WHEN diagnostic text is provided to the Board_Pathfinder, THE Board_Pathfinder SHALL append GOODBYE as the final waypoint of every returned path.

### Requirement 4: Client-Side WASM SQLite Execution

**User Story:** As a user exploring data, I want all SQL execution to happen in my browser with no server round-trips, so that my queries remain private and the application stays responsive.

#### Acceptance Criteria

1. WHEN a user submits a SQL query in the Browser_Client, THE WASM_SQLite SHALL execute that query entirely within the browser with zero server-side query state.
2. WHEN a user activates the sample dataset action in the Browser_Client, THE Browser_Client SHALL load the Haunted University Server Room dataset into the WASM_SQLite instance in a single user action.

### Requirement 5: Occult Audio-Visual Feedback

**User Story:** As a user receiving diagnostic results, I want the Planchette to animate across the board and play matching audio tones, so that the occult atmosphere of the application is preserved.

#### Acceptance Criteria

1. WHEN the Planchette begins traversing board waypoints, THE Browser_Client SHALL animate the Planchette SVG element across each waypoint coordinate in sequence.
2. WHEN the Planchette begins traversing board waypoints, THE Browser_Client SHALL synthesize audio tones for each waypoint using the Web Audio API without loading any external audio files.
