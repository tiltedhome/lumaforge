// Field dimensions refer to the entire square of wall, including the area
// beyond the housing. Cap the field independently from the canvas DPR budget.
export function wallResolution(pixelDemand = 0, precision = false) {
  const large = Number.isFinite(pixelDemand) && pixelDemand > 640;
  return precision ? (large ? 1024 : 768) : large ? 768 : 512;
}

// Build the exact box average at each mip level in linear irradiance. Explicit
// levels also work on WebGL 2 without optional float-render-target extensions.
export function irradianceLevels(illumination) {
  const base = illumination?.data || illumination?.irradiance;
  if (!base) return [{ data: new Float32Array(1), width: 1, height: 1 }];
  const levels = [
    { data: base, width: illumination.width, height: illumination.height },
  ];
  while (true) {
    const last = levels.at(-1);
    if (last.width === 1 && last.height === 1) return levels;
    const width = Math.max(1, Math.floor(last.width / 2));
    const height = Math.max(1, Math.floor(last.height / 2));
    const data = new Float32Array(width * height);
    if (last.width === 2 * width && last.height === 2 * height) {
      for (let y = 0; y < height; y++) {
        let top = 2 * y * last.width;
        for (let x = 0; x < width; x++, top += 2) {
          const bottom = top + last.width;
          data[y * width + x] =
            (last.data[top] +
              last.data[top + 1] +
              last.data[bottom] +
              last.data[bottom + 1]) *
            0.25;
        }
      }
    } else {
      const sx = last.width / width,
        sy = last.height / height;
      for (let y = 0; y < height; y++) {
        const y0 = y * sy,
          y1 = (y + 1) * sy;
        for (let x = 0; x < width; x++) {
          const x0 = x * sx,
            x1 = (x + 1) * sx;
          let total = 0;
          for (
            let row = Math.floor(y0);
            row < Math.min(last.height, Math.ceil(y1));
            row++
          ) {
            const dy = Math.min(y1, row + 1) - Math.max(y0, row);
            for (
              let col = Math.floor(x0);
              col < Math.min(last.width, Math.ceil(x1));
              col++
            ) {
              const dx = Math.min(x1, col + 1) - Math.max(x0, col);
              total += last.data[row * last.width + col] * dx * dy;
            }
          }
          data[y * width + x] = total / (sx * sy);
        }
      }
    }
    levels.push({ data, width, height });
  }
}

function bilinear(level, u, v) {
  const { data, width, height } = level;
  const x = Math.max(0, Math.min(width - 1, u * width - 0.5)),
    y = Math.max(0, Math.min(height - 1, v * height - 0.5));
  const left = Math.floor(x),
    top = Math.floor(y),
    right = Math.min(width - 1, left + 1),
    bottom = Math.min(height - 1, top + 1);
  const a = x - left,
    b = y - top;
  return (
    (1 - b) *
      ((1 - a) * data[top * width + left] + a * data[top * width + right]) +
    b *
      ((1 - a) * data[bottom * width + left] + a * data[bottom * width + right])
  );
}

export function sampleIrradiance(levels, u, v, lod) {
  if (u < 0 || v < 0 || u > 1 || v > 1) return 0;
  const clamped = Math.min(levels.length - 1, Math.max(0, lod)),
    index = Math.floor(clamped);
  const a = bilinear(levels[index], u, v),
    mix = clamped - index;
  return mix ? a + (bilinear(levels[index + 1], u, v) - a) * mix : a;
}
