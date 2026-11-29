import { encodeSTL } from "./exports.js";

const protocol = Object.freeze([
  "Print upright using the lamp filament, extrusion width, layer height and wall settings.",
  "Slide an opaque sheet down the last bay's two grooves to make the covered reference.",
  "Keep LED, detector, angle and exposure fixed. Translate each bay into the same beam.",
  "Repeat readings and normalize each sample as (sample − covered) / (clear − covered).",
]);

// Disjoint cells of a rectilinear boundary representation. Every face is
// emitted exclusively at a material/air transition, with shared vertices.
function rectilinearSolid(boxes, exclusions) {
  const all = [...boxes, ...exclusions];
  const axes = [0, 1, 2].map((axis) =>
    [...new Set(all.flatMap(({ lo, hi }) => [lo[axis], hi[axis]]))].sort(
      (a, b) => a - b,
    ),
  );
  const [nx, ny, nz] = axes.map((coords) => coords.length - 1);
  const offset = (i, j, k) => i + nx * (j + ny * k);
  const cells = new Uint8Array(nx * ny * nz);
  const contains = (box, p) =>
    p.every((value, i) => box.lo[i] < value && value < box.hi[i]);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const p = [i, j, k].map((h, a) => (axes[a][h] + axes[a][h + 1]) / 2);
        if (
          boxes.some((box) => contains(box, p)) &&
          !exclusions.some((box) => contains(box, p))
        ) {
          cells[offset(i, j, k)] = 1;
        }
      }
    }
  }
  const filled = (i, j, k) =>
    i >= 0 &&
    i < nx &&
    j >= 0 &&
    j < ny &&
    k >= 0 &&
    k < nz &&
    cells[offset(i, j, k)];
  const positions = [],
    indices = [],
    ids = new Map();
  function vertex(i, j, k) {
    const id = i + (nx + 1) * (j + (ny + 1) * k);
    if (!ids.has(id)) {
      ids.set(id, positions.length / 3);
      positions.push(axes[0][i], axes[1][j], axes[2][k]);
    }
    return ids.get(id);
  }
  function face(a, b, c, d) {
    indices.push(a, b, c, a, c, d);
  }
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        if (!filled(i, j, k)) continue;
        const a = vertex(i, j, k),
          b = vertex(i + 1, j, k);
        const c = vertex(i + 1, j + 1, k),
          d = vertex(i, j + 1, k);
        const e = vertex(i, j, k + 1),
          f = vertex(i + 1, j, k + 1);
        const g = vertex(i + 1, j + 1, k + 1),
          h = vertex(i, j + 1, k + 1);
        if (!filled(i - 1, j, k)) face(a, e, h, d);
        if (!filled(i + 1, j, k)) face(b, c, g, f);
        if (!filled(i, j - 1, k)) face(a, b, f, e);
        if (!filled(i, j + 1, k)) face(d, h, g, c);
        if (!filled(i, j, k - 1)) face(a, d, c, b);
        if (!filled(i, j, k + 1)) face(e, f, g, h);
      }
    }
  }
  return {
    name: "Sidewall transmission coupon",
    positions: Float32Array.from(positions),
    indices: Uint32Array.from(indices),
  };
}

/** @param {{lineWidth?: number, nozzle?: number}} options */
export function buildCalibrationCoupon({ lineWidth, nozzle = 0.4 } = {}) {
  const width = lineWidth ?? nozzle;
  if (!Number.isFinite(width) || width < 0.1 || width > 2) {
    throw new RangeError("Extrusion line width must be from 0.1 to 2.0 mm.");
  }
  // Round layout coordinates before partitioning. Repeated decimal additions
  // must identify a single plane when e.g. the width is 0.43 or 0.6 mm.
  const mm = (v) => Math.round(v * 1e6) / 1e6;
  const clearSpan = 12,
    clearHeight = 18;
  const divider = mm(Math.max(2.4, 3 * width)),
    pitch = mm(clearSpan + divider);
  const footHeight = mm(Math.max(2, 2 * width)),
    height = mm(footHeight + clearHeight);
  const footFront = -6,
    postFront = -Math.max(1, 1.5 * width);
  const postBack = mm(Math.max(4, 6 * width + 1)),
    footBack = mm(Math.max(6, postBack + 1));
  const length = mm(8 * pitch + divider);
  const bounds = (lo, hi) => ({ lo: lo.map(mm), hi: hi.map(mm) });
  const boxes = [bounds([0, footFront, 0], [length, footBack, footHeight])];
  for (let i = 0; i <= 8; i++) {
    boxes.push(
      bounds(
        [i * pitch, postFront, footHeight],
        [i * pitch + divider, postBack, height],
      ),
    );
  }
  const bands = Array.from({ length: 8 }, (_, i) => {
    const x = mm(i * pitch + divider);
    const sample = i >= 1 && i <= 6;
    const thicknessMm = sample ? mm(i * width) : null;
    if (sample) {
      boxes.push(
        bounds([x, 0, footHeight], [x + clearSpan, thicknessMm, height]),
      );
    }
    return {
      kind: i === 0 ? "clear" : sample ? "sample" : "blocked",
      multiple: sample ? i : null,
      thicknessMm,
      center: [mm(x + clearSpan / 2), 0, mm(footHeight + clearHeight / 2)],
    };
  });
  // The covered reference uses an external opaque insert. A printed "dark"
  // sample made from the material under test would introduce circular evidence.
  const darkLeft = mm(7 * pitch + divider);
  const engagement = mm(Math.min(1.5, divider / 2));
  const gap = mm(Math.max(0.8, 0.75 * width));
  const slotY = 0.4;
  const guide = bounds(
    [darkLeft - engagement, slotY, footHeight],
    [darkLeft + clearSpan + engagement, slotY + gap, height],
  );
  // A palpable notch marks the clear end, including when both reference bays are empty.
  const endNotch = bounds(
    [0, footFront, 0],
    [2.5, footFront + 2.5, footHeight],
  );
  const mesh = rectilinearSolid(boxes, [guide, endNotch]);
  return {
    mesh,
    bands,
    lineWidth: width,
    dimensionsMm: [length, mm(footBack - footFront), height],
    blockedInsert: {
      widthMm: mm(clearSpan + 2 * engagement - 0.4),
      heightMm: clearHeight + 3,
      maxThicknessMm: mm(gap - 0.3),
      slotGapMm: gap,
    },
    protocol,
  };
}

export function encodeCalibrationCoupon(options = {}) {
  return encodeSTL(buildCalibrationCoupon(options).mesh);
}
