/* global initSqlJs */

"use strict";

const WASM_CDN = "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.11.0/";
const SVG_WIDTH = 1000;
const SVG_HEIGHT = 650;

const elements = {
  wasmStatus: document.querySelector("#wasm-status"),
  audioButton: document.querySelector("#btn-audio"),
  loadSampleButton: document.querySelector("#btn-load-sample"),
  upload: document.querySelector("#csv-upload"),
  activeTable: document.querySelector("#active-table-name"),
  schemaBadges: document.querySelector("#schema-badges"),
  presets: document.querySelector("#preset-queries"),
  editor: document.querySelector("#sql-editor"),
  runButton: document.querySelector("#btn-run-sql"),
  warnings: document.querySelector("#diagnostic-warnings"),
  results: document.querySelector("#results-container"),
  transcript: document.querySelector("#spirit-transcript"),
  riskBadge: document.querySelector("#risk-badge"),
  planchette: document.querySelector("#planchette"),
  board: document.querySelector("#ouija-board"),
};

const state = {
  SQL: null,
  db: null,
  tableName: null,
  animationId: 0,
  audioEnabled: true,
  audioContext: null,
  ambientGain: null,
  ambientOscillator: null,
};

const boardTokens = new Map(
  [...document.querySelectorAll(".board-token")].map((node) => [node.dataset.token, node]),
);

function setStatus(message) {
  elements.wasmStatus.textContent = message;
}

function quoteIdentifier(name) {
  return `"${String(name).replaceAll('"', '""')}"`;
}

function setRiskBadge(riskLevel) {
  const risk = String(riskLevel || "SAFE").toUpperCase();
  elements.riskBadge.textContent = risk;
  elements.riskBadge.className = `risk-badge ${risk.toLowerCase()}`;
}

function setWarnings(title, messages = []) {
  elements.warnings.replaceChildren();
  const heading = document.createElement("strong");
  heading.textContent = title;
  elements.warnings.append(heading);

  const entries = messages.length ? messages : ["No disturbances detected."];
  for (const message of entries) {
    const line = document.createElement("span");
    line.textContent = message;
    elements.warnings.append(line);
  }
}

function setResultsMessage(message) {
  const paragraph = document.createElement("p");
  paragraph.className = "empty-results";
  paragraph.textContent = message;
  elements.results.replaceChildren(paragraph);
}

function renderSchema(columns) {
  elements.schemaBadges.replaceChildren();
  for (const column of columns) {
    const badge = document.createElement("span");
    badge.className = "schema-badge";
    badge.textContent = `${column.name} · ${column.sql_type}`;
    elements.schemaBadges.append(badge);
  }
}

function renderPresets(presets) {
  elements.presets.replaceChildren();
  for (const preset of presets || []) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = preset.label;
    button.addEventListener("click", () => {
      unlockAudio();
      elements.editor.value = preset.sql;
      runSql();
    });
    elements.presets.append(button);
  }
}

function normaliseValue(value, sqlType) {
  if (value === "") return null;
  if (sqlType === "INTEGER") return Number.parseInt(value, 10);
  if (sqlType === "REAL") return Number.parseFloat(value);
  return value;
}

function loadDataset(dataset) {
  if (!state.SQL) throw new Error("SQLite WebAssembly has not finished loading.");
  if (!dataset.columns?.length) throw new Error("The CSV has no usable columns.");

  state.db?.close();
  state.db = new state.SQL.Database();
  state.tableName = dataset.table_name;

  const columnDefinitions = dataset.columns
    .map((column) => `${quoteIdentifier(column.name)} ${column.sql_type}`)
    .join(", ");
  state.db.run(`CREATE TABLE ${quoteIdentifier(dataset.table_name)} (${columnDefinitions});`);

  const placeholders = dataset.columns.map(() => "?").join(", ");
  const statement = state.db.prepare(
    `INSERT INTO ${quoteIdentifier(dataset.table_name)} VALUES (${placeholders});`,
  );
  try {
    for (const row of dataset.rows) {
      statement.run(
        dataset.columns.map((column, index) => normaliseValue(row[index], column.sql_type)),
      );
    }
  } finally {
    statement.free();
  }

  elements.activeTable.textContent = `ACTIVE: ${dataset.table_name} · ${dataset.row_count} ROWS`;
  renderSchema(dataset.columns);
  renderPresets(dataset.preset_queries);
  setResultsMessage(`${dataset.row_count} records materialized in ${dataset.table_name}.`);
}

async function readError(response) {
  try {
    const payload = await response.json();
    return payload.detail || "The service returned an unknown error.";
  } catch {
    return "The service returned an unreadable error.";
  }
}

async function loadSampleDataset() {
  if (!state.SQL) return;
  setStatus("WASM: SUMMONING LAB");
  try {
    const response = await fetch("/api/sample-dataset");
    if (!response.ok) throw new Error(await readError(response));
    loadDataset(await response.json());
    setStatus("WASM: READY");
    setWarnings("HAUNTED LAB CONNECTED", ["The in-browser SQLite séance is ready."]);
  } catch (error) {
    setStatus("WASM: DATA ERROR");
    setWarnings("SUMMONING FAILED", [error.message]);
    setResultsMessage("The haunted lab dataset could not be loaded.");
  }
}

async function uploadCsv(file) {
  if (!file) return;
  if (!state.SQL) {
    setWarnings("WASM NOT READY", ["Please wait for the SQLite engine to awaken."]);
    return;
  }

  const formData = new FormData();
  formData.append("file", file);
  setStatus("WASM: READING CSV");
  try {
    const response = await fetch("/api/parse-csv", { method: "POST", body: formData });
    if (!response.ok) throw new Error(await readError(response));
    loadDataset(await response.json());
    setStatus("WASM: READY");
    setWarnings("CSV MANIFESTED", ["The supplied CSV now inhabits browser memory."]);
  } catch (error) {
    setStatus("WASM: READY");
    setWarnings("CSV REJECTED", [error.message]);
    setResultsMessage("No CSV data was loaded.");
  } finally {
    elements.upload.value = "";
  }
}

function renderQueryResults(resultSets) {
  if (!resultSets.length) {
    setResultsMessage("The spirits acknowledge the statement. No rows returned.");
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const resultSet of resultSets) {
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");
    for (const column of resultSet.columns) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = column;
      headerRow.append(cell);
    }
    thead.append(headerRow);
    table.append(thead);

    const tbody = document.createElement("tbody");
    for (const values of resultSet.values) {
      const row = document.createElement("tr");
      for (const value of values) {
        const cell = document.createElement("td");
        cell.textContent = value === null ? "NULL" : String(value);
        row.append(cell);
      }
      tbody.append(row);
    }
    table.append(tbody);
    fragment.append(table);
  }
  elements.results.replaceChildren(fragment);
}

function clearActiveToken() {
  for (const token of boardTokens.values()) token.classList.remove("active");
}

function positionPlanchette(x, y) {
  const mappedX = Number(x) * (SVG_WIDTH / 100);
  const mappedY = Number(y) * (SVG_HEIGHT / 100);
  elements.planchette.setAttribute("transform", `translate(${mappedX}, ${mappedY})`);
}

function animateBetween(start, end, animationId) {
  const duration = 360;
  const startTime = performance.now();
  return new Promise((resolve) => {
    const tick = (now) => {
      if (animationId !== state.animationId) return resolve(false);
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - (1 - progress) ** 3;
      positionPlanchette(
        start.x + (end.x - start.x) * eased,
        start.y + (end.y - start.y) * eased,
      );
      if (progress < 1) requestAnimationFrame(tick);
      else resolve(true);
    };
    requestAnimationFrame(tick);
  });
}

async function animateWaypoints(waypoints) {
  const animationId = ++state.animationId;
  clearActiveToken();
  elements.transcript.textContent = "";
  let previous = { x: 50, y: 86 };
  let transcript = "";

  for (const waypoint of waypoints || []) {
    if (!(await animateBetween(previous, waypoint, animationId))) return;
    if (animationId !== state.animationId) return;

    clearActiveToken();
    boardTokens.get(waypoint.token)?.classList.add("active");
    if (waypoint.token === "GOODBYE") {
      transcript += transcript ? " • GOODBYE" : "GOODBYE";
    } else {
      transcript += waypoint.token;
    }
    elements.transcript.textContent = transcript || "…";
    playMovementSound();
    previous = waypoint;
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
}

async function diagnose(sql) {
  const response = await fetch("/api/diagnose", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sql }),
  });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

async function runSql() {
  unlockAudio();
  const sql = elements.editor.value.trim();
  try {
    const analysis = await diagnose(sql);
    setRiskBadge(analysis.risk_level);
    setWarnings(
      `${analysis.risk_level} · ${analysis.spirit_message}`,
      analysis.warnings,
    );
    playVerdictTone(analysis.risk_level);
    await animateWaypoints(analysis.waypoints);

    if (!analysis.is_valid || analysis.risk_level === "FORBIDDEN") {
      setResultsMessage("The ward prevents this query from reaching SQLite.");
      return;
    }
    if (!state.db) {
      setResultsMessage("Summon a dataset before asking SQLite a question.");
      return;
    }

    try {
      renderQueryResults(state.db.exec(sql));
    } catch (error) {
      setWarnings("SQLITE RESISTS", [error.message]);
      setResultsMessage(`SQLite error: ${error.message}`);
    }
  } catch (error) {
    setRiskBadge("FORBIDDEN");
    setWarnings("DIAGNOSTIC FAILED", [error.message]);
    setResultsMessage("The diagnostic service could not interpret that query.");
  }
}

function unlockAudio() {
  if (!state.audioEnabled) return;
  if (!state.audioContext) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    state.audioContext = new AudioContext();
    state.ambientGain = state.audioContext.createGain();
    state.ambientGain.gain.value = 0.018;
    state.ambientGain.connect(state.audioContext.destination);
    state.ambientOscillator = state.audioContext.createOscillator();
    state.ambientOscillator.type = "sine";
    state.ambientOscillator.frequency.value = 54;
    state.ambientOscillator.connect(state.ambientGain);
    state.ambientOscillator.start();
  }
  state.audioContext.resume?.();
}

function playTone(frequency, duration, type = "sine", volume = 0.05) {
  if (!state.audioEnabled || !state.audioContext || state.audioContext.state !== "running") return;
  const now = state.audioContext.currentTime;
  const oscillator = state.audioContext.createOscillator();
  const gain = state.audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(gain).connect(state.audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.03);
}

function playMovementSound() {
  playTone(190, 0.11, "triangle", 0.022);
}

function playVerdictTone(riskLevel) {
  const tones = {
    SAFE: [392, 0.14, "sine", 0.04],
    CAUTION: [261.63, 0.2, "triangle", 0.045],
    FORBIDDEN: [110, 0.28, "sawtooth", 0.028],
  };
  playTone(...(tones[riskLevel] || tones.FORBIDDEN));
}

function toggleAudio() {
  state.audioEnabled = !state.audioEnabled;
  elements.audioButton.textContent = `Audio: ${state.audioEnabled ? "ON" : "OFF"}`;
  elements.audioButton.setAttribute("aria-pressed", String(state.audioEnabled));
  if (state.audioEnabled) {
    unlockAudio();
    playTone(330, 0.13, "sine", 0.04);
  }
}

async function start() {
  try {
    state.SQL = await initSqlJs({ locateFile: (file) => `${WASM_CDN}${file}` });
    setStatus("WASM: READY");
    await loadSampleDataset();
  } catch (error) {
    setStatus("WASM: UNAVAILABLE");
    setWarnings("WASM FAILED TO AWAKEN", [error.message]);
    setResultsMessage("SQLite WebAssembly could not be initialized.");
  }
}

elements.loadSampleButton.addEventListener("click", () => {
  unlockAudio();
  loadSampleDataset();
});
elements.upload.addEventListener("change", (event) => {
  unlockAudio();
  uploadCsv(event.target.files?.[0]);
});
elements.runButton.addEventListener("click", runSql);
elements.audioButton.addEventListener("click", toggleAudio);
elements.editor.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    runSql();
  }
});

start();
