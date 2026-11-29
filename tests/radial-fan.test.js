import test from "node:test";
import assert from "node:assert/strict";
import {
  freshProject,
  loadProject,
  parseProject,
  DEFAULT_PROJECT,
} from "../src/state.js";
import { createPattern, DEFAULT_PATTERN } from "../src/patterns.js";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { renderProjection, analyzeProjection } from "../src/optics.js";
import { auditSidewall } from "../scripts/sidewall-audit.js";

test("empty storage opens a new radial fan and existing projects retain their own artwork", async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let value = null;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => value },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  const project = await loadProject();
  assert.equal(project.pattern.id, "radial-fan");
  assert.equal(project.lightExit, "side");
  assert.equal(project.led, true);
  project.pattern.symmetry = 5;
  assert.equal(freshProject().pattern.symmetry, 8);
  assert.equal(DEFAULT_PROJECT.pattern.id, "harmonic-bloom");
  assert.equal(DEFAULT_PATTERN.id, "harmonic-bloom");
  value = JSON.stringify(DEFAULT_PROJECT);
  assert.deepEqual(await loadProject(), DEFAULT_PROJECT);
  value = JSON.stringify(project);
  assert.deepEqual(await loadProject(), parseProject(value));
});
test("eight separate fans widen through actual sleeve openings with analytically measurable gaps", () => {
  const p = freshProject(),
    d = geometryDimensions(p);
  const field = createPattern(p.pattern),
    target = (x, y) => field(x / d.wallRadius, y / d.wallRadius);
  const g = buildGeometry(p, target),
    extent = d.wallRadius * 1.16;
  const expected = (x, y) => {
    const r = Math.hypot(x, y),
      u = (r / 144 - 0.45) / (0.965 - 0.45);
    if (u < 0 || u > 1) return false;
    const angle = ((Math.atan2(y, x) * 180) / Math.PI - 5.625 + 360) % 45;
    return Math.min(angle, 45 - angle) <= 4.5 + 7.2 * u;
  };
  assert.equal(g.mask.bridged, 0);
  assert.ok(g.mask.minimumSampledWeb >= p.minFeature);
  assert.ok(g.mask.minimumSampledOpening >= p.nozzle);
  for (const [samples, size, resolution, minScore] of [
    [1, 0, 384, 0.985],
    [4, 1.6, 384, 0.965],
    [16, 1.6, 512, 0.98],
  ]) {
    const image = renderProjection(g, {
      extent,
      resolution,
      samples,
      emitterSize: size,
      beamAngle: p.beamAngle,
    });
    const metrics = analyzeProjection(image, expected, {
      footprint: (x, y) => Math.hypot(x, y) <= d.radius,
    });
    assert.equal(metrics.occluded, 0);
    assert.ok(
      metrics.visibleIoU > minScore,
      JSON.stringify({ size, samples, iou: metrics.visibleIoU }),
    );
    function sample(r, angle) {
      const theta = (angle * Math.PI) / 180,
        x = r * Math.cos(theta),
        y = r * Math.sin(theta);
      return image.visibility[
        Math.floor(((extent - y) * resolution) / (2 * extent)) * resolution +
          Math.floor(((x + extent) * resolution) / (2 * extent))
      ];
    }
    for (let i = 0; i < 8; i++) {
      const axis = 5.625 + 45 * i;
      for (const r of [75, 98, 124]) {
        assert.equal(sample(r, axis), 1);
        assert.equal(sample(r, axis + 22.5), 0);
      }
      assert.equal(sample(78, axis + 8), 0);
      assert.equal(sample(124, axis + 8), 1);
    }
  }
  const audit = auditSidewall(
    g,
    buildGeometry(p, () => false),
    d,
    { resolution: 128, extent, emitterSize: 1.6, samples: 4 },
  );
  assert.ok(audit.visibleBase > 1000);
  assert.equal(audit.allWithSleeveCovered, 0);
  assert.equal(audit.changedWhenRearCovered, 0);
});
