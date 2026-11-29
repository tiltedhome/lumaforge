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
  buildReliefAssembly,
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

test("upper photo panel preserves the four source corners in printable thickness and clears the full carrier", () => {
  for (const shape of ["round", "square"]) {
    const project = { shape, emitterSize: 1.6 };
    const lamp = buildReliefAssembly(project);
    const resolution = 384,
      extent = 170;
    const visibility = renderProjection(lamp, {
      resolution,
      extent,
      samples: 9,
      emitterSize: 1.6,
    }).visibility;
    const visible = (x, y) =>
      visibility[
        Math.floor(((extent - y) * resolution) / (2 * extent)) * resolution +
          Math.floor(((extent + x) * resolution) / (2 * extent))
      ];
    for (const [w, h] of [
      [16, 24],
      [24, 16],
      [20, 20],
    ]) {
      const shades = [32, 96, 160, 224];
      const bytes = Uint8Array.from(
        { length: w * h },
        (_, i) => shades[(i % w < w / 2 ? 0 : 1) + (i / w < h / 2 ? 0 : 2)],
      );
      const opts = {
        ...fineReliefSampling(project),
        placement: "panel",
        artwork: {
          width: w,
          height: h,
          pixels: btoa(String.fromCharCode(...bytes)),
        },
      };
      const result = buildRelief(project, opts),
        bounds = result.stats.panelBounds;
      near(bounds.width / bounds.height, w / h);
      near(bounds.centerX, 0);
      assert.ok(bounds.bottom > geometryDimensions(project).innerWallRadius);
      for (let row = 0; row <= 16; row++)
        for (let col = 0; col <= 16; col++) {
          const x = bounds.left + (col / 16) * bounds.width,
            y = bounds.top - (row / 16) * bounds.height;
          assert.equal(
            visible(x, y),
            1,
            "Point inside full " +
              shape +
              " panel is shadowed (" +
              x +
              "," +
              y +
              ")",
          );
        }
      const grid = result.thicknessGrid,
        seen = new Uint32Array(4);
      for (let j = 1; j <= grid.height; j++)
        for (let i = 0; i < grid.width; i++) {
          const vi = 6 * (j * grid.width + i),
            [x, y, z] = result.mesh.positions.subarray(vi, vi + 3);
          const m = 32 / (32 - z),
            u = (x * m - bounds.left) / bounds.width,
            v = (bounds.top - y * m) / bounds.height;
          const k = (grid.height - j) * grid.width + i,
            t = grid.values[k];
          if (u < -0.001 || v < -0.001 || u > 1.001 || v > 1.001) {
            near(t, opts.maxThickness ?? 2);
            continue;
          }
          const cornerU =
            u > 0.01 && u < 0.18 ? 0 : u > 0.82 && u < 0.99 ? 1 : -1;
          const cornerV =
            v > 0.01 && v < 0.18 ? 0 : v > 0.82 && v < 0.99 ? 1 : -1;
          if (cornerU < 0 || cornerV < 0) continue;
          const quadrant = cornerU + 2 * cornerV;
          near(t, 0.8 + 1.2 * (1 - shades[quadrant] / 255));
          seen[quadrant]++;
        }
      assert.ok(
        seen.every((n) => n > 0),
        "Each corner must appear in the manufactured mesh.",
      );
      const persisted = buildRelief(project, JSON.parse(JSON.stringify(opts)));
      assert.deepEqual(persisted.mesh.positions, result.mesh.positions);
    }
  }
});
test("photo panel keeps the surround dark when the image is inverted and preserves legacy wall placement", () => {
  const artwork = {
    width: 2,
    height: 2,
    pixels: btoa(String.fromCharCode(0, 255, 255, 0)),
  };
  const base = buildRelief({}, { ...quick, artwork }),
    wall = buildRelief({}, { ...quick, artwork, placement: "wall" });
  assert.deepEqual(base.mesh.positions, wall.mesh.positions);
  const panel = buildRelief(
    {},
    { ...quick, artwork, placement: "panel", invert: true },
  );
  for (let j = 0; j < panel.thicknessGrid.height; j++)
    near(panel.thicknessGrid.values[j * panel.thicknessGrid.width], 2);
  assert.throws(() => buildRelief({}, { ...quick, placement: "invalid" }));
});
