import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { auditSurface } from "../scripts/surface-audit.js";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { createPattern } from "../src/patterns.js";
import { encodeSTL } from "../src/exports.js";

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

for (const slug of ["harmonic-bloom", "square-resonance"]) {
  test(`shipped ${slug} parts reproduce from the project and have no detected crossing faces`, () => {
    const dir = `examples/${slug}`;
    const project = JSON.parse(readFileSync(`${dir}/project.json`, "utf8"));
    const fn = createPattern(project.pattern),
      radius = geometryDimensions(project).wallRadius;
    const g = buildGeometry(project, (x, y) => fn(x / radius, y / radius));
    for (const mesh of g.components) {
      assert.deepEqual(
        auditSurface(mesh),
        [],
        mesh.name + " contains intersecting faces.",
      );
      const file = mesh.name.toLowerCase().replace(/\s+/g, "-") + ".stl";
      assert(
        readFileSync(`${dir}/${file}`).equals(encodeSTL(mesh)),
        mesh.name +
          " differs from sample STL; reproduce with node scripts/examples.js.",
      );
    }
  });
}
