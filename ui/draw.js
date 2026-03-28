const canvas = document.getElementById("paperCanvas");
const context = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const connectButton = document.getElementById("connectButton");
const undoButton = document.getElementById("undoButton");
const clearButton = document.getElementById("clearButton");
const sendButton = document.getElementById("sendButton");
const paperWidthInput = document.getElementById("paperWidthInput");
const paperHeightInput = document.getElementById("paperHeightInput");
const pointSpacingInput = document.getElementById("pointSpacingInput");
const toolButtons = [...document.querySelectorAll(".tool-button")];

const strokes = [];
let currentStroke = null;
let currentTool = "freehand";
let pointerStart = null;
let port = null;
let writer = null;

function setStatus(message) {
  statusEl.textContent = message;
}

function drawPaper() {
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = 3;
  context.strokeStyle = "#1f2a33";

  for (const stroke of strokes) {
    if (stroke.length < 2) {
      continue;
    }

    context.beginPath();
    context.moveTo(stroke[0].x, stroke[0].y);
    for (let i = 1; i < stroke.length; i += 1) {
      context.lineTo(stroke[i].x, stroke[i].y);
    }
    context.stroke();
  }
}

function setActiveTool(tool) {
  currentTool = tool;
  toolButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.tool === tool);
  });

  if (tool === "delete") {
    setStatus("Delete Stroke is active. Click near a stroke to remove it.");
  }
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;

  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt((dx * dx) + (dy * dy));
}

function buildLineStroke(start, end) {
  return [start, end];
}

function buildRectangleStroke(start, end) {
  return [
    { x: start.x, y: start.y },
    { x: end.x, y: start.y },
    { x: end.x, y: end.y },
    { x: start.x, y: end.y },
    { x: start.x, y: start.y },
  ];
}

function buildEllipseStroke(start, end) {
  const centerX = (start.x + end.x) / 2;
  const centerY = (start.y + end.y) / 2;
  const radiusX = Math.abs(end.x - start.x) / 2;
  const radiusY = Math.abs(end.y - start.y) / 2;
  const points = [];
  const segmentCount = 48;

  for (let i = 0; i <= segmentCount; i += 1) {
    const angle = (i / segmentCount) * Math.PI * 2;
    points.push({
      x: centerX + Math.cos(angle) * radiusX,
      y: centerY + Math.sin(angle) * radiusY,
    });
  }

  return points;
}

function buildStroke(tool, start, end) {
  if (tool === "line") {
    return buildLineStroke(start, end);
  }

  if (tool === "rectangle") {
    return buildRectangleStroke(start, end);
  }

  if (tool === "ellipse") {
    return buildEllipseStroke(start, end);
  }

  return [start, end];
}

function distanceToSegment(point, start, end) {
  const segmentDx = end.x - start.x;
  const segmentDy = end.y - start.y;
  const lengthSquared = (segmentDx * segmentDx) + (segmentDy * segmentDy);

  if (lengthSquared === 0) {
    return distance(point, start);
  }

  let projection =
    ((point.x - start.x) * segmentDx + (point.y - start.y) * segmentDy) / lengthSquared;
  projection = Math.max(0, Math.min(1, projection));

  const closestPoint = {
    x: start.x + projection * segmentDx,
    y: start.y + projection * segmentDy,
  };

  return distance(point, closestPoint);
}

function findNearestStrokeIndex(point) {
  let bestIndex = -1;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let i = 0; i < strokes.length; i += 1) {
    const stroke = strokes[i];
    for (let j = 1; j < stroke.length; j += 1) {
      const segmentDistance = distanceToSegment(point, stroke[j - 1], stroke[j]);
      if (segmentDistance < bestDistance) {
        bestDistance = segmentDistance;
        bestIndex = i;
      }
    }
  }

  if (bestDistance > 20) {
    return -1;
  }

  return bestIndex;
}

function resampleStroke(stroke, spacingPx) {
  if (stroke.length < 2) {
    return stroke.slice();
  }

  const result = [stroke[0]];
  let lastPoint = stroke[0];

  for (let i = 1; i < stroke.length; i += 1) {
    const point = stroke[i];
    if (distance(lastPoint, point) >= spacingPx) {
      result.push(point);
      lastPoint = point;
    }
  }

  const lastStrokePoint = stroke[stroke.length - 1];
  const lastResultPoint = result[result.length - 1];
  if (lastResultPoint.x !== lastStrokePoint.x || lastResultPoint.y !== lastStrokePoint.y) {
    result.push(lastStrokePoint);
  }

  return result;
}

function canvasToMachinePoint(point) {
  const paperWidthMm = Number.parseFloat(paperWidthInput.value);
  const paperHeightMm = Number.parseFloat(paperHeightInput.value);

  return {
    x: (point.x / canvas.width) * paperWidthMm,
    y: (point.y / canvas.height) * paperHeightMm,
  };
}

async function sendLine(line) {
  if (!writer) {
    throw new Error("Not connected to serial.");
  }

  const encoded = new TextEncoder().encode(`${line}\n`);
  await writer.write(encoded);
}

async function connectSerial() {
  if (!("serial" in navigator)) {
    setStatus("This browser does not support Web Serial. Use Chrome or Edge.");
    return;
  }

  port = await navigator.serial.requestPort();
  await port.open({ baudRate: 9600 });
  writer = port.writable.getWriter();
  setStatus("Connected to Arduino. Draw on the page, then click Confirm And Draw.");
}

async function sendDrawing() {
  if (!writer) {
    setStatus("Connect to the Arduino first.");
    return;
  }

  if (strokes.length === 0) {
    setStatus("Draw something on the paper before sending.");
    return;
  }

  const spacingPx = Math.max(2, Number.parseFloat(pointSpacingInput.value) || 8);
  setStatus("Sending drawing...");

  await sendLine("BEGIN");

  for (const stroke of strokes) {
    const sampledStroke = resampleStroke(stroke, spacingPx);
    for (const point of sampledStroke) {
      const machinePoint = canvasToMachinePoint(point);
      await sendLine(`MOVE ${machinePoint.x.toFixed(2)} ${machinePoint.y.toFixed(2)}`);
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
  }

  await sendLine("END");
  setStatus("Drawing sent. The machine should now be tracing the path.");
}

canvas.addEventListener("pointerdown", (event) => {
  const point = canvasPoint(event);

  if (currentTool === "delete") {
    const strokeIndex = findNearestStrokeIndex(point);
    if (strokeIndex >= 0) {
      strokes.splice(strokeIndex, 1);
      drawPaper();
      setStatus("Deleted the nearest stroke.");
    } else {
      setStatus("No stroke was close enough to delete.");
    }
    return;
  }

  pointerStart = point;

  if (currentTool === "freehand") {
    currentStroke = [point];
    strokes.push(currentStroke);
  } else {
    currentStroke = buildStroke(currentTool, point, point);
    strokes.push(currentStroke);
  }

  drawPaper();
});

canvas.addEventListener("pointermove", (event) => {
  if (!currentStroke) {
    return;
  }

  const point = canvasPoint(event);

  if (currentTool === "freehand") {
    currentStroke.push(point);
  } else {
    const strokeIndex = strokes.indexOf(currentStroke);
    currentStroke = buildStroke(currentTool, pointerStart, point);
    strokes[strokeIndex] = currentStroke;
  }

  drawPaper();
});

function stopStroke() {
  pointerStart = null;
  currentStroke = null;
}

canvas.addEventListener("pointerup", stopStroke);
canvas.addEventListener("pointerleave", stopStroke);

connectButton.addEventListener("click", async () => {
  try {
    await connectSerial();
  } catch (error) {
    setStatus(`Connection failed: ${error.message}`);
  }
});

undoButton.addEventListener("click", () => {
  if (strokes.length === 0) {
    setStatus("There is nothing to undo.");
    return;
  }

  strokes.pop();
  currentStroke = null;
  drawPaper();
  setStatus("Removed the last stroke.");
});

clearButton.addEventListener("click", () => {
  strokes.length = 0;
  currentStroke = null;
  pointerStart = null;
  drawPaper();
  setStatus("Canvas cleared.");
});

sendButton.addEventListener("click", async () => {
  try {
    await sendDrawing();
  } catch (error) {
    setStatus(`Send failed: ${error.message}`);
  }
});

toolButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setActiveTool(button.dataset.tool);
  });
});

drawPaper();
