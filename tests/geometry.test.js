import test from "node:test";
import assert from "node:assert/strict";
import { rayAtPlane } from "../src/geometry.js";

test("finite-thickness tapered square transmits its analytic 4x wall footprint", () => {
  let union = 0,
    intersection = 0;
  for (let y = -49.5; y < 50; y++)
    for (let x = -49.5; x < 50; x++) {
      const expected = x > -32 && x < 32 && y > -20 && y < 20;
      const actual = [
        [24, 8, 5],
        [22, 10, 6.25],
      ].every(([z, w, h]) => {
        const hit = rayAtPlane([0, 0, 32], [x, y, 0], z);
        return Math.abs(hit[0]) < w && Math.abs(hit[1]) < h;
      });
      if (actual || expected) union++;
      if (actual && expected) intersection++;
    }
  assert.equal(union, 2560);
  assert.equal(intersection / union, 1);
  assert.equal(rayAtPlane([0, 0, 32], [1, 1, 32], 24), null);
});

import {
  buildGeometry,
  geometryDimensions,
  validateMesh,
} from "../src/geometry.js";

test("randomized round and square shells remain single, oriented closed solids", () => {
  let seed = 71592;
  const next = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let i = 0; i < 16; i++) {
    const size = 88 + next() * 35;
    const project = {
      shape: i % 2 ? "square" : "round",
      width: size,
      diameter: size,
      thickness: 1.6 + next() * 0.7,
      cornerRadius: 2 + next() * 17,
      emitterZ: 30 + next() * 5,
      depth: 48,
      minFeature: 0.8 + next() * 0.6,
    };
    const g = buildGeometry(
      project,
      (x, y) => Math.sin(x / 7) * Math.cos(y / 9) > 0.05,
    );
    assert.ok(g.mask.open > 0);
    for (const mesh of g.components) {
      const m = validateMesh(mesh);
      assert.ok(
        m.manifold && m.watertight && m.connected && m.finite,
        mesh.name + JSON.stringify(m),
      );
      assert.ok(m.volume > 0);
    }
    const cap = validateMesh(g.cap);
    assert.ok(Math.abs(cap.bounds.max[0] * 2 - size) < 1e-4);
    assert.ok(Math.abs(cap.bounds.max[2] - project.depth) < 1e-4);
  }
});

test("default mounting bore and front thermally conductive stack have geometric clearance", () => {
  const d = geometryDimensions(),
    g = buildGeometry({}, () => true);
  assert.ok(
    d.inner - 2 * d.thickness >=
      Math.hypot(d.pcbWidth, d.pcbLength) / 2 + d.clearance,
  );
  assert.ok(
    d.depth - d.thickness >
      d.emitterZ + d.substrateThickness + d.heatsinkHeight,
  );
  assert.equal(g.stats.warnings.length, 0);
  assert.ok(
    g.mask.bridged > 0,
    "a radial tie must reconnect an annulus cut all the way around",
  );
  for (const mesh of g.components) assert.ok(validateMesh(mesh).manifold);
});

test("reject invalid housing dimensions and conflicting mechanical parameters", () => {
  assert.throws(() => buildGeometry({ depth: 8 }));
  assert.throws(() => buildGeometry({ mountDiameter: 96 }));
  assert.throws(() => buildGeometry({ screwDiameter: -1 }));
  assert.throws(() => buildGeometry({ thickness: Infinity }));
  assert.throws(() => buildGeometry({ heatsinkDiameter: 500 }));
});

test("mesh audit detects a reversed and missing face", () => {
  const mesh = buildGeometry().hardware[2];
  const flipped = { ...mesh, indices: mesh.indices.slice() };
  [flipped.indices[0], flipped.indices[2]] = [
    flipped.indices[2],
    flipped.indices[0],
  ];
  assert.ok(validateMesh(flipped).misoriented > 0);
  assert.ok(
    !validateMesh({ ...mesh, indices: mesh.indices.slice(3) }).watertight,
  );
});

test("serviceable post retains the mask and the screw carrier clears the default stack", () => {
  const d = geometryDimensions(),
    g = buildGeometry({}, () => true);
  assert.ok(validateMesh(g.mount).bounds.max[2] > d.zNear + d.clearance);
  assert.ok(g.hardware.find((x) => x.name === "Metal spacers"));
  const sink = g.hardware.find((x) => x.name === "Heatsink");
  assert.ok(validateMesh(sink).manifold);
  assert.ok(validateMesh(sink).bounds.max[2] < d.depth - d.thickness);
  assert.ok(
    validateMesh(g.hardware.find((x) => x.name === "Metal spacers")).shells ===
      4,
  );
  for (const angle of [0, 31, 90, 180, 359]) {
    const changed = buildGeometry({ cableAngle: angle });
    assert.ok(validateMesh(changed.mount).manifold);
  }
});

import { renderProjection, analyzeProjection } from "../src/optics.js";
test("fitted physical contours resolve an off-axis disk and curved eight-lobed ring", () => {
  const disk = (x, y) => (x - 100) ** 2 + (y - 10) ** 2 <= 18 ** 2;
  const petals = (x, y) =>
    Math.abs(Math.hypot(x, y) - (96 + 20 * Math.cos(8 * Math.atan2(y, x)))) < 6;
  for (const target of [disk, petals]) {
    const g = buildGeometry({}, target);
    const image = renderProjection(g, {
      resolution: 601,
      extent: 155,
      samples: 1,
    });
    const result = analyzeProjection(image, target, {
      footprint: (x, y) => Math.hypot(x, y) < 48,
    });
    assert.ok(
      result.visibleIoU > 0.95,
      JSON.stringify({ iou: result.visibleIoU, fixture: target.name }),
    );
    assert.equal(result.occluded, 0);
    assert.equal(g.mask.bridgeWallQuads.length, g.mask.bridged);
    const { positions: v, indices: f } = g.housing;
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i] * 3,
        b = f[i + 1] * 3,
        c = f[i + 2] * 3;
      if (
        v[a + 2] === g.mask.zNear &&
        v[b + 2] === g.mask.zNear &&
        v[c + 2] === g.mask.zNear
      ) {
        assert.ok(
          (v[b] - v[a]) * (v[c + 1] - v[a + 1]) -
            (v[b + 1] - v[a + 1]) * (v[c] - v[a]) >
            0,
        );
      }
    }
  }
});
