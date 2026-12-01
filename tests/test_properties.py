"""Property-based tests for src/engine.py.

Each test targets a formal correctness guarantee rather than a specific example,
using Hypothesis to explore the input space automatically.
"""

from __future__ import annotations

import io
import csv
import sys
import os

import pytest
from hypothesis import given, settings, assume
from hypothesis import strategies as st

# Ensure the workspace src/ directory is importable regardless of how pytest is
# invoked (e.g. from the repo root without an editable install).
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from engine import (  # noqa: E402
    BOARD_COORDS,
    analyze_sql_query,
    infer_csv_schema,
    parse_csv_content,
    text_to_board_path,
)

# ---------------------------------------------------------------------------
# Shared strategies
# ---------------------------------------------------------------------------

# A single header token: at least one printable, non-comma, non-newline character.
_header_token = st.text(
    alphabet=st.characters(
        whitelist_categories=("Lu", "Ll", "Nd", "Zs"),
        whitelist_characters="_",
    ),
    min_size=1,
    max_size=20,
)

# A cell value is either an integer, a finite float, or a short text string.
_cell_value = st.one_of(
    st.integers(min_value=-(10**9), max_value=10**9).map(str),
    st.floats(min_value=-1e9, max_value=1e9, allow_nan=False, allow_infinity=False).map(
        lambda f: repr(f)
    ),
    st.text(
        alphabet=st.characters(blacklist_characters='",\r\n'),
        min_size=0,
        max_size=30,
    ),
)


# ---------------------------------------------------------------------------
# 1. infer_csv_schema: column count, unique sanitized names, valid SQL types
# ---------------------------------------------------------------------------

VALID_SQL_TYPES = {"INTEGER", "REAL", "TEXT"}


@given(
    headers=st.lists(_header_token, min_size=1, max_size=8),
    rows=st.lists(
        st.lists(_cell_value, min_size=1, max_size=8),
        min_size=0,
        max_size=20,
    ),
)
@settings(max_examples=300)
def test_schema_inference_preserves_column_count_and_types(
    headers: list[str], rows: list[list[str]]
) -> None:
    """schema has exactly one entry per header, with unique non-empty names and
    a valid SQLite type."""
    # Pad or trim every row so it matches the header width.
    width = len(headers)
    normalised = [(r + [""] * width)[:width] for r in rows]

    schema = infer_csv_schema(headers, normalised)

    # One column descriptor per header.
    assert len(schema) == len(headers), (
        f"Expected {len(headers)} schema entries, got {len(schema)}"
    )

    names = [entry["name"] for entry in schema]

    # Every sanitized name must be non-empty.
    for name in names:
        assert name, "Sanitized column name must not be empty"

    # Names within a schema must be unique.
    assert len(names) == len(set(names)), (
        f"Duplicate sanitized column names: {names}"
    )

    # Every type must be one of the three allowed SQLite types.
    for entry in schema:
        assert entry["sql_type"] in VALID_SQL_TYPES, (
            f"Unexpected sql_type {entry['sql_type']!r} for column {entry['name']!r}"
        )


# ---------------------------------------------------------------------------
# 2. parse_csv_content: row count and uniform row width
# ---------------------------------------------------------------------------

def _build_csv_string(columns: list[str], rows: list[list[str]]) -> str:
    """Serialise headers + rows into a RFC-4180-style CSV string."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(columns)
    writer.writerows(rows)
    return buf.getvalue()


@given(
    n_cols=st.integers(min_value=1, max_value=6),
    n_rows=st.integers(min_value=1, max_value=20),
    data=st.data(),
)
@settings(max_examples=300)
def test_parse_csv_roundtrip_row_count(
    n_cols: int, n_rows: int, data: st.DataObject
) -> None:
    """parse_csv_content returns exactly as many rows as were written, and each
    row has the same width as the header."""
    headers = data.draw(
        st.lists(_header_token, min_size=n_cols, max_size=n_cols),
        label="headers",
    )
    rows = data.draw(
        st.lists(
            st.lists(_cell_value, min_size=n_cols, max_size=n_cols),
            min_size=n_rows,
            max_size=n_rows,
        ),
        label="rows",
    )

    csv_text = _build_csv_string(headers, rows)
    result = parse_csv_content(csv_text)

    assert result["row_count"] == n_rows, (
        f"Expected row_count={n_rows}, got {result['row_count']}"
    )
    assert len(result["rows"]) == n_rows, (
        f"Expected {n_rows} rows in result['rows'], got {len(result['rows'])}"
    )
    for i, row in enumerate(result["rows"]):
        assert len(row) == n_cols, (
            f"Row {i} has width {len(row)}, expected {n_cols}"
        )


# ---------------------------------------------------------------------------
# 3. text_to_board_path: bounds, valid tokens, GOODBYE terminator
# ---------------------------------------------------------------------------

@given(message=st.text(min_size=0, max_size=100))
@settings(max_examples=500)
def test_planchette_coordinates_always_within_board_bounds(message: str) -> None:
    """text_to_board_path always returns a non-empty path within [0,100]^2 that
    ends at GOODBYE and contains only known board tokens."""
    path = text_to_board_path(message)

    # Path must be non-empty and at most 32 waypoints long.
    assert 1 <= len(path) <= 32, (
        f"Path length {len(path)} is outside [1, 32] for message {message!r}"
    )

    for waypoint in path:
        token = waypoint["token"]
        x = waypoint["x"]
        y = waypoint["y"]

        # Token must exist in BOARD_COORDS.
        assert token in BOARD_COORDS, (
            f"Unknown token {token!r} in path for message {message!r}"
        )

        # Coordinates must stay inside the board area.
        assert 0.0 <= x <= 100.0, (
            f"x={x} out of [0, 100] for token {token!r}"
        )
        assert 0.0 <= y <= 100.0, (
            f"y={y} out of [0, 100] for token {token!r}"
        )

    # The path must always end at GOODBYE.
    assert path[-1]["token"] == "GOODBYE", (
        f"Path does not end with GOODBYE for message {message!r}"
    )


# ---------------------------------------------------------------------------
# 4. analyze_sql_query: destructive keywords are always rejected
# ---------------------------------------------------------------------------

_table_name = st.from_regex(r"[A-Za-z][A-Za-z0-9_]{0,29}", fullmatch=True)


def _drop_statement(table: str) -> str:
    return f"DROP TABLE {table}"


def _truncate_statement(table: str) -> str:
    return f"TRUNCATE TABLE {table}"


def _alter_statement(table: str) -> str:
    return f"ALTER TABLE {table} ADD COLUMN extra TEXT"


@given(
    table=_table_name,
    statement_factory=st.sampled_from(
        [_drop_statement, _truncate_statement, _alter_statement]
    ),
)
@settings(max_examples=300)
def test_sql_analyzer_blocks_destructive_keywords(
    table: str, statement_factory
) -> None:
    """analyze_sql_query must classify DROP TABLE, TRUNCATE TABLE, and ALTER
    TABLE as risk_level='FORBIDDEN' and verdict_token='NO'.

    Note on is_valid: the engine deliberately distinguishes syntactic validity
    from safety.  A well-formed destructive statement is syntactically valid
    (is_valid=True) but is still forbidden.  The critical invariant is that the
    planchette always says NO and risk_level is always FORBIDDEN, so execution
    is unconditionally blocked regardless of is_valid.
    """
    sql = statement_factory(table)
    result = analyze_sql_query(sql)

    assert result["risk_level"] == "FORBIDDEN", (
        f"Expected risk_level='FORBIDDEN' for {sql!r}, got {result['risk_level']!r}"
    )
    assert result["verdict_token"] == "NO", (
        f"Expected verdict_token='NO' for {sql!r}, got {result['verdict_token']!r}"
    )
    # Whenever risk_level is FORBIDDEN the query must never be allowed through,
    # so is_valid must not be True at the same time as verdict_token is "YES".
    assert not (result["is_valid"] and result["verdict_token"] == "YES"), (
        f"Query {sql!r} was both valid and given a YES verdict — execution would "
        f"be allowed when it must not be."
    )
