import { renderProjection } from "./optics.js";

const edge = (a, b, x, y) =>
  (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
const topLeft = (a, b) => a[1] < b[1] || (a[1] === b[1] && a[0] > b[0]);

// Accumulate signed boundary distances. With an exterior source and a closed
// mesh, each exit cancels its entry except for the chord through the polymer.
function addFace(depth, n, a, b, c) {
  const area = edge(a, b, c[0], c[1]);
  if (Math.abs(area) < 1e-12) return;
  const sign = Math.sign(area);
  if (sign < 0) [b, c] = [c, b];
  const size = Math.abs(area);
  const left = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0])));
  const right = Math.min(n - 1, Math.floor(Math.max(a[0], b[0], c[0])));
  const top = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1])));
  const bottom = Math.min(n - 1, Math.floor(Math.max(a[1], b[1], c[1])));
  const ab = topLeft(a, b),
    bc = topLeft(b, c),
    ca = topLeft(c, a);
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const u = edge(b, c, x, y),
        v = edge(c, a, x, y),
        w = edge(a, b, x, y);
      if (
        u < 0 ||
        (u === 0 && !bc) ||
        v < 0 ||
        (v === 0 && !ca) ||
        w < 0 ||
        (w === 0 && !ab)
      )
        continue;
      depth[y * n + x] += (sign * size) / (u * a[2] + v * b[2] + w * c[2]);
    }
  }
}

function materialDepth(mesh, source, width, extent) {
  const [sx, sy, sz] = source;
  const scale = width / (2 * extent),
    mid = (width - 1) / 2;
  /** @param {number[]} point */
  const project = (point) => {
    const [x, y, z] = point;
    const inv = 1 / (sz - z);
    return [
      mid + scale * (sx + (x - sx) * sz * inv),
      mid - scale * (sy + (y - sy) * sz * inv),
      inv,
    ];
  };
  const near = sz - 1e-4;
  const xyz = mesh.positions,
    indices = mesh.indices;
  const vertex = (i) => [xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]];
  const projected = Array.from({ length: xyz.length / 3 }, (_, i) =>
    xyz[3 * i + 2] <= near ? project(vertex(i)) : null,
  );
  const depth = new Float64Array(width * width);
  for (let k = 0; k < indices.length; k += 3) {
    const i = indices[k],
      j = indices[k + 1],
      l = indices[k + 2];
    const a = projected[i],
      b = projected[j],
      c = projected[l];
    if (a && b && c) {
      addFace(depth, width, a, b, c);
    } else if (a || b || c) {
      const polygon = [];
      for (const [start, end] of [
        [l, i],
        [i, j],
        [j, l],
      ]) {
        if (!!projected[start] !== !!projected[end]) {
          const low = projected[start] ? start : end,
            high = low === start ? end : start;
          const p = vertex(low),
            q = vertex(high);
          const t = (near - p[2]) / (q[2] - p[2]);
          polygon.push(
            project([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), near]),
          );
        }
        if (projected[end]) polygon.push(projected[end]);
      }
      for (let m = 1; m + 1 < polygon.length; m++)
        addFace(depth, width, polygon[0], polygon[m], polygon[m + 1]);
    }
  }
  return depth;
}

// Mesh and opaque model share assembled millimeter coordinates. The shell
// lies above the wall; the source sits in its hollow interior (outside solid).
export function renderReliefProjection(mesh, model, options = {}) {
  const width = Math.max(
    32,
    Math.min(384, Math.round(options.resolution ?? 192)),
  );
  const extent = options.extent ?? 1.45 * (model.mask?.wallRadius ?? 144);
  const transmission = options.transmissionPerMm ?? 0.5;
  if (
    !Number.isFinite(extent) ||
    extent <= 0 ||
    !Number.isFinite(transmission) ||
    transmission <= 0 ||
    transmission > 1
  )
    throw new RangeError(
      "Enter a positive extent and transmission above zero and at most one.",
    );
  const emitter = options.emitterSize ?? 1.6;
  const grid = emitter
    ? Math.max(1, Math.min(4, Math.round(Math.sqrt(options.samples ?? 4))))
    : 1;
  const samples = grid * grid,
    pitch = (2 * extent) / width;
  const data = new Float32Array(width * width);
  for (let j = 0; j < grid; j++)
    for (let i = 0; i < grid; i++) {
      const [x, y, z] = model.source;
      const source = [
        x + ((i + 0.5) / grid - 0.5) * emitter,
        y + ((j + 0.5) / grid - 0.5) * emitter,
        z,
      ];
      const light = renderProjection(model, {
        source,
        extent,
        resolution: width,
        samples: 1,
        emitterSize: 0,
        beamAngle: options.beamAngle ?? 120,
      });
      const depth = materialDepth(mesh, source, width, extent);
      for (let row = 0; row < width; row++)
        for (let col = 0; col < width; col++) {
          const k = row * width + col;
          if (!light.data[k]) continue;
          const dx = (col + 0.5) * pitch - extent - source[0],
            dy = extent - (row + 0.5) * pitch - source[1];
          const length = (Math.max(0, depth[k]) * Math.hypot(dx, dy, z)) / z;
          data[k] += (light.data[k] * transmission ** length) / samples;
        }
    }
  let peak = 0;
  for (const v of data) peak = Math.max(peak, v);
  return { width, height: width, extent, data, peak, samples };
}
