"""Deterministic helpers for the Haunted University Server Room.

This module deliberately depends only on Python's standard library so it can be
used by the API, tests, and local data-import scripts alike.
"""
  
from __future__ import annotations

import csv
import math
import re
from io import StringIO
from typing import Final


BOARD_COORDS: dict[str, tuple[float, float]] = {
    "YES": (24.0, 16.0),
    "NO": (76.0, 16.0),
    "A": (14.0, 42.0),
    "B": (20.0, 39.4),
    "C": (26.0, 37.4),
    "D": (32.0, 36.0),
    "E": (38.0, 34.8),
    "F": (44.0, 34.2),
    "G": (50.0, 34.0),
    "H": (56.0, 34.2),
    "I": (62.0, 34.8),
    "J": (68.0, 36.0),
    "K": (74.0, 37.4),
    "L": (80.0, 39.4),
    "M": (86.0, 42.0),
    "N": (14.0, 56.0),
    "O": (20.0, 53.4),
    "P": (26.0, 51.4),
    "Q": (32.0, 50.0),
    "R": (38.0, 48.8),
    "S": (44.0, 48.2),
    "T": (50.0, 48.0),
    "U": (56.0, 48.2),
    "V": (62.0, 48.8),
    "W": (68.0, 50.0),
    "X": (74.0, 51.4),
    "Y": (80.0, 53.4),
    "Z": (86.0, 56.0),
    "1": (20.0, 70.0),
    "2": (26.666666666666668, 70.0),
    "3": (33.333333333333336, 70.0),
    "4": (40.0, 70.0),
    "5": (46.666666666666664, 70.0),
    "6": (53.333333333333336, 70.0),
    "7": (60.0, 70.0),
    "8": (66.66666666666667, 70.0),
    "9": (73.33333333333333, 70.0),
    "0": (80.0, 70.0),
    " ": (50.0, 62.0),
    "GOODBYE": (50.0, 86.0),
}

_FORBIDDEN_KEYWORDS: Final[tuple[str, ...]] = (
    "DROP",
    "TRUNCATE",
    "ALTER",
    "ATTACH",
    "DETACH",
    "PRAGMA",
    "VACUUM",
)
_MUTATING_KEYWORDS: Final[tuple[str, ...]] = (
    "DELETE",
    "UPDATE",
    "INSERT",
    "REPLACE",
    "CREATE",
)


def sanitize_identifier(name: str, fallback_index: int) -> str:
    """Return a predictable SQLite-safe identifier derived from *name*."""
    cleaned = re.sub(r"[^a-z0-9]+", "_", name.strip().lower())
    cleaned = re.sub(r"_+", "_", cleaned).strip("_")
    if not cleaned:
        return f"col_{fallback_index}"
    if cleaned[0].isdigit():
        return f"col_{cleaned}"
    return cleaned


def _is_integer(value: str) -> bool:
    """Test integer syntax without accepting bool-like values."""
    if value.strip().lower() in {"true", "false"}:
        return False
    try:
        int(value)
    except (TypeError, ValueError):
        return False
    return True


def _is_finite_float(value: str) -> bool:
    try:
        return math.isfinite(float(value))
    except (TypeError, ValueError):
        return False


def infer_csv_schema(headers: list[str], rows: list[list[str]]) -> list[dict[str, str]]:
    """Infer SQLite column types while preserving every supplied header."""
    schema: list[dict[str, str]] = []
    used_names: set[str] = set()

    for index, raw_header in enumerate(headers):
        clean_name = sanitize_identifier(raw_header, index)
        if clean_name in used_names:
            suffix = index
            while f"{clean_name}_{suffix}" in used_names:
                suffix += 1
            clean_name = f"{clean_name}_{suffix}"
        used_names.add(clean_name)

        values = [row[index] for row in rows if index < len(row) and row[index] != ""]
        if values and all(_is_integer(value) for value in values):
            sql_type = "INTEGER"
        elif values and all(_is_finite_float(value) for value in values):
            sql_type = "REAL"
        else:
            sql_type = "TEXT"

        schema.append(
            {
                "name": clean_name,
                "original_name": raw_header,
                "sql_type": sql_type,
            }
        )
    return schema


def parse_csv_content(csv_text: str) -> dict:
    """Parse CSV text and normalize every data row to its header width."""
    if not csv_text or not csv_text.strip():
        raise ValueError("CSV content is empty or missing headers.")

    records = list(csv.reader(StringIO(csv_text)))
    if not records or not records[0]:
        raise ValueError("CSV content is empty or missing headers.")

    headers = records[0]
    width = len(headers)
    normalized_rows = [
        (row + [""] * width)[:width]
        for row in records[1:]
    ]
    schema = infer_csv_schema(headers, normalized_rows)
    return {"columns": schema, "rows": normalized_rows, "row_count": len(normalized_rows)}


def _sql_code_without_comments_or_literals(sql: str) -> tuple[str, list[str]]:
    """Remove comments/literals and report unmatched quote warnings."""
    output: list[str] = []
    warnings: list[str] = []
    index = 0
    length = len(sql)

    while index < length:
        character = sql[index]
        if character == "-" and index + 1 < length and sql[index + 1] == "-":
            index += 2
            while index < length and sql[index] not in "\r\n":
                index += 1
            output.append(" ")
            continue
        if character in {"'", '"'}:
            quote = character
            index += 1
            closed = False
            while index < length:
                if sql[index] == quote:
                    if index + 1 < length and sql[index + 1] == quote:
                        index += 2
                        continue
                    index += 1
                    closed = True
                    break
                index += 1
            if not closed:
                quote_name = "single" if quote == "'" else "double"
                warnings.append(f"Unbalanced {quote_name} quotes.")
            output.append(" ")
            continue
        output.append(character)
        index += 1

    return "".join(output), warnings


def _spirit_message(risk_level: str, has_forbidden_keyword: bool) -> str:
    if has_forbidden_keyword:
        return "FORBIDDEN RITUAL DETECTED"
    if risk_level == "FORBIDDEN":
        return "SPIRITS REJECT THE QUERY"
    if risk_level == "CAUTION":
        return "CAUTION PROCEED CAREFULLY"
    return "QUERY ACCEPTED"


def analyze_sql_query(sql: str) -> dict:
    """Classify a SQL string without executing or otherwise trusting it."""
    stripped = sql.strip()
    if not stripped:
        return {
            "is_valid": False,
            "risk_level": "FORBIDDEN",
            "verdict_token": "NO",
            "spirit_message": "SILENCE IS NOT A QUERY",
            "warnings": ["Query string is empty."],
        }

    code, warnings = _sql_code_without_comments_or_literals(stripped)
    depth = 0
    for character in code:
        if character == "(":
            depth += 1
        elif character == ")":
            depth -= 1
            if depth < 0:
                warnings.append("Unbalanced parentheses.")
                break
    if depth > 0 and "Unbalanced parentheses." not in warnings:
        warnings.append("Unbalanced parentheses.")

    statements = [part.strip() for part in code.split(";") if part.strip()]
    if len(statements) > 1:
        warnings.append("Multiple SQL statements are not allowed.")

    found_forbidden = [
        keyword
        for keyword in _FORBIDDEN_KEYWORDS
        if re.search(rf"\b{keyword}\b", code, flags=re.IGNORECASE)
    ]
    found_mutating = [
        keyword
        for keyword in _MUTATING_KEYWORDS
        if re.search(rf"\b{keyword}\b", code, flags=re.IGNORECASE)
    ]
    warnings.extend(f"Forbidden keyword detected: {keyword}." for keyword in found_forbidden)
    warnings.extend(f"Mutating keyword detected: {keyword}." for keyword in found_mutating)

    is_valid = not found_forbidden and not any(
        warning.startswith("Unbalanced") or warning.startswith("Multiple")
        for warning in warnings
    )
    if not is_valid:
        risk_level, verdict_token = "FORBIDDEN", "NO"
    elif found_mutating:
        risk_level, verdict_token = "CAUTION", "YES"
    else:
        risk_level, verdict_token = "SAFE", "YES"

    return {
        "is_valid": is_valid,
        "risk_level": risk_level,
        "verdict_token": verdict_token,
        "spirit_message": _spirit_message(risk_level, bool(found_forbidden)),
        "warnings": warnings,
    }


def text_to_board_path(message: str, max_steps: int = 32) -> list[dict[str, float | str]]:
    """Convert text into bounded Ouija-board waypoints ending at GOODBYE."""
    upper_message = message.upper()
    tokens: list[str] = []
    index = 0
    special_words = ("GOODBYE", "YES", "NO")

    while index < len(upper_message):
        special = next(
            (
                word
                for word in special_words
                if upper_message.startswith(word, index)
                and (index == 0 or not upper_message[index - 1].isalnum())
                and (
                    index + len(word) == len(upper_message)
                    or not upper_message[index + len(word)].isalnum()
                )
            ),
            None,
        )
        if special:
            tokens.append(special)
            index += len(special)
            continue

        character = upper_message[index]
        if character in BOARD_COORDS:
            if character != " " or not tokens or tokens[-1] != " ":
                tokens.append(character)
        index += 1

    intermediate_limit = max(0, max_steps - 1)
    tokens = tokens[:intermediate_limit]
    if not tokens or tokens[-1] != "GOODBYE":
        tokens.append("GOODBYE")

    return [
        {"token": token, "x": BOARD_COORDS[token][0], "y": BOARD_COORDS[token][1]}
        for token in tokens
    ]
