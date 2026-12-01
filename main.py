"""FastAPI application for the SeanceDB haunted server-room interface."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from src.engine import (
    analyze_sql_query,
    parse_csv_content,
    sanitize_identifier,
    text_to_board_path,
)


BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
SAMPLE_DATASET_PATH = BASE_DIR / "data" / "haunted_lab.csv"
MAX_UPLOAD_BYTES = 2 * 1024 * 1024

PRESET_QUERIES = [
    {
        "label": "1. Unresolved Anomalies",
        "sql": (
            "SELECT event_id, server_node, room_code, temperature_c, anomaly_type "
            "FROM haunted_lab WHERE resolved = 0 ORDER BY temperature_c DESC;"
        ),
    },
    {
        "label": "2. Critical Overheating (>60°C)",
        "sql": (
            "SELECT server_node, room_code, temperature_c, spirit_signature "
            "FROM haunted_lab WHERE temperature_c > 60.0;"
        ),
    },
    {
        "label": "3. Test Forbidden Purge (DROP)",
        "sql": "DROP TABLE haunted_lab;",
    },
]


class DiagnoseRequest(BaseModel):
    sql: str


app = FastAPI()
app.mount("/static", StaticFiles(directory="static"), name="static")


@app.get("/")
def index() -> FileResponse:
    """Serve the single-page frontend."""
    return FileResponse("static/index.html")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "connected", "engine": "seancedb-v1"}


@app.get("/api/sample-dataset")
def sample_dataset() -> dict:
    csv_text = SAMPLE_DATASET_PATH.read_text(encoding="utf-8")
    parsed = parse_csv_content(csv_text)
    return {
        "table_name": "haunted_lab",
        "columns": parsed["columns"],
        "rows": parsed["rows"],
        "row_count": parsed["row_count"],
        "preset_queries": PRESET_QUERIES,
    }


@app.post("/api/parse-csv")
async def parse_csv(file: UploadFile = File(...)) -> dict:
    contents = await file.read()
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="CSV upload exceeds 2 MB limit.")

    csv_text = contents.decode("utf-8", errors="replace")
    stem = Path(file.filename or "").stem
    table_name = sanitize_identifier(stem, 0)
    try:
        parsed = parse_csv_content(csv_text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"table_name": table_name, **parsed}


@app.post("/api/diagnose")
def diagnose(body: DiagnoseRequest) -> dict:
    analysis = analyze_sql_query(body.sql)
    waypoints = text_to_board_path(analysis["spirit_message"])
    return {**analysis, "waypoints": waypoints}
