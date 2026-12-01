# SéanceDB Engineering Standards

1. **Stack:** Python 3.11+ FastAPI backend (`main.py` + `src/engine.py`) serving zero-bundler Vanilla HTML/CSS/JS (`static/`) with `sql.js` WebAssembly SQLite.
2. **Zero Paid Dependencies:** Never add external LLM APIs, cloud DBs, or copyrighted audio assets. All sound effects must use the browser Web Audio API.
3. **Pure Deterministic Core:** Keep CSV schema inference, SQL static risk/syntax diagnostics, and normalized `[0.0, 100.0]` Ouija board coordinate pathfinding as pure functions in `src/engine.py` so `hypothesis` property-based tests can verify them deterministically.
4. **Scope Guardrail:** Do not modify `static/` files during backend or test tasks. Keep responses concise.