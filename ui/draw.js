const canvas = document.getElementById("previewCanvas");
const ctx = canvas.getContext("2d");
const input = document.getElementById("gcodeInput");
const statusEl = document.getElementById("status");
const summaryEl = document.getElementById("previewSummary");
const warningEl = document.getElementById("previewWarning");
const connectionLabel = document.getElementById("connectionLabel");
const connectionDot = document.getElementById("connectionDot");
let port = null;
let writer = null;
let reader = null;
let pendingReply = null;
let serialQueue = Promise.resolve();
let activeView = "program";
let activeScreenId = "programRunScreen";
let viewBounds;
let zoomDrag = null;
const AREA_MM = 300;
const MM_PER_INCH = 25.4;
const AREA_IN = AREA_MM / MM_PER_INCH;
viewBounds = { minX: 0, maxX: AREA_MM, minY: 0, maxY: AREA_MM };

function setStatus(message) { statusEl.textContent = message; }

function queueSerial(task) {
  const result = serialQueue.then(task);
  serialQueue = result.catch(() => {});
  return result;
}

function showView(view) {
  activeView = view;
  const jog = view === "jog";
  document.getElementById("programPanel").classList.toggle("is-hidden", jog);
  document.getElementById("jogPanel").classList.toggle("is-hidden", !jog);
  document.getElementById("programTab").classList.toggle("active", !jog);
  document.getElementById("jogTab").classList.toggle("active", jog);
  document.getElementById("programTab").setAttribute("aria-selected", String(!jog));
  document.getElementById("jogTab").setAttribute("aria-selected", String(jog));
  document.getElementById(jog ? "jogPanel" : "programPanel").focus({ preventScroll: true });
}

function updateCoordinates(line) {
  const values = {};
  for (const axis of ["X", "Y", "Z"]) {
    const found = line.match(new RegExp(`${axis}:\\s*(-?\\d+(?:\\.\\d+)?)`, "i"));
    if (found) values[axis] = Number(found[1]);
  }
  for (const axis of Object.keys(values)) {
    document.querySelectorAll(`[data-coordinate="${axis}"]`).forEach((node) => { node.textContent = (values[axis] / MM_PER_INCH).toFixed(3); });
  }
  if (Object.keys(values).length === 3) document.getElementById("diagPosition").textContent = `X ${ (values.X / MM_PER_INCH).toFixed(3)}  Y ${(values.Y / MM_PER_INCH).toFixed(3)}  Z ${(values.Z / MM_PER_INCH).toFixed(3)} in`;
}

function updateTuning(line) {
  const found = line.match(/TUNE X=([\d.]+) Y=([\d.]+) Z=([\d.]+)/i);
  if (!found) return;
  ["X", "Y", "Z"].forEach((axis, index) => {
    const stepsPerInch = Number(found[index + 1]);
    document.querySelectorAll(`[data-tune="${axis}"]`).forEach((node) => { node.textContent = stepsPerInch.toFixed(2); });
  });
}

function switchScreen(screenId) {
  const toolpath = screenId === "toolpathScreen";
  const actualScreen = toolpath ? "programRunScreen" : screenId;
  activeScreenId = actualScreen;
  document.querySelectorAll(".app-screen").forEach((screen) => screen.classList.toggle("active", screen.id === actualScreen));
  document.getElementById("programRunScreen").classList.toggle("toolpath-mode", toolpath);
  document.querySelectorAll(".mach-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.screen === screenId));
  if (actualScreen === "mdiScreen") document.getElementById("mdiInput").focus();
  if (toolpath) resizeCanvas();
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width * ratio));
  canvas.height = Math.max(1, Math.round(rect.height * ratio));
  renderPreview();
}

function getPlotRect() {
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.width, height = canvas.height;
  const pad = 34 * ratio;
  const size = Math.max(1, Math.min(width - pad * 2, height - pad * 2));
  return { left: (width - size) / 2, top: (height - size) / 2, size, ratio };
}

function fitRange(center, span, min, max) {
  span = Math.min(max - min, Math.max(0.1, span));
  let low = center - span / 2;
  if (low < min) low = min;
  if (low + span > max) low = max - span;
  return [low, low + span];
}

function parsePreview(source) {
  let position = { x: 0, y: 0, z: 0 };
  let absolute = true;
  let motion = null;
  let unitScale = MM_PER_INCH;
  const segments = [];
  let invalid = false;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.replace(/\([^)]*\)/g, "").split(";")[0].trim().toUpperCase();
    if (!line) continue;
    const g = line.match(/(?:^|\s)G\s*(-?\d+(?:\.\d+)?)/);
    if (g) {
      const code = Number(g[1]);
      if (code === 90) { absolute = true; continue; }
      else if (code === 91) { absolute = false; continue; }
      else if (code === 20) { unitScale = MM_PER_INCH; continue; }
      else if (code === 21) { unitScale = 1; continue; }
      else if (code === 0 || code === 1) motion = code;
      else if (code === 92) {
        for (const axis of ["X", "Y", "Z"]) {
          const found = line.match(new RegExp(`(?:^|\\s)${axis}\\s*(-?\\d+(?:\\.\\d+)?)`));
          if (found) position[axis.toLowerCase()] = Number(found[1]) * unitScale;
        }
        continue;
      }
    }
    const next = { ...position };
    for (const axis of ["X", "Y", "Z"]) {
      const found = line.match(new RegExp(`(?:^|\\s)${axis}\\s*(-?\\d+(?:\\.\\d+)?)`));
      if (found) {
        const key = axis.toLowerCase();
        const amount = Number(found[1]) * unitScale;
        next[key] = absolute ? amount : position[key] + amount;
      }
    }
    const moved = next.x !== position.x || next.y !== position.y || next.z !== position.z;
    if (moved && ((g && (motion === 0 || motion === 1)) || (!g && motion !== null))) {
      const outside = next.x < 0 || next.x > AREA_MM || next.y < 0 || next.y > AREA_MM || position.x < 0 || position.x > AREA_MM || position.y < 0 || position.y > AREA_MM;
      if (outside) invalid = true;
      segments.push({ from: { ...position }, to: next, rapid: motion === 0, outside });
    }
    position = next;
  }
  return { segments, invalid };
}

function renderPreview() {
  if (!ctx) return;
  const width = canvas.width, height = canvas.height;
  if (!width || !height) return;
  const ratio = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#080d12";
  ctx.fillRect(0, 0, width, height);
  const { left, top, size } = getPlotRect();
  const rangeX = viewBounds.maxX - viewBounds.minX;
  const rangeY = viewBounds.maxY - viewBounds.minY;
  const px = (x) => left + ((x - viewBounds.minX) / rangeX) * size;
  const py = (y) => top + size - ((y - viewBounds.minY) / rangeY) * size;

  ctx.fillStyle = "#101b24";
  ctx.fillRect(left, top, size, size);
  ctx.save();
  ctx.beginPath(); ctx.rect(left, top, size, size); ctx.clip();
  ctx.strokeStyle = "#243642";
  ctx.lineWidth = Math.max(1, ratio);
  const gridStartX = Math.floor(viewBounds.minX / 25.4) * 25.4;
  const gridStartY = Math.floor(viewBounds.minY / 25.4) * 25.4;
  for (let mm = gridStartX; mm <= viewBounds.maxX; mm += 25.4) {
    ctx.beginPath(); ctx.moveTo(px(mm), top); ctx.lineTo(px(mm), top + size); ctx.stroke();
  }
  for (let mm = gridStartY; mm <= viewBounds.maxY; mm += 25.4) {
    ctx.beginPath(); ctx.moveTo(left, py(mm)); ctx.lineTo(left + size, py(mm)); ctx.stroke();
  }
  ctx.strokeStyle = "#91a5b3";
  ctx.lineWidth = 2 * ratio;
  ctx.strokeRect(px(0), py(AREA_MM), px(AREA_MM) - px(0), py(0) - py(AREA_MM));
  ctx.restore();
  ctx.fillStyle = "#b5c3cc";
  ctx.font = `600 ${12 * ratio}px system-ui`;
  ctx.textAlign = "center";
  for (let inch = Math.ceil(viewBounds.minX / MM_PER_INCH); inch <= Math.floor(viewBounds.maxX / MM_PER_INCH); inch += 1) ctx.fillText(String(inch), px(inch * MM_PER_INCH), top + size + 22 * ratio);
  ctx.textAlign = "right";
  for (let inch = Math.ceil(viewBounds.minY / MM_PER_INCH); inch <= Math.floor(viewBounds.maxY / MM_PER_INCH); inch += 1) ctx.fillText(String(inch), left - 9 * ratio, py(inch * MM_PER_INCH) + 4 * ratio);
  ctx.textAlign = "left";
  ctx.fillStyle = "#d2dde4";
  ctx.font = `700 ${13 * ratio}px system-ui`;
  ctx.fillText("X (in)", left + size - 42 * ratio, top + size + 43 * ratio);
  ctx.save(); ctx.translate(left - 42 * ratio, top + 42 * ratio); ctx.rotate(-Math.PI / 2); ctx.fillText("Y (in)", 0, 0); ctx.restore();

  const { segments, invalid } = parsePreview(input.value);
  let rapidCount = 0, feedCount = 0;
  ctx.save(); ctx.beginPath(); ctx.rect(left, top, size, size); ctx.clip();
  for (const segment of segments) {
    if (segment.rapid) rapidCount++; else feedCount++;
    ctx.beginPath(); ctx.moveTo(px(segment.from.x), py(segment.from.y)); ctx.lineTo(px(segment.to.x), py(segment.to.y));
    ctx.lineWidth = (segment.rapid ? 2 : 3) * ratio;
    ctx.setLineDash(segment.rapid ? [6 * ratio, 5 * ratio] : []);
    ctx.strokeStyle = segment.outside ? "#ff5252" : segment.rapid ? "#95a5b0" : segment.to.z < 0 ? "#ffc34d" : "#46a9ff";
    ctx.stroke();
  }
  ctx.restore();
  ctx.setLineDash([]);
  if (segments.length) {
    const start = segments[0].from, end = segments[segments.length - 1].to;
    ctx.fillStyle = "#51e083"; ctx.beginPath(); ctx.arc(px(start.x), py(start.y), 5 * ratio, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#d18bff"; ctx.beginPath(); ctx.arc(px(end.x), py(end.y), 5 * ratio, 0, Math.PI * 2); ctx.fill();
  }
  if (zoomDrag) {
    const x = Math.min(zoomDrag.startX, zoomDrag.currentX) * ratio;
    const y = Math.min(zoomDrag.startY, zoomDrag.currentY) * ratio;
    const w = Math.abs(zoomDrag.currentX - zoomDrag.startX) * ratio;
    const h = Math.abs(zoomDrag.currentY - zoomDrag.startY) * ratio;
    ctx.fillStyle = "rgba(37, 99, 235, 0.16)"; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 2 * ratio; ctx.setLineDash([]); ctx.strokeRect(x, y, w, h);
  }
  summaryEl.textContent = segments.length ? `${segments.length} moves · ${feedCount} feed · ${rapidCount} rapid` : "No XY toolpath to preview";
  warningEl.textContent = invalid ? "Some XY moves go outside the 11.81 x 11.81 in work area. Those moves will be rejected by the controller." : "";
  warningEl.classList.toggle("is-hidden", !invalid);
}

async function sendLine(line) {
  if (!writer || !reader) throw new Error("Connect to the Arduino first.");
  const response = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pendingReply = null; reject(new Error(`No response for ${line}`)); }, 120000);
    pendingReply = (text) => { clearTimeout(timer); pendingReply = null; text.toLowerCase().startsWith("error") ? reject(new Error(text)) : resolve(text); };
  });
  await writer.write(new TextEncoder().encode(`${line}\n`));
  await response;
}

async function readResponses() {
  const decoder = new TextDecoder();
  let buffer = "";
  while (reader) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/); buffer = lines.pop();
    for (const line of lines) {
      if (!line) continue;
      updateCoordinates(line);
      updateTuning(line);
      document.getElementById("diagReply").textContent = line;
      if (pendingReply && (/^ok\b/i.test(line) || /^error\b/i.test(line) || /X:.*Y:.*Z:/i.test(line) || /^TUNE\b/i.test(line))) pendingReply(line);
    }
  }
}

async function connect() {
  if (!("serial" in navigator)) throw new Error("Web Serial needs Chrome or Edge on a secure page.");
  port = await navigator.serial.requestPort();
  await port.open({ baudRate: 9600 });
  writer = port.writable.getWriter();
  reader = port.readable.getReader();
  readResponses();
  connectionLabel.textContent = "Connected";
  document.getElementById("diagConnection").textContent = "Connected at 9600 baud";
  connectionDot.classList.add("connected");
  setStatus("Connected. Review the preview before running the program.");
  await queueSerial(() => sendLine("M114"));
  await queueSerial(() => sendLine("TUNE?"));
}

async function runProgram() {
  const lines = input.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) throw new Error("Load or enter G-code first.");
  if (parsePreview(input.value).invalid) throw new Error("This toolpath exceeds the configured 11.81 x 11.81 in X/Y travel.");
  if (!window.confirm(`Run ${lines.length} lines of G-code? Keep clear of the machine while it moves.`)) return;
  await queueSerial(async () => {
    for (let index = 0; index < lines.length; index++) {
      setStatus(`Running ${index + 1} of ${lines.length}: ${lines[index]}`);
      await sendLine(lines[index]);
    }
    await sendLine("M114");
  });
  setStatus("G-code finished.");
}

document.getElementById("connectButton").addEventListener("click", async () => {
  try { await connect(); } catch (error) { setStatus(`Connection failed: ${error.message}`); }
});
document.getElementById("runGcodeButton").addEventListener("click", async () => {
  try { await runProgram(); } catch (error) { setStatus(`Program stopped: ${error.message}`); }
});
document.getElementById("gcodeFileInput").addEventListener("change", async (event) => {
  const [file] = event.target.files || [];
  if (file) { input.value = await file.text(); renderPreview(); setStatus(`Loaded ${file.name}. Check the toolpath preview.`); }
});
input.addEventListener("input", renderPreview);
document.getElementById("programTab").addEventListener("click", () => showView("program"));
document.getElementById("jogTab").addEventListener("click", () => showView("jog"));
document.querySelectorAll("[data-jog]").forEach((button) => button.addEventListener("click", async () => {
  const axis = button.dataset.jog[0];
  const step = Number(document.getElementById("jogDistanceInput").value) * (button.dataset.jog[1] === "+" ? 1 : -1);
  try { await queueSerial(async () => { await sendLine("G20"); await sendLine("G91"); await sendLine(`G0 ${axis}${step}`); await sendLine("G90"); }); setStatus(`Jogged ${axis} ${step > 0 ? "+" : ""}${step} in.`); }
  catch (error) { setStatus(`Jog failed: ${error.message}`); }
}));
document.querySelectorAll("[data-zero]").forEach((button) => button.addEventListener("click", async () => {
  try { await queueSerial(() => sendLine(`ZERO${button.dataset.zero}`)); setStatus(`${button.dataset.zero} zero set at current position.`); }
  catch (error) { setStatus(`Zero failed: ${error.message}`); }
}));
document.getElementById("zeroAllButton").addEventListener("click", async () => {
  try { await queueSerial(() => sendLine("HOMEZERO")); setStatus("X, Y, and Z zeros set at the current position."); }
  catch (error) { setStatus(`Zero failed: ${error.message}`); }
});
document.getElementById("refreshPositionButton").addEventListener("click", async () => {
  try { await queueSerial(() => sendLine("M114")); setStatus("Machine coordinates updated."); }
  catch (error) { setStatus(`Position refresh failed: ${error.message}`); }
});

document.querySelectorAll(".mach-tab").forEach((tab) => tab.addEventListener("click", () => switchScreen(tab.dataset.screen)));
async function sendMdiCommand() {
  const field = document.getElementById("mdiInput");
  const command = field.value.trim();
  if (!command) return;
  try {
    await queueSerial(() => sendLine(command));
    document.getElementById("mdiStatus").textContent = `Sent: ${command}`;
  } catch (error) {
    document.getElementById("mdiStatus").textContent = `Command failed: ${error.message}`;
  }
}
document.getElementById("mdiSendButton").addEventListener("click", sendMdiCommand);
document.getElementById("mdiInput").addEventListener("keydown", (event) => { if (event.key === "Enter") sendMdiCommand(); });
document.querySelectorAll("[data-mdi]").forEach((button) => button.addEventListener("click", async () => {
  document.getElementById("mdiInput").value = button.dataset.mdi;
  await sendMdiCommand();
}));
document.getElementById("offsetZeroAllButton").addEventListener("click", async () => {
  try { await queueSerial(() => sendLine("HOMEZERO")); setStatus("X, Y, and Z work zeros set here."); }
  catch (error) { setStatus(`Zero failed: ${error.message}`); }
});
document.getElementById("diagRefreshButton").addEventListener("click", async () => {
  try { await queueSerial(() => sendLine("M114")); }
  catch (error) { document.getElementById("diagReply").textContent = error.message; }
});

document.querySelectorAll("[data-tune-test]").forEach((button) => button.addEventListener("click", async () => {
  const axis = button.dataset.tuneTest;
  const distance = Number(document.getElementById("calDistanceInput").value);
  if (!Number.isFinite(distance) || distance <= 0) { setStatus("Enter a positive test distance in inches."); return; }
  try {
    await queueSerial(async () => {
      await sendLine("G20"); await sendLine("G91"); await sendLine(`G0 ${axis}${distance}`); await sendLine("G90");
    });
    setStatus(`Moved ${axis} by ${distance.toFixed(3)} in. Measure actual travel, then save that axis calibration.`);
  } catch (error) { setStatus(`Calibration move failed: ${error.message}`); }
}));

document.querySelectorAll("[data-tune-save]").forEach((button) => button.addEventListener("click", async () => {
  const axis = button.dataset.tuneSave;
  const current = Number(document.getElementById(`tune${axis}`).textContent);
  const commanded = Number(document.getElementById("calDistanceInput").value);
  const measured = Number(document.getElementById(`measured${axis}`).value);
  if (!(current > 0) || !(commanded > 0) || !(measured > 0)) {
    setStatus(`Enter a positive measured ${axis} travel and make sure tuning is loaded.`); return;
  }
  const corrected = current * commanded / measured;
  try {
    await queueSerial(() => sendLine(`TUNE ${axis} ${corrected.toFixed(2)}`));
    setStatus(`${axis} tuning saved: ${corrected.toFixed(2)} steps/in. Value is stored in controller EEPROM.`);
  } catch (error) { setStatus(`Could not save ${axis} tuning: ${error.message}`); }
}));

function jogByKeyboard(axis, sign) {
  const button = document.querySelector(`[data-jog="${axis}${sign}"]`);
  if (button) button.click();
}

document.addEventListener("keydown", (event) => {
  if (event.altKey && !event.ctrlKey && !event.metaKey) {
    const hotkeys = { "1": "programRunScreen", "2": "mdiScreen", "4": "toolpathScreen", "5": "offsetsScreen", "6": "settingsScreen", "7": "diagnosticsScreen" };
    if (hotkeys[event.key]) { event.preventDefault(); switchScreen(hotkeys[event.key]); return; }
  }
  if (event.key === "Tab" && activeScreenId === "programRunScreen" && !document.getElementById("programRunScreen").classList.contains("toolpath-mode") && event.target.tagName !== "TEXTAREA") {
    event.preventDefault();
    showView(activeView === "jog" ? "program" : "jog");
    return;
  }
  if (activeScreenId !== "programRunScreen" || activeView !== "jog" || event.ctrlKey || event.altKey || event.metaKey) return;
  if (["INPUT", "TEXTAREA"].includes(event.target.tagName)) return;
  const keys = { ArrowLeft: ["X", "-"], ArrowRight: ["X", "+"], ArrowUp: ["Y", "+"], ArrowDown: ["Y", "-"], PageUp: ["Z", "+"], PageDown: ["Z", "-"] };
  const action = keys[event.key];
  if (!action) return;
  event.preventDefault();
  if (!event.repeat) jogByKeyboard(...action);
});
window.addEventListener("resize", resizeCanvas);
canvas.addEventListener("pointerdown", (event) => {
  const { left, top, size, ratio } = getPlotRect();
  const bounds = canvas.getBoundingClientRect();
  const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
  if (x * ratio < left || x * ratio > left + size || y * ratio < top || y * ratio > top + size) return;
  zoomDrag = { startX: x, startY: y, currentX: x, currentY: y };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (!zoomDrag) return;
  const bounds = canvas.getBoundingClientRect();
  zoomDrag.currentX = event.clientX - bounds.left;
  zoomDrag.currentY = event.clientY - bounds.top;
  renderPreview();
});
canvas.addEventListener("pointerup", (event) => {
  if (!zoomDrag) return;
  const drag = zoomDrag;
  zoomDrag = null;
  const { left, top, size, ratio } = getPlotRect();
  const x1 = Math.max(left, Math.min(left + size, Math.min(drag.startX, drag.currentX) * ratio));
  const x2 = Math.max(left, Math.min(left + size, Math.max(drag.startX, drag.currentX) * ratio));
  const y1 = Math.max(top, Math.min(top + size, Math.min(drag.startY, drag.currentY) * ratio));
  const y2 = Math.max(top, Math.min(top + size, Math.max(drag.startY, drag.currentY) * ratio));
  if (x2 - x1 < 10 * ratio || y2 - y1 < 10 * ratio) { renderPreview(); return; }
  const boxToX = (screenX) => viewBounds.minX + ((screenX - left) / size) * (viewBounds.maxX - viewBounds.minX);
  const boxToY = (screenY) => viewBounds.maxY - ((screenY - top) / size) * (viewBounds.maxY - viewBounds.minY);
  let minX = boxToX(x1), maxX = boxToX(x2), minY = boxToY(y2), maxY = boxToY(y1);
  const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
  let span = Math.max(maxX - minX, maxY - minY);
  [minX, maxX] = fitRange(centerX, span, 0, AREA_MM);
  [minY, maxY] = fitRange(centerY, span, 0, AREA_MM);
  viewBounds = { minX, maxX, minY, maxY };
  renderPreview();
  setStatus(`Zoomed to X ${ (minX / MM_PER_INCH).toFixed(2)}-${(maxX / MM_PER_INCH).toFixed(2)} in, Y ${(minY / MM_PER_INCH).toFixed(2)}-${(maxY / MM_PER_INCH).toFixed(2)} in.`);
});
canvas.addEventListener("pointercancel", () => { zoomDrag = null; renderPreview(); });
document.getElementById("resetZoomButton").addEventListener("click", () => {
  viewBounds = { minX: 0, maxX: AREA_MM, minY: 0, maxY: AREA_MM };
  renderPreview();
  setStatus("Preview reset to the full work area.");
});
resizeCanvas();
