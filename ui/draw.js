const canvas = document.getElementById("paperCanvas");
const context = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const connectButton = document.getElementById("connectButton");
const clearButton = document.getElementById("clearButton");
const sendButton = document.getElementById("sendButton");
const paperWidthInput = document.getElementById("paperWidthInput");
const paperHeightInput = document.getElementById("paperHeightInput");
const pointSpacingInput = document.getElementById("pointSpacingInput");

const strokes = [];
let currentStroke = null;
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
  currentStroke = [canvasPoint(event)];
  strokes.push(currentStroke);
  drawPaper();
});

canvas.addEventListener("pointermove", (event) => {
  if (!currentStroke) {
    return;
  }

  currentStroke.push(canvasPoint(event));
  drawPaper();
});

function stopStroke() {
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

clearButton.addEventListener("click", () => {
  strokes.length = 0;
  currentStroke = null;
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

drawPaper();
