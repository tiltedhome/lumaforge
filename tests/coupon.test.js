import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildCalibrationCoupon,
  encodeCalibrationCoupon,
} from "../src/coupon.js";
import { validateMesh } from "../src/geometry.js";
import { auditSurface } from "../scripts/surface-audit.js";

function stlTriangles(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  assert.equal(bytes.byteLength, 84 + 50 * count);
  return Array.from({ length: count }, (_, i) =>
    Array.from({ length: 3 }, (_, v) =>
      Array.from({ length: 3 }, (_, axis) =>
        view.getFloat32(84 + 50 * i + 12 * (v + 1) + axis * 4, true),
      ),
    ),
  );
}

// Intersect the decoded STL directly. Coincident hits on shared triangle edges
// count as one material transition along the ray.
function intersections(triangles, origin, direction) {
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  const all = [];
  for (const [a, b, c] of triangles) {
    const u = sub(b, a),
      v = sub(c, a),
      h = cross(direction, v),
      det = dot(u, h);
    if (Math.abs(det) < 1e-10) continue;
    const s = sub(origin, a),
      q = cross(s, u),
      alpha = dot(s, h) / det,
      beta = dot(direction, q) / det;
    const distance = dot(v, q) / det;
    if (
      distance >= 0 &&
      alpha >= -1e-8 &&
      beta >= -1e-8 &&
      alpha + beta <= 1 + 1e-8
    )
      all.push(distance);
  }
  all.sort((a, b) => a - b);
  return all.filter((t, i) => i === 0 || t - all[i - 1] > 1e-5);
}

test("all coupon bands have the specified face-normal and oblique optical path in re-imported STL", () => {
  for (const width of [0.1, 0.4, 0.47, 2]) {
    const c = buildCalibrationCoupon({ lineWidth: width });
    const mesh = validateMesh(c.mesh);
    assert.ok(
      mesh.finite &&
        mesh.manifold &&
        mesh.watertight &&
        mesh.connected &&
        mesh.volume > 0,
    );
    assert.deepEqual(auditSurface(c.mesh), []);
    const triangles = stlTriangles(
      encodeCalibrationCoupon({ lineWidth: width }),
    );
    assert.equal(c.bands.length, 8);
    for (const [i, band] of c.bands.entries()) {
      const [x, , z] = band.center;
      for (const degrees of [0, 18.4, 26.6]) {
        const angle = (degrees * Math.PI) / 180,
          dy = Math.cos(angle),
          dz = Math.sin(angle);
        const hits = intersections(
          triangles,
          [x + 0.237, -5, z + 0.13 - (5 * dz) / dy],
          [0, dy, dz],
        );
        if (i === 0 || i === 7) {
          assert.equal(
            hits.length,
            0,
            "reference bay should be clear before inserting a cover",
          );
        } else {
          assert.equal(hits.length, 2);
          assert.ok(Math.abs(hits[0] * dy - 5) < 1e-5);
          assert.ok(Math.abs((hits[1] - hits[0]) * dy - width * i) < 1e-5);
        }
      }
    }
  }
});

test("last bay physically supports an opaque insert in two open-top slots", () => {
  const c = buildCalibrationCoupon(),
    [x, , z] = c.bands.at(-1).center;
  const triangles = stlTriangles(encodeCalibrationCoupon());
  for (const side of [-1, 1]) {
    const trackX = x + side * (c.blockedInsert.widthMm / 2 - 0.1);
    const guide = intersections(triangles, [trackX, 0.79, z + 40], [0, 0, -1]);
    assert.equal(guide.length, 2);
    assert.ok(
      Math.abs(z + 40 - guide[0] - 2) < 1e-5,
      "insert must reach the foot",
    );
    for (const y of [0.17, 1.46]) {
      const wall = intersections(triangles, [trackX, y, z + 40], [0, 0, -1]);
      assert.ok(
        Math.abs(z + 40 - wall[0] - 20) < 1e-5,
        "guide must retain each insert edge on both sides",
      );
    }
  }
});

test("coupon STL is deterministic, matches the downloadable example and rejects unsupported widths", () => {
  assert.deepEqual(
    readFileSync("examples/calibration-coupon-0.4mm.stl"),
    Buffer.from(encodeCalibrationCoupon()),
  );
  assert.deepEqual(
    encodeCalibrationCoupon({ nozzle: 0.47 }),
    encodeCalibrationCoupon({ lineWidth: 0.47 }),
  );
  assert.deepEqual(buildCalibrationCoupon().dimensionsMm, [117.6, 12, 20]);
  for (const width of [-1, 0, 0.099, 2.001, Infinity, NaN, "0.4"]) {
    assert.throws(
      () => encodeCalibrationCoupon({ lineWidth: width }),
      RangeError,
    );
  }
});
