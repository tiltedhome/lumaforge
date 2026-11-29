import { drawPattern } from "./previews.js";

self.onmessage = ({ data: { pattern, width, height, id } }) => {
  try {
    const canvas = new OffscreenCanvas(width, height);
    drawPattern(canvas, pattern, { width, height, fit: 0.83 });
    const bitmap = canvas.transferToImageBitmap();
    self.postMessage({ id, bitmap }, [bitmap]);
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
