const canvas = document.getElementById("paperCanvas");
const context = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const connectButton = document.getElementById("connectButton");
const undoButton = document.getElementById("undoButton");
const clearButton = document.getElementById("clearButton");
const sendButton = document.getElementById("sendButton");
const zoomResetButton = document.getElementById("zoomResetButton");
const paperWidthInput = document.getElementById("paperWidthInput");
const paperHeightInput = document.getElementById("paperHeightInput");
const pointSpacingInput = document.getElementById("pointSpacingInput");
const textInput = document.getElementById("textInput");
const textSizeInput = document.getElementById("textSizeInput");
const imageInput = document.getElementById("imageInput");
const imageScaleInput = document.getElementById("imageScaleInput");
const imageOpacityInput = document.getElementById("imageOpacityInput");
const outlineThresholdInput = document.getElementById("outlineThresholdInput");
const clearImageButton = document.getElementById("clearImageButton");
const outlineImageButton = document.getElementById("outlineImageButton");
const calibrationModal = document.getElementById("calibrationModal");
const calibrationDoneButton = document.getElementById("calibrationDoneButton");
const toolButtons = [...document.querySelectorAll(".tool-button")];

const strokes = [];
let currentStroke = null;
let currentTool = "freehand";
let pointerStart = null;
let port = null;
let writer = null;
let previewTextOrigin = null;
let previewTextStrokes = [];
let zoomScale = 1;
let referenceImage = null;
let referenceImageBounds = null;
let baseReferenceImageBounds = null;
let calibrationConfirmed = false;
let pendingSendAfterCalibration = false;
const WORK_AREA_MM = 100;
const BUBBLE_FONT = {
  "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  "C": ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  "D": ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  "G": ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
  "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  "I": ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  "J": ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  "Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  "W": ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  "X": ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  ".": ["00000", "00000", "00000", "00000", "00000", "00110", "00110"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function setStatus(message) {
  statusEl.textContent = message;
}

function applyZoom() {
  canvas.style.transform = `scale(${zoomScale})`;
}

function adjustZoom(deltaY) {
  const zoomStep = deltaY < 0 ? 1.1 : 0.9;
  zoomScale = Math.min(4, Math.max(0.35, zoomScale * zoomStep));
  applyZoom();
  setStatus(`Zoom: ${Math.round(zoomScale * 100)}%`);
}

function clearTextPreview() {
  previewTextOrigin = null;
  previewTextStrokes = [];
}

function undoLastStroke() {
  if (strokes.length === 0) {
    setStatus("There is nothing to undo.");
    return;
  }

  strokes.pop();
  currentStroke = null;
  clearTextPreview();
  drawPaper();
  setStatus("Removed the last stroke.");
}

function getGroupedPaths(item) {
  if (item.length === 0) {
    return [];
  }

  if (Array.isArray(item[0])) {
    return item;
  }

  return [item];
}

function drawPaper() {
  context.clearRect(0, 0, canvas.width, canvas.height);

  if (referenceImage && referenceImageBounds) {
    context.save();
    context.globalAlpha = (Number.parseFloat(imageOpacityInput.value) || 35) / 100;
    context.drawImage(
      referenceImage,
      referenceImageBounds.x,
      referenceImageBounds.y,
      referenceImageBounds.width,
      referenceImageBounds.height
    );
    context.restore();
  }

  const workArea = getWorkAreaBounds();
  context.save();
  context.fillStyle = "rgba(16, 35, 63, 0.05)";
  context.fillRect(workArea.width, 0, canvas.width - workArea.width, canvas.height);
  context.fillRect(0, workArea.height, workArea.width, canvas.height - workArea.height);
  context.strokeStyle = "rgba(24, 58, 107, 0.95)";
  context.lineWidth = 4;
  context.setLineDash([14, 10]);
  context.strokeRect(workArea.x, workArea.y, workArea.width, workArea.height);
  context.fillStyle = "rgba(16, 35, 63, 0.82)";
  context.font = "bold 20px Georgia";
  context.fillText("10 cm x 10 cm work area", workArea.x + 14, workArea.y + 28);
  context.restore();

  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = 3;
  context.strokeStyle = "#1f2a33";

  for (const item of strokes) {
    const paths = getGroupedPaths(item);
    for (const stroke of paths) {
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

  if (currentTool === "text" && previewTextStrokes.length > 0) {
    context.save();
    context.strokeStyle = "rgba(196, 201, 209, 0.95)";
    context.setLineDash([10, 8]);

    for (const stroke of previewTextStrokes) {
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

    context.restore();
  }
}

function setActiveTool(tool) {
  currentTool = tool;
  toolButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.tool === tool);
  });

  if (tool === "delete") {
    setStatus("Delete Stroke is active. Click near a stroke to remove it.");
  } else if (tool === "text") {
    setStatus("Bubble Text is active. Move to preview, click to place, or press Esc to exit text mode.");
  }

  if (tool !== "text") {
    clearTextPreview();
    drawPaper();
  }
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const point = {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };

  return clampPointToWorkArea(point);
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
    const paths = getGroupedPaths(strokes[i]);
    for (const stroke of paths) {
      for (let j = 1; j < stroke.length; j += 1) {
        const segmentDistance = distanceToSegment(point, stroke[j - 1], stroke[j]);
        if (segmentDistance < bestDistance) {
          bestDistance = segmentDistance;
          bestIndex = i;
        }
      }
    }
  }

  if (bestDistance > 20) {
    return -1;
  }

  return bestIndex;
}

function pointKey(point) {
  return `${point.x.toFixed(2)},${point.y.toFixed(2)}`;
}

function pointsEqual(a, b) {
  return pointKey(a) === pointKey(b);
}

function chaikinSmooth(points, iterations) {
  let result = points.slice();

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    if (result.length < 3) {
      break;
    }

    const smoothed = [];
    for (let i = 0; i < result.length - 1; i += 1) {
      const current = result[i];
      const next = result[i + 1];
      smoothed.push({
        x: current.x * 0.75 + next.x * 0.25,
        y: current.y * 0.75 + next.y * 0.25,
      });
      smoothed.push({
        x: current.x * 0.25 + next.x * 0.75,
        y: current.y * 0.25 + next.y * 0.75,
      });
    }

    smoothed.push(smoothed[0]);
    result = smoothed;
  }

  return result;
}

function traceBitmapLoops(pattern, origin, cellSize) {
  const rows = pattern.length;
  const columns = pattern[0].length;

  function isFilled(row, column) {
    if (row < 0 || row >= rows || column < 0 || column >= columns) {
      return false;
    }

    return pattern[row][column] === "1";
  }

  return traceFilledGrid(rows, columns, isFilled, origin, cellSize, cellSize);
}

function createBubbleTextStrokes(text, origin, bubbleSize) {
  const uppercaseText = text.toUpperCase();
  const letterSpacing = bubbleSize * 0.8;
  const strokesForText = [];
  let cursorX = origin.x;

  for (const character of uppercaseText) {
    const pattern = BUBBLE_FONT[character] || BUBBLE_FONT["?"];
    const rows = pattern.length;
    const columns = pattern[0].length;
    const loops = traceBitmapLoops(pattern, { x: cursorX, y: origin.y }, bubbleSize);
    loops.forEach((loop) => {
      strokesForText.push(chaikinSmooth(loop, 2));
    });

    cursorX += columns * bubbleSize + letterSpacing;
  }

  return strokesForText;
}

function updateTextPreview(point) {
  const text = textInput.value.trim();
  const bubbleSize = Math.max(8, Number.parseFloat(textSizeInput.value) || 18);

  previewTextOrigin = point;

  if (!text) {
    clearTextPreview();
    drawPaper();
    return;
  }

  previewTextStrokes = createBubbleTextStrokes(text, point, bubbleSize);
  drawPaper();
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
  const clampedPoint = clampPointToWorkArea(point);

  return {
    x: (clampedPoint.x / canvas.width) * paperWidthMm,
    y: (clampedPoint.y / canvas.height) * paperHeightMm,
  };
}

function getWorkAreaBounds() {
  const paperWidthMm = Number.parseFloat(paperWidthInput.value) || 215.9;
  const paperHeightMm = Number.parseFloat(paperHeightInput.value) || 279.4;

  return {
    x: 0,
    y: 0,
    width: (WORK_AREA_MM / paperWidthMm) * canvas.width,
    height: (WORK_AREA_MM / paperHeightMm) * canvas.height,
  };
}

function clampPointToWorkArea(point) {
  const workArea = getWorkAreaBounds();
  return {
    x: Math.min(workArea.x + workArea.width, Math.max(workArea.x, point.x)),
    y: Math.min(workArea.y + workArea.height, Math.max(workArea.y, point.y)),
  };
}

function fitImageToCanvas(imageWidth, imageHeight) {
  const widthScale = canvas.width / imageWidth;
  const heightScale = canvas.height / imageHeight;
  const scale = Math.min(widthScale, heightScale);
  const drawWidth = imageWidth * scale;
  const drawHeight = imageHeight * scale;

  return {
    x: (canvas.width - drawWidth) / 2,
    y: (canvas.height - drawHeight) / 2,
    width: drawWidth,
    height: drawHeight,
  };
}

function updateReferenceImageBounds() {
  if (!referenceImage || !baseReferenceImageBounds) {
    return;
  }

  const imageScale = (Number.parseFloat(imageScaleInput.value) || 100) / 100;
  const scaledWidth = baseReferenceImageBounds.width * imageScale;
  const scaledHeight = baseReferenceImageBounds.height * imageScale;

  referenceImageBounds = {
    x: (canvas.width - scaledWidth) / 2,
    y: (canvas.height - scaledHeight) / 2,
    width: scaledWidth,
    height: scaledHeight,
  };
}

function traceFilledGrid(rows, columns, isFilled, origin, cellWidth, cellHeight) {
  const edges = [];

  function addEdge(start, end) {
    edges.push({ start, end });
  }

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (!isFilled(row, column)) {
        continue;
      }

      const x = origin.x + column * cellWidth;
      const y = origin.y + row * cellHeight;
      const topLeft = { x, y };
      const topRight = { x: x + cellWidth, y };
      const bottomRight = { x: x + cellWidth, y: y + cellHeight };
      const bottomLeft = { x, y: y + cellHeight };

      if (!isFilled(row - 1, column)) {
        addEdge(topLeft, topRight);
      }

      if (!isFilled(row, column + 1)) {
        addEdge(topRight, bottomRight);
      }

      if (!isFilled(row + 1, column)) {
        addEdge(bottomRight, bottomLeft);
      }

      if (!isFilled(row, column - 1)) {
        addEdge(bottomLeft, topLeft);
      }
    }
  }

  const adjacency = new Map();
  edges.forEach((edge, index) => {
    const key = pointKey(edge.start);
    const list = adjacency.get(key) || [];
    list.push(index);
    adjacency.set(key, list);
  });

  const visited = new Array(edges.length).fill(false);
  const loops = [];

  for (let edgeIndex = 0; edgeIndex < edges.length; edgeIndex += 1) {
    if (visited[edgeIndex]) {
      continue;
    }

    const loop = [];
    let currentEdgeIndex = edgeIndex;

    while (!visited[currentEdgeIndex]) {
      const edge = edges[currentEdgeIndex];
      visited[currentEdgeIndex] = true;
      loop.push(edge.start);

      const nextEdges = adjacency.get(pointKey(edge.end)) || [];
      let nextEdgeIndex = -1;
      for (const candidateIndex of nextEdges) {
        if (!visited[candidateIndex]) {
          nextEdgeIndex = candidateIndex;
          break;
        }
      }

      if (nextEdgeIndex === -1) {
        loop.push(edge.end);
        break;
      }

      currentEdgeIndex = nextEdgeIndex;
    }

    if (loop.length > 2) {
      if (!pointsEqual(loop[0], loop[loop.length - 1])) {
        loop.push(loop[0]);
      }
      loops.push(loop);
    }
  }

  return loops;
}

function buildOutlinePathsFromImage() {
  if (!referenceImage || !referenceImageBounds) {
    setStatus("Upload an image first.");
    return;
  }

  const offscreen = document.createElement("canvas");
  const sampleWidth = 140;
  const sampleHeight = Math.max(
    20,
    Math.round((referenceImageBounds.height / referenceImageBounds.width) * sampleWidth)
  );
  offscreen.width = sampleWidth;
  offscreen.height = sampleHeight;

  const offscreenContext = offscreen.getContext("2d", { willReadFrequently: true });
  offscreenContext.drawImage(referenceImage, 0, 0, sampleWidth, sampleHeight);
  const { data } = offscreenContext.getImageData(0, 0, sampleWidth, sampleHeight);
  const threshold = Number.parseFloat(outlineThresholdInput.value) || 150;
  const darkMap = [];

  function intensityAt(x, y) {
    const index = (y * sampleWidth + x) * 4;
    return (data[index] * 0.299) + (data[index + 1] * 0.587) + (data[index + 2] * 0.114);
  }

  for (let y = 0; y < sampleHeight; y += 1) {
    const row = [];
    for (let x = 0; x < sampleWidth; x += 1) {
      row.push(intensityAt(x, y) < threshold);
    }
    darkMap.push(row);
  }

  const filteredPaths = traceFilledGrid(
    sampleHeight,
    sampleWidth,
    (row, column) => {
      if (row < 0 || row >= sampleHeight || column < 0 || column >= sampleWidth) {
        return false;
      }
      return darkMap[row][column];
    },
    { x: referenceImageBounds.x, y: referenceImageBounds.y },
    referenceImageBounds.width / sampleWidth,
    referenceImageBounds.height / sampleHeight
  )
    .map((loop) => chaikinSmooth(loop, 3))
    .map((loop) => resampleStroke(loop, 5))
    .filter((path) => path.length > 12);

  if (filteredPaths.length === 0) {
    setStatus("No usable outline was found. Try lowering the darkness threshold.");
    return;
  }

  strokes.push(filteredPaths);
  drawPaper();
  setStatus(`Created ${filteredPaths.length} outline paths from the image.`);
}

async function sendLine(line) {
  if (!writer) {
    throw new Error("Not connected to serial.");
  }

  const encoded = new TextEncoder().encode(`${line}\n`);
  await writer.write(encoded);
}

async function markControllerHome() {
  if (!writer) {
    return;
  }

  await sendLine("HOMEZERO");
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
  await sendLine("PENUP");

  for (const item of strokes) {
    const paths = getGroupedPaths(item);
    for (const stroke of paths) {
      const sampledStroke = resampleStroke(stroke, spacingPx);
      if (sampledStroke.length === 0) {
        continue;
      }

      const firstPoint = canvasToMachinePoint(sampledStroke[0]);
      await sendLine(`MOVE ${firstPoint.x.toFixed(2)} ${firstPoint.y.toFixed(2)}`);
      await new Promise((resolve) => setTimeout(resolve, 120));
      await sendLine("PENDOWN");
      await new Promise((resolve) => setTimeout(resolve, 150));

      for (let index = 1; index < sampledStroke.length; index += 1) {
        const point = sampledStroke[index];
        const machinePoint = canvasToMachinePoint(point);
        await sendLine(`MOVE ${machinePoint.x.toFixed(2)} ${machinePoint.y.toFixed(2)}`);
        await new Promise((resolve) => setTimeout(resolve, 80));
      }

      await sendLine("PENUP");
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }

  await sendLine("END");
  setStatus("Drawing sent. The machine should now be tracing the path.");
}

function openCalibrationModal() {
  calibrationModal.classList.remove("is-hidden");
  calibrationModal.setAttribute("aria-hidden", "false");
}

function closeCalibrationModal() {
  calibrationModal.classList.add("is-hidden");
  calibrationModal.setAttribute("aria-hidden", "true");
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

  if (currentTool === "text") {
    if (!previewTextOrigin || previewTextStrokes.length === 0) {
      setStatus("Enter some text first, then click where you want to place it.");
      return;
    }

    strokes.push(previewTextStrokes.map((stroke) => stroke.map((previewPoint) => ({
      x: previewPoint.x,
      y: previewPoint.y,
    }))));
    const placedText = textInput.value.trim().toUpperCase();
    clearTextPreview();
    drawPaper();
    setStatus(`Placed bubble text: ${placedText}`);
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
  const point = canvasPoint(event);

  if (currentTool === "text") {
    updateTextPreview(point);
    return;
  }

  if (!currentStroke) {
    return;
  }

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
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  adjustZoom(event.deltaY);
}, { passive: false });

connectButton.addEventListener("click", async () => {
  try {
    await connectSerial();
  } catch (error) {
    setStatus(`Connection failed: ${error.message}`);
  }
});

undoButton.addEventListener("click", () => {
  undoLastStroke();
});

clearButton.addEventListener("click", () => {
  strokes.length = 0;
  currentStroke = null;
  pointerStart = null;
  clearTextPreview();
  drawPaper();
  setStatus("Canvas cleared.");
});

zoomResetButton.addEventListener("click", () => {
  zoomScale = 1;
  applyZoom();
  setStatus("Zoom reset to 100%.");
});

sendButton.addEventListener("click", async () => {
  if (!calibrationConfirmed) {
    pendingSendAfterCalibration = true;
    openCalibrationModal();
    setStatus("Calibration check required before the first drawing.");
    return;
  }

  try {
    await sendDrawing();
  } catch (error) {
    setStatus(`Send failed: ${error.message}`);
  }
});

calibrationDoneButton.addEventListener("click", async () => {
  calibrationConfirmed = true;
  closeCalibrationModal();
  await markControllerHome();
  setStatus("Calibration confirmed. The upper-left corner is set as (0,0).");

  if (!pendingSendAfterCalibration) {
    return;
  }

  pendingSendAfterCalibration = false;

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

textInput.addEventListener("input", () => {
  if (currentTool === "text" && previewTextOrigin) {
    updateTextPreview(previewTextOrigin);
  }
});

textSizeInput.addEventListener("input", () => {
  if (currentTool === "text" && previewTextOrigin) {
    updateTextPreview(previewTextOrigin);
  }
});

imageInput.addEventListener("change", (event) => {
  const [file] = event.target.files || [];
  if (!file) {
    return;
  }

  const image = new Image();
  image.onload = () => {
    referenceImage = image;
    baseReferenceImageBounds = fitImageToCanvas(image.width, image.height);
    updateReferenceImageBounds();
    drawPaper();
    setStatus(`Loaded image: ${file.name}. You can trace it or create an outline.`);
  };
  image.src = URL.createObjectURL(file);
});

imageScaleInput.addEventListener("input", () => {
  if (referenceImage) {
    updateReferenceImageBounds();
    drawPaper();
  }
});

imageOpacityInput.addEventListener("input", () => {
  if (referenceImage) {
    drawPaper();
  }
});

clearImageButton.addEventListener("click", () => {
  referenceImage = null;
  referenceImageBounds = null;
  baseReferenceImageBounds = null;
  imageInput.value = "";
  drawPaper();
  setStatus("Reference image cleared.");
});

outlineImageButton.addEventListener("click", () => {
  buildOutlinePathsFromImage();
});

document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    undoLastStroke();
    return;
  }

  if (event.key === "Escape" && currentTool === "text") {
    event.preventDefault();
    setActiveTool("freehand");
    setStatus("Exited Bubble Text mode.");
  }
});

drawPaper();
applyZoom();
