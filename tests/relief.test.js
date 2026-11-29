import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildRelief,
  buildReliefCarrier,
  fineReliefSampling,
} from "../src/relief.js";
import { geometryDimensions, validateMesh } from "../src/geometry.js";
import { encodeSTL } from "../src/exports.js";
import { renderProjection } from "../src/optics.js";

const near = (a, b, tol = 1e-5) =>
  assert.ok(Math.abs(a - b) <= tol, a + " ≠ " + b);
const uniform = (value) => ({
  width: 1,
  height: 1,
  pixels: Uint8Array.of(value),
});
const quick = { radialSamples: 64, axialSamples: 12 };

test("round sleeve volume matches the analytic polygonal tube at uniform thickness", () => {
  const r = buildRelief(
    {},
    { ...quick, minThickness: 1.23, maxThickness: 1.23 },
  );
  const m = validateMesh(r.mesh),
    n = r.stats.radialSamples,
    outer = r.stats.outerWidth / 2;
  const area =
    ((n * Math.sin((2 * Math.PI) / n)) / 2) *
    (outer ** 2 - (outer - 1.23) ** 2);
  near(m.volume, area * r.stats.height, 0.007);
  near(r.stats.capOverlap, 1.95);
  assert.equal(m.connected && m.manifold && m.watertight, true);
  assert.equal(r.stats.minimumInternalClearance > 2, true);
  assert.equal(r.stats.minimumSampledThickness, 1.23);
  assert.equal(r.stats.maximumSampledThickness, 1.23);
});
test("inner vertices have requested normal offset inside rounded squares including corners", () => {
  for (const cornerRadius of [0, 1.6, 11, 48]) {
    const r = buildRelief(
      { shape: "square", cornerRadius },
      { ...quick, minThickness: 1.8, maxThickness: 1.8 },
    );
    const d = geometryDimensions({ shape: "square", cornerRadius });
    const bore = d.radius - d.thickness;
    const corner = (cornerRadius * bore) / d.radius,
      core = bore - corner;
    function signedDistance(x, y) {
      const dx = Math.abs(x) - core,
        dy = Math.abs(y) - core;
      return (
        Math.hypot(Math.max(0, dx), Math.max(0, dy)) +
        Math.min(0, Math.max(dx, dy)) -
        corner
      );
    }
    for (let k = 0; k < r.mesh.positions.length; k += 6) {
      const [x, y, , a, b] = r.mesh.positions.subarray(k, k + 6);
      near(signedDistance(x, y), -0.35, 6e-6);
      near(signedDistance(a, b), -0.35 - 1.8, 6e-6);
    }
    assert.equal(validateMesh(r.mesh).manifold, true);
  }
});
test("grayscale, wall magnification, and source incidence agree with a linear grayscale fixture", () => {
  const opts = {
    ...quick,
    minThickness: 0.7,
    maxThickness: 2.3,
    artwork: { width: 2, height: 2, pixels: Uint8Array.of(0, 255, 0, 255) },
  };
  const { thicknessGrid: grid, stats } = buildRelief({}, opts);
  const { width: n, height: h, values, cosines } = grid,
    emitterZ = 32,
    R = stats.outerWidth / 2;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < n; i++) {
      const z =
        stats.activeZMax -
        (j * (stats.activeZMax - stats.activeZMin)) / (h - 1);
      const x = R * Math.cos((i * 2 * Math.PI) / n);
      const u = (x * emitterZ) / (emitterZ - z) / stats.wallRadius;
      near(values[j * n + i], 0.7 + 1.6 * (1 - (u + 1) / 2));
      near(cosines[j * n + i], R / Math.hypot(R, emitterZ - z));
    }
  const flip = buildRelief({}, { ...opts, invert: true });
  for (let i = 0; i < values.length; i++)
    near(values[i] + flip.thicknessGrid.values[i], 3);
  const a = buildRelief({}, { ...quick, artwork: uniform(48) });
  const b = buildRelief(
    {},
    {
      ...quick,
      artwork: { width: 1, height: 1, pixels: btoa(String.fromCharCode(48)) },
    },
  );
  assert.deepEqual(a.mesh.positions, b.mesh.positions);
});
test("six-window carrier retains opaque ribs and transmits unblocked annular rays", () => {
  for (const shape of ["round", "square"]) {
    const c = buildReliefCarrier({ shape }),
      v = validateMesh(c);
    assert.ok(v.manifold && v.connected && v.volume > 0);
    const n = 256,
      e = 160,
      p = renderProjection(
        { components: [c], source: [0, 0, 32] },
        { resolution: n, extent: e, emitterSize: 0 },
      );
    const value = (x, y) =>
      p.visibility[
        Math.floor(((e - y) * n) / (2 * e)) * n +
          Math.floor(((x + e) * n) / (2 * e))
      ];
    assert.equal(value(105, 0), 0);
    assert.equal(
      value(105 * Math.cos(Math.PI / 6), 105 * Math.sin(Math.PI / 6)),
      1,
    );
  }
});
test("the relief export independently re-imports with vertex and edge manifoldness", async () => {
  const dir = await mkdtemp(join(tmpdir(), "relief-"));
  try {
    const files = [];
    for (const shape of ["round", "square"]) {
      const path = join(dir, shape + ".stl");
      await writeFile(path, encodeSTL(buildRelief({ shape }, quick).mesh));
      files.push(path);
    }
    const { stdout } = await promisify(execFile)("python3", [
      "tests/read_models.py",
      ...files,
    ]);
    for (const result of JSON.parse(stdout)) {
      assert.equal(result.vertex_manifold, true);
      assert.equal(result.watertight, true);
      assert.ok(result.signed_volume > 0);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("unsupported housings, thicknesses, assets and sample counts fail before mesh generation", () => {
  for (const options of [
    { maxThickness: 0.5 },
    { minThickness: 0.2 },
    { maxThickness: Infinity },
    { clearance: 0.01 },
    { radialSamples: 49 },
    { axialSamples: 512 },
    { artwork: { width: 513, height: 1, pixels: "" } },
  ])
    assert.throws(() => buildRelief({}, options));
  assert.throws(() => buildRelief({ lightExit: "rear" }));
  assert.throws(() => buildReliefCarrier({ lightExit: "rear" }));
});
test("0.4 mm fine sampling follows the fitted perimeter and reports hard caps", () => {
  const fine = fineReliefSampling({}, { spacing: 0.4 });
  assert.equal(fine.radialSamples, 720);
  assert.equal(fine.radialCapped, false);
  assert.ok(fine.meanArcSpacing <= 0.4 && fine.axialSpacing <= 0.4);
  const sq = fineReliefSampling({ shape: "square" }, { spacing: 0.4 });
  assert.equal(sq.radialCapped, true);
  assert.equal(sq.radialSamples, 768);
  const wide = buildRelief({ shape: "square" }, sq);
  near(wide.stats.maximumArcSpacing, sq.maximumArcSpacing);
  assert.ok(sq.maximumArcSpacing > sq.meanArcSpacing);
  assert.equal(wide.mesh.indices.length, 12 * 768 * (sq.axialSamples + 2));
  assert.ok(validateMesh(wide.mesh).manifold);
  assert.throws(() => buildRelief({}, { radialSamples: 776 }));
});
