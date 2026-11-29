import test from "node:test";
import assert from "node:assert/strict";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { createPattern } from "../src/patterns.js";
import { renderProjection } from "../src/optics.js";
import { inspectLightPaths } from "../src/path-inspector.js";
import { nearestHit } from "../scripts/sidewall-audit.js";

for (const shape of ["round", "square"])
  for (const lightExit of ["side", "rear"]) {
    test(
      shape +
        " " +
        lightExit +
        " section transmits only clear 3D rays, ending its blocked ray on the first opaque triangle",
      () => {
        const p = { shape, lightExit },
          d = geometryDimensions(p),
          field = createPattern({});
        const m = buildGeometry(p, (x, y) =>
          field(x / d.wallRadius, y / d.wallRadius),
        );
        const im = renderProjection(m, {
          extent: 200,
          resolution: 130,
          samples: 4,
        });
        const cut = inspectLightPaths(m, im);
        const meshes = [...m.components, ...m.hardware];
        assert.ok(cut.rays.length > 0 && cut.rays.length <= 12);
        assert.ok(cut.parts.filter((part) => part.segments.length).length >= 6);
        const blank = buildGeometry(p, () => false);
        for (const ray of cut.rays) {
          const dir = [cut.ux * ray.wallR, cut.uy * ray.wallR, -cut.height];
          for (const mesh of meshes)
            assert.equal(
              nearestHit(mesh, cut.source, dir),
              Infinity,
              "ray hit " + mesh.name,
            );
          assert.equal(
            ray.exitFace,
            lightExit === "side" ? "Sidewall" : "Rear",
          );
          const intercept = nearestHit(blank.housing, cut.source, dir);
          assert.ok(intercept > 0 && intercept < 1);
          const hitZ = cut.height * (1 - intercept);
          if (lightExit === "side") assert.ok(hitZ > m.mask.zRearTop);
          else
            assert.ok(
              hitZ >= m.mask.zFar - 0.001 && hitZ <= m.mask.zNear + 0.001,
            );
          assert.ok(
            Math.abs(ray.exitR - ray.wallR * (1 - ray.exitZ / cut.height)) <
              1e-8,
          );
        }
        assert.ok(cut.blocked.length > 0);
        for (const ray of cut.blocked.filter((b) => b.wallR !== 0)) {
          const dir = [cut.ux * ray.wallR, cut.uy * ray.wallR, -cut.height];
          const t = Math.min(
            ...meshes.map((mesh) => nearestHit(mesh, cut.source, dir)),
          );
          assert.ok(
            Math.abs(cut.height * (1 - t) - ray.z) < 0.001,
            "blocked endpoint differs from first 3D triangle",
          );
        }
      },
    );
  }
test("a sealed shell stays dark even when a supplied illumination map claims complete transmission", () => {
  const model = buildGeometry({}, () => false);
  const fake = {
    extent: 180,
    width: 20,
    height: 20,
    visibility: new Float32Array(400).fill(1),
  };
  const data = inspectLightPaths(model, fake);
  assert.equal(data.rays.length, 0);
  assert.ok(data.blocked.length);
});
test("a manual section and an unlit source retain the true cut without drawing any light rays", () => {
  const m = buildGeometry({}, () => true);
  const on = inspectLightPaths(m, null, { angleDegrees: 31 }),
    off = inspectLightPaths(m, null, { angleDegrees: 31, lightOn: false });
  assert.ok(on.rays.length);
  assert.equal(off.rays.length, 0);
  assert.equal(off.blocked.length, 0);
  assert.ok(Math.abs(off.angleDegrees - 31) < 0.00001);
  assert.deepEqual(off.parts, on.parts);
});
