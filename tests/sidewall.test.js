import test from "node:test";
import assert from "node:assert/strict";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { encodeSTL } from "../src/exports.js";
import { createPattern } from "../src/patterns.js";
import { DEFAULT_PROJECT } from "../src/state.js";

// Slice the independently decoded printable surface into horizontal segments.
// For each angle, a radial line can leave the lamp only if it crosses no
// material in the peripheral sleeve. Angles and heights avoid grid vertices.
function scanSleeve(binary, minRadius) {
  const bytes = new DataView(
    binary.buffer,
    binary.byteOffset,
    binary.byteLength,
  );
  const count = bytes.getUint32(80, true);
  assert.equal(bytes.byteLength, 84 + count * 50);
  const angles = Array.from({ length: 192 }, (_, i) => {
    const theta = ((i + 0.371) * 2 * Math.PI) / 192;
    return [Math.cos(theta), Math.sin(theta)];
  });
  const samples = [];
  for (let row = 0; row < 16; row++) {
    const z = 8 + ((row + 0.271) * 13.3) / 16;
    const blocked = new Uint8Array(angles.length);
    for (let face = 0; face < count; face++) {
      const points = [];
      const first = 84 + 50 * face + 12;
      for (let j = 0; j < 3; j++) {
        const a = first + 12 * j,
          b = first + 12 * ((j + 1) % 3);
        const az = bytes.getFloat32(a + 8, true),
          bz = bytes.getFloat32(b + 8, true);
        if (az > z === bz > z) continue;
        const t = (z - az) / (bz - az);
        points.push(
          [0, 4].map(
            (k) =>
              bytes.getFloat32(a + k, true) * (1 - t) +
              bytes.getFloat32(b + k, true) * t,
          ),
        );
      }
      if (points.length !== 2) continue;
      const [a, b] = points;
      if (Math.max(Math.hypot(...a), Math.hypot(...b)) < minRadius) continue;
      for (let i = 0; i < angles.length; i++) {
        if (blocked[i]) continue;
        const [x, y] = angles[i];
        const u = x * a[1] - y * a[0],
          v = x * b[1] - y * b[0];
        if (u > 0 === v > 0) continue;
        const t = u / (u - v);
        if (
          x * (a[0] * (1 - t) + b[0] * t) + y * (a[1] * (1 - t) + b[1] * t) >
          minRadius
        )
          blocked[i] = 1;
      }
    }
    samples.push(...blocked);
  }
  return samples;
}

for (const shape of ["round", "square"]) {
  test(
    shape +
      " exported housing has physical pattern-dependent openings in its vertical sidewall",
    (t) => {
      const project = { ...DEFAULT_PROJECT, shape };
      const d = geometryDimensions(project);
      const solid = buildGeometry(project, () => false);
      const p = createPattern(project.pattern);
      const lamp = buildGeometry(project, (x, y) =>
        p(x / d.wallRadius, y / d.wallRadius),
      );
      const sealed = scanSleeve(encodeSTL(solid.housing), 0.86 * d.radius);
      const cut = scanSleeve(encodeSTL(lamp.housing), 0.86 * d.radius);
      assert.ok(
        sealed.every(Boolean),
        "Uncut sleeve must block every outward transect",
      );
      const open = cut.reduce((sum, hit) => sum + 1 - hit, 0);
      t.diagnostic(
        open +
          " of " +
          cut.length +
          " outward sidewall transects traverse an actual STL opening",
      );
      assert.ok(
        open > cut.length * 0.03,
        "Open passages must occupy a measurable part of the vertical perimeter",
      );
      assert.ok(
        open < cut.length * 0.85,
        "The surrounding printed webs must remain",
      );
    },
  );
}
