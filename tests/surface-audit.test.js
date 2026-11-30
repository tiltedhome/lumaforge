import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { auditSidewall } from "../scripts/sidewall-audit.js";
import { auditSurface } from "../scripts/surface-audit.js";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { createPattern } from "../src/patterns.js";
import { freshProject, parseProject } from "../src/state.js";
import { encodeSTL } from "../src/exports.js";

const run = promisify(execFile);

test("surface audit distinguishes intersecting, just touching and separated coplanar faces", () => {
  const positions = [0, 0, 0, 4, 0, 0, 0, 4, 0];
  const fixture = (second) => ({
    positions: Float32Array.from([...positions, ...second]),
    indices: Uint32Array.from([0, 1, 2, 3, 4, 5]),
  });
  assert.equal(auditSurface(fixture([1, 1, -1, 1, 1, 1, 2, 1, 0])).length, 1);
  assert.equal(auditSurface(fixture([1, 1, 0, 3, 1, 0, 1, 2, 0])).length, 1);
  assert.equal(auditSurface(fixture([2, 2, 0, 3, 2, 0, 3, 3, 0])).length, 0);
  assert.equal(auditSurface(fixture([4, 2, 0, 3, 2, 0, 3, 3, 0])).length, 0);
});

for (const slug of ["harmonic-bloom", "square-resonance", "radial-fan"]) {
  test(`shipped ${slug} parts reproduce from the project and have no detected crossing faces`, async () => {
    const dir = `examples/${slug}`;
    const project = parseProject(readFileSync(`${dir}/project.json`, "utf8"));
    if (slug === "radial-fan") assert.deepEqual(project, freshProject());
    assert.equal(project.version, 2);
    assert.equal(project.lightExit, "side");
    const fn = createPattern(project.pattern),
      radius = geometryDimensions(project).wallRadius;
    const g = buildGeometry(project, (x, y) => fn(x / radius, y / radius));
    const files = [];
    for (const mesh of g.components) {
      assert.deepEqual(
        auditSurface(mesh),
        [],
        mesh.name + " contains intersecting faces.",
      );
      const file = mesh.name.toLowerCase().replace(/\s+/g, "-") + ".stl";
      const path =
        (slug === "radial-fan" && mesh !== g.housing
          ? "examples/harmonic-bloom"
          : dir) +
        "/" +
        file;
      files.push(path);
      assert(
        readFileSync(path).equals(encodeSTL(mesh)),
        mesh.name +
          " differs from sample STL; reproduce with node scripts/examples.js.",
      );
    }
    const reported = JSON.parse(
      readFileSync(dir + "/manufacturing.json", "utf8"),
    );
    assert(
      reported.minimumSampledWebMm >= project.minFeature,
      "Sampled sleeve web below printer constraint.",
    );
    assert(
      reported.minimumSampledOpeningMm >= project.nozzle,
      "Sample aperture narrower than the configured nozzle.",
    );
    const imported = JSON.parse(
      (
        await run("python3", ["tests/read_models.py", ...files], {
          encoding: "utf8",
        })
      ).stdout,
    );
    const slices = JSON.parse(
      (
        await run(
          "python3",
          ["scripts/slice_audit.py", String(project.layerHeight), ...files],
          { encoding: "utf8" },
        )
      ).stdout,
    );
    for (const [i, slice] of slices.entries()) {
      assert.deepEqual(slice, reported.parts[i].sliceAudit);
      assert.equal(slice.layersWithBrokenLoops, 0, reported.parts[i].name);
      assert.equal(slice.emptyLayers, 0, reported.parts[i].name);
    }
    let volumeMm3 = 0,
      triangles = 0;
    for (const part of imported) {
      assert(part.watertight && part.vertex_manifold && part.signed_volume > 0);
      volumeMm3 += part.signed_volume;
      triangles += part.triangles;
    }
    assert.equal(reported.triangles, triangles);
    assert(Math.abs(reported.volumeCm3 - volumeMm3 / 1000) < 1e-6);
    assert(Math.abs(reported.massG - (volumeMm3 * 1.27) / 1000) < 1e-6); // PETG, 100% deposition
    const extrusionRate = project.nozzle * project.layerHeight * 45;
    assert(
      Math.abs(reported.extrusionMinutes - volumeMm3 / extrusionRate / 60) <
        1e-6,
    );
  });
}

for (const shape of ["round", "square"]) {
  test(`Radial fan ${shape} exterior rays traverse the exported sleeve and stop at a side cover`, () => {
    const project = { ...freshProject(), shape };
    const dims = geometryDimensions(project),
      field = createPattern(project.pattern);
    const g = buildGeometry(project, (x, y) =>
      field(x / dims.wallRadius, y / dims.wallRadius),
    );
    const housingBytes =
      shape === "round"
        ? readFileSync("examples/radial-fan/housing.stl")
        : Buffer.from(encodeSTL(g.housing));
    const facets = housingBytes.readUInt32LE(80);
    const positions = new Float32Array(facets * 9);
    for (let face = 0; face < facets; face++) {
      for (let coordinate = 0; coordinate < 9; coordinate++)
        positions[9 * face + coordinate] = housingBytes.readFloatLE(
          96 + 50 * face + 4 * coordinate,
        );
    }
    const housing = {
      name: "Decoded housing",
      positions,
      indices: Uint32Array.from({ length: facets * 3 }, (_, i) => i),
    };
    const model = { ...g, housing, components: [housing, g.mount, g.cap] };
    const blank = buildGeometry(project, () => false);
    for (const samples of [1, 4]) {
      const audit = auditSidewall(model, blank, dims, {
        resolution: 241,
        extent: dims.wallRadius * (shape === "round" ? 1.16 : 1.48),
        samples,
        emitterSize: project.emitterSize,
      });
      assert(audit.visibleBase > 5000, "Uncovered exterior rays");
      assert.equal(audit.allWithSleeveCovered, 0);
      assert.equal(audit.changedWhenRearCovered, 0);
      if (samples === 1) {
        assert.equal(audit.unobstructedReferenceRays, 48);
        assert.equal(audit.blankSidewallHits, 48);
      }
    }
  });
}
