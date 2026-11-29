import { createPattern, DEFAULT_PATTERN } from "./patterns.js";
const swatches = [
  "#e4bb76",
  "#a9c2bb",
  "#c6a4cc",
  "#8ba5c0",
  "#d6bb74",
  "#96bba7",
];
const cache = new Map();
export function drawPattern(
  canvas,
  pattern,
  {
    grid = true,
    background = "#1b1d1a",
    color = swatches[0],
    width = 270,
    height = 130,
    fit = 0.93,
  } = {},
) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d"),
    field = createPattern(pattern);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  if (grid) {
    ctx.strokeStyle = "#2a2c27";
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let x = (width % 14) / 2; x < width; x += 14) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = (height % 14) / 2; y < height; y += 14) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  }
  const radius = 0.5 * Math.min(width, height) * fit;
  ctx.fillStyle = color;
  for (
    let row = Math.max(0, Math.floor(height / 2 - radius));
    row < Math.min(height, height / 2 + radius + 1);
    row++
  ) {
    let start = -1;
    for (
      let col = Math.max(0, Math.floor(width / 2 - radius));
      col <= Math.min(width - 1, Math.ceil(width / 2 + radius + 1));
      col++
    ) {
      const inside = field(
        (col + 0.5 - width / 2) / radius,
        (height / 2 - row - 0.5) / radius,
      );
      if (inside && start < 0) start = col;
      if (!inside && start >= 0) {
        ctx.fillRect(start, row, col - start, 1);
        start = -1;
      }
    }
    if (start >= 0)
      ctx.fillRect(
        start,
        row,
        Math.min(width, Math.ceil(width / 2 + radius + 1)) - start,
        1,
      );
  }
}
export function thumbnail(id, index = 0) {
  const key = id + ":" + index;
  if (!cache.has(key)) {
    let c = document.createElement("canvas");
    drawPattern(
      c,
      { ...DEFAULT_PATTERN, id, apertureWidth: 0.026 },
      { color: swatches[index % swatches.length] },
    );
    cache.set(key, c.toDataURL());
  }
  return cache.get(key);
}
