/* SéanceDB Frontend Controller — sql.js WASM, SVG Planchette Kinematics & Web Audio Synth */

class SeanceAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensureContext();
    }
    return this.enabled;
  }

  playGlideTone(durationSec = 0.28) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(138, now);
    osc.frequency.exponentialRampToValueAtTime(192, now + durationSec);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(340, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playLetterChime(token) {
    const ctx = this.ensureContext();
    if (!ctx || token === " ") return;

    const now = ctx.currentTime;
    const baseFreq = token === "GOODBYE" ? 392.0 : token === "NO" ? 220.0 : 528.0;

    [baseFreq, baseFreq * 2].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);

      const peak = idx === 0 ? 0.075 : 0.028;
      gain.gain.setValueAtTime(0.0008, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.42);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.45);
    });
  }

  playVerdictChord(riskLevel) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs =
      riskLevel === "FORBIDDEN"
        ? [110.0, 155.56, 207.65]
        : riskLevel === "CAUTION"
        ? [220.0, 277.18, 329.63]
        : [261.63, 329.63, 392.0];

    freqs.forEach((freq) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = riskLevel === "FORBIDDEN" ? "sawtooth" : "sine";
      osc.frequency.setValueAtTime(freq, now);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(riskLevel === "FORBIDDEN" ? 420 : 1200, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.04, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + 0.65);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.68);
    });
  }
}

const seanceAudio = new SeanceAudio();

let SQL = null;
let db = null;
let activeTableName = null;
let animationRunId = 0;
let planchettePos = { x: 500, y: 506 };

function setPlanchetteTransform(x, y, angleDeg = 0) {
  const el = document.getElementById("planchette");
  if (!el) return;
  planchettePos = { x, y };
  el.setAttribute("transform", `translate(${x.toFixed(2)}, ${y.toFixed(2)}) rotate(${angleDeg.toFixed(2)})`);
}

function clearBoardHighlights() {
  document.querySelectorAll(".board-token.active").forEach((node) => {
    node.classList.remove("active");
  });
}

function highlightBoardToken(token) {
  clearBoardHighlights();
  if (!token || token === " ") return;
  const target = document.querySelector(`.board-token[data-token="${CSS.escape(token)}"]`);
  if (target) {
    target.classList.add("active");
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function animateSegment(fromX, fromY, toX, toY, durationMs, runId) {
  return new Promise((resolve) => {
    const start = performance.now();

    function frame(now) {
      if (runId !== animationRunId) {
        resolve(false);
        return;
      }
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      const curX = fromX + (toX - fromX) * ease;
      const curY = fromY + (toY - fromY) * ease;
      const tilt = Math.sin(t * Math.PI) * 5.5;

      setPlanchetteTransform(curX, curY, tilt);

      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        setPlanchetteTransform(toX, toY, 0);
        resolve(true);
      }
    }

    requestAnimationFrame(frame);
  });
}

async function animatePlanchette(waypoints, riskLevel = "SAFE") {
  const runId = ++animationRunId;
  const transcriptEl = document.getElementById("spirit-transcript");
  if (transcriptEl) {
    transcriptEl.textContent = "";
  }
  clearBoardHighlights();
  seanceAudio.playVerdictChord(riskLevel);

  if (!Array.isArray(waypoints) || waypoints.length === 0) {
    return;
  }

  for (const wp of waypoints) {
    if (runId !== animationRunId) return;

    const targetX = Number(wp.x) * 10;
    const targetY = Number(wp.y) * 6.5;

    seanceAudio.playGlideTone(0.26);
    const completed = await animateSegment(planchettePos.x, planchettePos.y, targetX, targetY, 290, runId);
    if (!completed || runId !== animationRunId) return;

    highlightBoardToken(wp.token);
    seanceAudio.playLetterChime(wp.token);

    if (transcriptEl) {
      if (wp.token === " ") {
        transcriptEl.textContent += " ";
      } else if (wp.token.length > 1) {
        const prefix = transcriptEl.textContent.trim().length > 0 ? " • " : "";
        transcriptEl.textContent += `${prefix}${wp.token}`;
      } else {
        transcriptEl.textContent += wp.token;
      }
    }

    await sleep(170);
  }
}

function updateRiskUI(riskLevel, warnings = [], summaryMessage = "") {
  const badge = document.getElementById("risk-badge");
  const diagBox = document.getElementById("diagnostic-warnings");
  const level = (riskLevel || "SAFE").toUpperCase();

  if (badge) {
    badge.textContent = level;
    badge.className = "risk-badge";
    if (level === "FORBIDDEN") badge.classList.add("risk-forbidden");
    else if (level === "CAUTION") badge.classList.add("risk-caution");
    else badge.classList.add("risk-safe");
  }

  if (diagBox) {
    diagBox.className = "diagnostic-box";
    if (level === "FORBIDDEN") diagBox.classList.add("diag-forbidden");
    else if (level === "CAUTION") diagBox.classList.add("diag-caution");
    else diagBox.classList.add("diag-safe");

    if (warnings && warnings.length > 0) {
      diagBox.textContent = warnings.join(" ");
    } else if (summaryMessage) {
      diagBox.textContent = summaryMessage;
    } else {
      diagBox.textContent = "The spirits approve this incantation. Query executed in WASM SQLite.";
    }
  }
}

function renderSchemaBadges(columns) {
  const container = document.getElementById("schema-badges");
  if (!container) return;
  container.innerHTML = "";

  columns.forEach((col) => {
    const badge = document.createElement("span");
    badge.className = "schema-chip";

    const nameEl = document.createElement("strong");
    nameEl.textContent = col.name;

    const typeText = document.createTextNode(` • ${col.sql_type}`);
    badge.appendChild(nameEl);
    badge.appendChild(typeText);
    container.appendChild(badge);
  });
}

function updatePresetChipsForTable(tableName) {
  const chipsContainer = document.getElementById("preset-queries");
  if (!chipsContainer) return;

  const chips = chipsContainer.querySelectorAll(".chip-btn");
  if (tableName === "haunted_lab") {
    const defaults = [
      { label: "Unresolved Anomalies", sql: "SELECT * FROM haunted_lab WHERE resolved = 0;" },
      { label: "Room Averages", sql: "SELECT room_code, ROUND(AVG(temperature_c), 1) AS avg_temp FROM haunted_lab GROUP BY room_code;" },
      { label: "Forbidden Ritual", sql: "DROP TABLE haunted_lab;" },
    ];
    chips.forEach((chip, idx) => {
      if (defaults[idx]) {
        chip.textContent = defaults[idx].label;
        chip.dataset.sql = defaults[idx].sql;
      }
    });
    return;
  }

  const safeTable = `"${tableName.replace(/"/g, '""')}"`;
  const customPresets = [
    { label: "Preview Top 15", sql: `SELECT * FROM ${safeTable} LIMIT 15;` },
    { label: "Count Records", sql: `SELECT COUNT(*) AS total_records FROM ${safeTable};` },
    { label: "Forbidden Ritual", sql: `DROP TABLE ${safeTable};` },
  ];

  chips.forEach((chip, idx) => {
    if (customPresets[idx]) {
      chip.textContent = customPresets[idx].label;
      chip.dataset.sql = customPresets[idx].sql;
    }
  });
}

function renderResultsMessage(message) {
  const container = document.getElementById("results-container");
  const countPill = document.getElementById("result-row-count");
  if (countPill) countPill.textContent = "0 rows";
  if (!container) return;

  container.innerHTML = "";
  const p = document.createElement("p");
  p.className = "empty-state";
  p.textContent = message;
  container.appendChild(p);
}

function renderQueryResultSets(resultSets) {
  const container = document.getElementById("results-container");
  const countPill = document.getElementById("result-row-count");
  if (!container) return;

  if (!resultSets || resultSets.length === 0) {
    const modified = db ? db.getRowsModified() : 0;
    renderResultsMessage(`Incantation complete. Rows modified in WASM SQLite: ${modified}.`);
    return;
  }

  const { columns, values } = resultSets[0];
  if (countPill) {
    countPill.textContent = `${values.length} row${values.length === 1 ? "" : "s"}`;
  }

  container.innerHTML = "";
  const table = document.createElement("table");
  table.className = "seance-table";

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  columns.forEach((colName) => {
    const th = document.createElement("th");
    th.textContent = colName;
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  values.forEach((row) => {
    const tr = document.createElement("tr");
    row.forEach((cell) => {
      const td = document.createElement("td");
      td.textContent = cell === null || cell === undefined ? "NULL" : String(cell);
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  container.appendChild(table);
}

function loadParsedDatasetIntoWasm(dataset) {
  if (!SQL) return;
  if (db) {
    db.close();
  }
  db = new SQL.Database();

  activeTableName = dataset.table_name;
  const quotedTable = `"${activeTableName.replace(/"/g, '""')}"`;

  const colDefs = dataset.columns
    .map((col) => `"${col.name.replace(/"/g, '""')}" ${col.sql_type}`)
    .join(", ");

  db.run(`CREATE TABLE ${quotedTable} (${colDefs});`);

  const placeholders = dataset.columns.map(() => "?").join(", ");
  const stmt = db.prepare(`INSERT INTO ${quotedTable} VALUES (${placeholders});`);

  for (const row of dataset.rows) {
    const coerced = dataset.columns.map((col, idx) => {
      const raw = row[idx] !== undefined ? String(row[idx]).trim() : "";
      if (raw === "") {
        return col.sql_type === "TEXT" ? "" : null;
      }
      if (col.sql_type === "INTEGER") {
        const parsed = Number.parseInt(raw, 10);
        return Number.isNaN(parsed) ? null : parsed;
      }
      if (col.sql_type === "REAL") {
        const parsed = Number.parseFloat(raw);
        return Number.isFinite(parsed) ? parsed : null;
      }
      return raw;
    });
    stmt.run(coerced);
  }
  stmt.free();

  const tablePill = document.getElementById("active-table-name");
  if (tablePill) {
    tablePill.textContent = `ACTIVE: ${activeTableName} • ${dataset.row_count} ROWS`;
  }

  renderSchemaBadges(dataset.columns);
  updatePresetChipsForTable(activeTableName);
}

async function loadSampleDataset() {
  try {
    const resp = await fetch("/api/sample-dataset");
    if (!resp.ok) {
      throw new Error(`Failed to summon sample dataset (${resp.status})`);
    }
    const dataset = await resp.json();
    loadParsedDatasetIntoWasm(dataset);

    const editor = document.getElementById("sql-editor");
    const defaultSql = "SELECT * FROM haunted_lab WHERE resolved = 0;";
    if (editor) {
      editor.value = defaultSql;
    }
    setActiveChipBySql(defaultSql);
    await executeSeanceQuery();
  } catch (err) {
    updateRiskUI("FORBIDDEN", [err.message || "Unable to load Haunted Lab DB."]);
  }
}

async function handleCsvUpload(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  try {
    const formData = new FormData();
    formData.append("file", file);

    const resp = await fetch("/api/parse-csv", {
      method: "POST",
      body: formData,
    });
    const payload = await resp.json();
    if (!resp.ok) {
      throw new Error(payload.detail || "Invalid CSV file.");
    }

    loadParsedDatasetIntoWasm(payload);
    const initialSql = `SELECT * FROM "${payload.table_name}" LIMIT 15;`;
    const editor = document.getElementById("sql-editor");
    if (editor) {
      editor.value = initialSql;
    }
    setActiveChipBySql(initialSql);
    await executeSeanceQuery();
  } catch (err) {
    updateRiskUI("FORBIDDEN", [err.message || "CSV upload failed."]);
    renderResultsMessage("The spirits rejected the offered CSV file.");
  } finally {
    event.target.value = "";
  }
}

function setActiveChipBySql(sqlText) {
  const normalized = sqlText.trim();
  document.querySelectorAll(".chip-btn").forEach((btn) => {
    btn.classList.toggle("active", (btn.dataset.sql || "").trim() === normalized);
  });
}

async function executeSeanceQuery() {
  const editor = document.getElementById("sql-editor");
  const sql = editor ? editor.value.trim() : "";

  try {
    const resp = await fetch("/api/diagnose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sql }),
    });
    if (!resp.ok) {
      throw new Error(`Diagnostic service error (${resp.status})`);
    }
    const diagnosis = await resp.json();

    updateRiskUI(diagnosis.risk_level, diagnosis.warnings, `Spirit Verdict: ${diagnosis.spirit_message}`);
    animatePlanchette(diagnosis.waypoints, diagnosis.risk_level);

    if (!diagnosis.is_valid || diagnosis.risk_level === "FORBIDDEN") {
      renderResultsMessage("FORBIDDEN RITUAL BLOCKED — Execution halted before reaching WASM SQLite.");
      return;
    }

    if (!db) {
      renderResultsMessage("No active database loaded. Click 'Summon Haunted Lab DB' or upload a CSV.");
      return;
    }

    try {
      const results = db.exec(sql);
      renderQueryResultSets(results);
    } catch (sqliteErr) {
      updateRiskUI("FORBIDDEN", [`SQLite Runtime Error: ${sqliteErr.message}`]);
      renderResultsMessage(`SQLite rejected query: ${sqliteErr.message}`);
    }
  } catch (err) {
    updateRiskUI("FORBIDDEN", [err.message || "Diagnostic connection failed."]);
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  const statusEl = document.getElementById("wasm-status");
  const audioBtn = document.getElementById("btn-audio");
  const sampleBtn = document.getElementById("btn-load-sample");
  const csvInput = document.getElementById("csv-upload");
  const runBtn = document.getElementById("btn-run-sql");
  const sqlEditor = document.getElementById("sql-editor");

  setPlanchetteTransform(500, 506, 0);

  if (audioBtn) {
    audioBtn.addEventListener("click", () => {
      const isOn = seanceAudio.toggle();
      audioBtn.textContent = `Audio: ${isOn ? "ON" : "OFF"}`;
      audioBtn.setAttribute("aria-pressed", String(isOn));
    });
  }

  if (sampleBtn) {
    sampleBtn.addEventListener("click", () => {
      seanceAudio.ensureContext();
      loadSampleDataset();
    });
  }

  if (csvInput) {
    csvInput.addEventListener("change", handleCsvUpload);
  }

  if (runBtn) {
    runBtn.addEventListener("click", () => {
      seanceAudio.ensureContext();
      executeSeanceQuery();
    });
  }

  if (sqlEditor) {
    sqlEditor.addEventListener("input", () => setActiveChipBySql(sqlEditor.value));
    sqlEditor.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        seanceAudio.ensureContext();
        executeSeanceQuery();
      }
    });
  }

  document.querySelectorAll(".chip-btn").forEach((chip) => {
    chip.addEventListener("click", () => {
      seanceAudio.ensureContext();
      const chosenSql = chip.dataset.sql || "";
      if (sqlEditor) {
        sqlEditor.value = chosenSql;
      }
      setActiveChipBySql(chosenSql);
      executeSeanceQuery();
    });
  });

  try {
    SQL = await window.initSqlJs({
      locateFile: (file) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.11.0/${file}`,
    });
    if (statusEl) {
      statusEl.textContent = "WASM: READY";
      statusEl.classList.remove("status-loading");
      statusEl.classList.add("status-ready");
    }
    await loadSampleDataset();
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = "WASM: ERROR";
    }
    updateRiskUI("FORBIDDEN", [`Failed to initialize WebAssembly SQLite: ${err.message}`]);
  }
});