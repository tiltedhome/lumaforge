import test from "node:test";
import assert from "node:assert/strict";
import { auditSidewall } from "../scripts/sidewall-audit.js";
import {
  buildGeometry,
  geometryDimensions,
  validateMesh,
} from "../src/geometry.js";
import { createPattern } from "../src/patterns.js";
import { encodeSTL } from "../src/exports.js";
import { renderProjection, analyzeProjection } from "../src/optics.js";

function plate(x0, y0, x1, y1, z) {
  return {
    positions: new Float32Array([x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z]),
    indices: new Uint32Array([0, 1, 2, 2, 3, 0]),
  };
}

// Square screen at z=10, source at z=20. The offset opening projects at 2x.
function fixture() {
  return {
    source: [0, 0, 20],
    components: [
      plate(-50, -50, 2, 50, 10),
      plate(7, -50, 50, 50, 10),
      plate(2, -50, 7, -3, 10),
      plate(2, 4, 7, 50, 10),
    ],
    hardware: [],
  };
}

function world(image, i) {
  return [
    ((2 * ((i % image.width) + 0.5)) / image.width - 1) * image.extent,
    (1 - (2 * (Math.floor(i / image.width) + 0.5)) / image.height) *
      image.extent,
  ];
}

test("off-axis aperture maps to the analytic wall silhouette with correct handedness", (t) => {
  const result = renderProjection(fixture(), {
    extent: 19,
    resolution: 173,
    samples: 1,
  });
  let intersection = 0,
    union = 0;
  for (let i = 0; i < result.data.length; i++) {
    const [x, y] = world(result, i);
    const analytic = x > 4 && x < 14 && y > -6 && y < 8;
    const predicted = result.visibility[i] > 0;
    intersection += analytic && predicted ? 1 : 0;
    union += analytic || predicted ? 1 : 0;
  }
  t.diagnostic(
    "Analytic point-source silhouette IoU = " + intersection / union,
  );
  assert.ok(intersection / union >= 0.95);
});

test("finite square emitter creates analytically bounded penumbra", (t) => {
  const image = renderProjection(fixture(), {
    extent: 19,
    resolution: 191,
    samples: 16,
    emitterSize: 4,
  });
  let error = 0,
    count = 0,
    partial = 0;
  for (let i = 0; i < image.data.length; i++) {
    const [x, y] = world(image, i);
    if (Math.abs(y) > 2) continue;
    // At z=10 the wall-to-source magnification is 2. A source offset of +s
    // shifts the shadow by -s on the wall. Width of transition = emitter size.
    const exact = Math.max(0, Math.min(2, 14 - x) - Math.max(-2, 4 - x)) / 4;
    const predicted = image.visibility[i];
    partial += predicted > 0 && predicted < 1 ? 1 : 0;
    error += Math.abs(predicted - exact);
    count++;
  }
  t.diagnostic(
    "Finite-source visibility MAE on center strip = " + error / count,
  );
  assert.ok(partial > 0);
  assert.ok(error / count < 0.025);
});

test("driver occlusion, finite housing thickness and rear-facing emission", () => {
  const model = fixture();
  const options = { extent: 19, resolution: 121, samples: 1 };
  const base = renderProjection(model, options);
  model.hardware.push(plate(0, -10, 5, 10, 5));
  const blocked = renderProjection(model, options);
  model.hardware[0] = plate(0, -10, 5, 10, 21);
  const behind = renderProjection(model, options);
  model.components.push(plate(6, -8, 15, 8, 8));
  const thick = renderProjection(model, options);
  const total = (a) => a.visibility.reduce((sum, n) => sum + n, 0);
  assert.ok(total(blocked) < total(base));
  assert.deepEqual(behind.data, base.data);
  assert.ok(total(thick) < total(base));
});

test("Lambertian intensity follows inverse square distance and incidence cosine", () => {
  const image = renderProjection(
    { source: [0, 0, 20], components: [], hardware: [] },
    { resolution: 31, extent: 30, samples: 1, beamAngle: 120, brightness: 0.7 },
  );
  for (let i = 0; i < image.data.length; i++) {
    const [x, y] = world(image, i);
    const expected = 0.7 * (400 / (400 + x * x + y * y)) ** 2;
    assert.ok(Math.abs(image.data[i] - expected) < 1e-6);
  }
});

test("rasterized perspective shadows agree with independent facet intersection", () => {
  const tri = {
    positions: new Float32Array([-2, -6, 3, 8, -3, 13, 3, 5, 21]),
    indices: new Uint32Array([0, 1, 2]),
  };
  const source = [1, 2, 18],
    model = { source, components: [tri], hardware: [] };
  const img = renderProjection(model, {
    resolution: 79,
    extent: 18,
    samples: 1,
  });
  const a = [-2, -6, 3],
    b = [8, -3, 13],
    c = [3, 5, 21];
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const dot = (a, b) => a.reduce((v, n, i) => v + n * b[i], 0);
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  let disagreement = 0;
  for (let i = 0; i < img.data.length; i++) {
    const [x, y] = world(img, i),
      dir = sub([x, y, 0], source);
    const e1 = sub(b, a),
      e2 = sub(c, a),
      h = cross(dir, e2),
      s = sub(source, a);
    const inv = 1 / dot(e1, h),
      q = cross(s, e1);
    const u = dot(s, h) * inv,
      v = dot(dir, q) * inv,
      t = dot(e2, q) * inv;
    const hit = u >= 0 && v >= 0 && u + v <= 1 && t > 0 && t <= 1;
    disagreement += hit === (img.visibility[i] === 0) ? 0 : 1;
  }
  assert.ok(disagreement <= 2, "disagreed on " + disagreement + " rays");
});

test("diagnostics account for hidden targets without scoring them as achieved", () => {
  const image = { width: 4, height: 1, extent: 2, visibility: [0, 1, 1, 0] };
  const stats = analyzeProjection(image, (x) => x < 0 || x > 1, {
    footprint: (x) => x < -1,
  });
  assert.deepEqual([...stats.map], [4, 1, 3, 2]);
  assert.equal(stats.achieved, 1);
  assert.equal(stats.occluded, 1);
  assert.equal(stats.lost, 1);
  assert.equal(stats.stray, 1);
  assert.equal(stats.visibleIoU, 1 / 3);
});

for (const shape of ["round", "square"]) {
  test(
    "complete " + shape + " assembly projects a feasible half-annulus",
    (t) => {
      const dims = geometryDimensions({ shape });
      // Independent signed-distance definition of the requested 2D footprint.
      function inside(x, y, half) {
        if (shape === "round") return Math.hypot(x, y) < half;
        const corner = (half * dims.cornerRadius) / dims.radius;
        return (
          Math.hypot(
            Math.max(0, Math.abs(x) - half + corner),
            Math.max(0, Math.abs(y) - half + corner),
          ) <= corner
        );
      }
      const target = (x, y) => x > 0 && inside(x, y, 144) && !inside(x, y, 64);
      const model = buildGeometry({ shape }, target);
      const image = renderProjection(model, {
        extent: 180,
        resolution: 257,
        samples: 1,
      });
      const check = analyzeProjection(image, target, {
        footprint: (x, y) => inside(x, y, dims.radius),
      });
      t.diagnostic(
        shape +
          " complete-model IoU = " +
          check.visibleIoU +
          "; occluded desired pixels = " +
          check.occluded,
      );
      assert.equal(check.occluded, 0);
      assert.ok(check.desired > 15000 / 2);
      assert.ok(check.visibleIoU >= 0.95);
      const blank = buildGeometry({ shape }, () => false);
      for (const samples of [1, 16]) {
        const experiment = auditSidewall(model, blank, dims, { samples });
        t.diagnostic(JSON.stringify(experiment));
        assert.ok(
          experiment.visibleBase > 7500,
          "the open sleeve must illuminate the wall",
        );
        assert.equal(
          experiment.visibleWithSleeveCovered,
          0,
          "opaque side band must extinguish exterior emission",
        );
        assert.equal(
          experiment.allWithSleeveCovered,
          0,
          "rear deck, fastener, cable exit or mount leaks direct light",
        );
        assert.equal(
          experiment.changedWhenRearCovered,
          0,
          "rear shadow stop must leave every wall sample unchanged",
        );
        if (samples === 1) {
          assert.equal(experiment.referenceRays, 48);
          assert.equal(experiment.unobstructedReferenceRays, 48);
          assert.equal(
            experiment.blankSidewallHits,
            48,
            "the closed copy must intercept each transmitted segment in its sleeve",
          );
        }
      }
    },
  );
}

test("missed target within a structural repair is counted once, preserving the IoU denominator", () => {
  const image = {
    width: 4,
    height: 2,
    extent: 2,
    visibility: [0, 0, 1, 1, 0, 0, 1, 1],
  };
  const result = analyzeProjection(image, () => true, {
    bridgeWallQuads: [[-2, 0, -1, 0, -1, 2, -2, 2]],
  });
  assert.deepEqual([...result.map], [6, 2, 1, 1, 2, 2, 1, 1]);
  assert.equal(result.bridgeLoss, 1);
  assert.equal(result.lost, 4);
  assert.equal(result.visibleIoU, 0.5);
});

test("legacy rear stencil is independently distinguished from a perimeter stencil", () => {
  const config = { lightExit: "rear" };
  const target = (x, y) =>
    x > 0 && Math.hypot(x, y) > 64 && Math.hypot(x, y) < 140.8;
  const model = buildGeometry(config, target);
  const blank = buildGeometry(config, () => false);
  const dims = geometryDimensions(config);
  const check = auditSidewall(model, blank, dims);
  assert.ok(check.visibleBase > 7500);
  assert.equal(check.visibleWithSleeveCovered, check.visibleBase);
  assert.ok(check.changedWhenRearCovered >= check.visibleBase);
  assert.equal(check.blankSidewallHits, 0);
});

test("finite-source blur across a thick sidewall edge agrees with independent emitter-area integration", (t) => {
  const wall = (x) => ({
    positions: new Float32Array([x, -50, 0, x, 0, 0, x, 0, 20, x, -50, 20]),
    indices: new Uint32Array([0, 1, 2, 2, 3, 0]),
  });
  const model = {
    source: [0, 0, 20],
    components: [wall(5), wall(6)],
    hardware: [],
  };
  const image = renderProjection(model, {
    resolution: 256,
    extent: 22,
    emitterSize: 1.6,
    samples: 16,
  });
  let sum = 0,
    count = 0,
    max = 0;
  for (let i = 0; i < image.visibility.length; i++) {
    const [x, y] = world(image, i);
    if (x < 12 || x > 20 || Math.abs(y) > 1.5) continue;
    // For source (u,v), intersection at side x=a has positive y iff
    // v > -(a-u)*y/(x-a). Both the 5 and 6 mm faces must clear the edge.
    // Integrate the exact cleared emitter height independently along u.
    let integral = 0;
    for (let j = 0; j < 256; j++) {
      const u = -0.8 + (1.6 * (j + 0.5)) / 256;
      const vmin = Math.max((-(5 - u) * y) / (x - 5), (-(6 - u) * y) / (x - 6));
      integral += Math.max(0, Math.min(1, (0.8 - vmin) / 1.6)) / 256;
    }
    if (integral <= 0 || integral >= 1) continue;
    const error = Math.abs(image.visibility[i] - integral);
    sum += error;
    count++;
    max = Math.max(max, error);
  }
  t.diagnostic(
    "4x4 source MAE on partial-transmission side-edge samples = " +
      sum / count +
      "; maximum = " +
      max,
  );
  assert.ok(count > 400);
  assert.ok(sum / count < 0.065);
  assert.ok(max < 0.126);
});

// Re-index coordinates from binary STL facet records before the forward pass.
// The solver never sees the procedural lunar field or the original housing.
function readOpticalSTL(bytes) {
  const records = new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  );
  const facets = records.getUint32(80, true),
    lookup = new Map(),
    coords = [],
    indices = [];
  assert.equal(bytes.byteLength, 84 + 50 * facets);
  for (let f = 0; f < facets; f++)
    for (let j = 0; j < 3; j++) {
      const start = 84 + f * 50 + 12 + j * 12;
      const vertex = [0, 4, 8].map((k) => records.getFloat32(start + k, true));
      const key = vertex.join(",");
      if (!lookup.has(key)) {
        lookup.set(key, coords.length / 3);
        coords.push(...vertex);
      }
      indices.push(lookup.get(key));
    }
  return {
    name: "Re-imported lunar housing",
    positions: Float32Array.from(coords),
    indices: Uint32Array.from(indices),
  };
}

for (const shape of ["round", "square"]) {
  test(
    "exported " +
      shape +
      " sleeve projects the eight lunar phases with correct handedness",
    (t) => {
      const dims = geometryDimensions({ shape }),
        field = createPattern({ id: "moon-phases" });
      const model = buildGeometry({ shape }, (x, y) =>
        field(x / dims.wallRadius, y / dims.wallRadius),
      );
      const housing = readOpticalSTL(encodeSTL(model.housing));
      const check = validateMesh(housing);
      assert.ok(
        check.watertight &&
          check.manifold &&
          check.connected &&
          check.volume > 0,
      );
      const independent = {
        ...model,
        components: model.components.map((p) =>
          p === model.housing ? housing : p,
        ),
      };
      const pathCheck = auditSidewall(
        { ...independent, housing },
        buildGeometry({ shape }, () => false),
        dims,
        { resolution: 193, extent: 162 },
      );
      assert.equal(pathCheck.allWithSleeveCovered, 0);
      assert.equal(pathCheck.changedWhenRearCovered, 0);
      assert.equal(pathCheck.unobstructedReferenceRays, 48);
      assert.equal(pathCheck.blankSidewallHits, 48);
      const orbit = 0.76 * dims.wallRadius,
        disk = 0.16 * dims.wallRadius;
      const centers = Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        return {
          x: orbit * Math.sin(a),
          y: orbit * Math.cos(a),
          cos: Math.cos(a),
        };
      });
      for (const samples of [1, 16]) {
        const options = {
          extent: 162,
          resolution: 288,
          samples,
          emitterSize: 1.6,
        };
        const image = renderProjection(independent, options);
        if (samples === 1)
          assert.deepEqual(
            image.visibility,
            renderProjection(model, options).visibility,
          );
        let overlap = 0,
          union = 0;
        const total = Array(8).fill(0),
          open = Array(8).fill(0),
          left = Array(8).fill(0),
          right = Array(8).fill(0);
        for (let i = 0; i < image.visibility.length; i++) {
          const [x, y] = world(image, i),
            k = (8 + Math.round((Math.atan2(x, y) * 4) / Math.PI)) % 8;
          const center = centers[k],
            u = (x - center.x) / disk,
            v = (y - center.y) / disk;
          const inDisk = u * u + v * v < 1;
          // Independently evaluate horizontal scanlines: the terminator is an
          // ellipse with half-width |cos(phase)| at the equator. No use of the
          // generator, hardware clipping, or sacrificed target pixels here.
          const edge = Math.sqrt(Math.max(0, 1 - v * v)) * center.cos;
          const expected =
            inDisk && k !== 0 && (k === 4 || (k < 4 ? u > edge : u < -edge));
          const visible = image.visibility[i] >= 0.5;
          if (visible || expected) union++;
          if (visible && expected) overlap++;
          if (inDisk) {
            total[k]++;
            if (visible) {
              open[k]++;
              if (u < 0) left[k]++;
              else right[k]++;
            }
          }
        }
        const fractions = open.map((n, k) => n / total[k]);
        t.diagnostic(
          shape +
            " " +
            samples +
            " source sample(s): lunar silhouette IoU " +
            (overlap / union).toFixed(5) +
            "; illuminated disk fractions " +
            fractions.map((f) => f.toFixed(3)).join(", "),
        );
        assert.ok(
          overlap / union >= 0.95,
          "whole wall must reproduce the analytic lunar atlas",
        );
        assert.equal(open[0], 0, "new moon must remain dark");
        for (let k = 0; k < 8; k++) {
          const lunarFraction = (1 - centers[k].cos) / 2;
          assert.ok(
            Math.abs(fractions[k] - lunarFraction) < 0.035,
            "incorrect illuminated fraction for phase " + k,
          );
        }
        assert.ok(
          right[2] > 9 * left[2] && left[6] > 9 * right[6],
          "waxing and waning halves face opposite directions",
        );
        assert.ok(open[1] > 0 && open[7] > 0, "both crescents transmit");
      }
    },
  );
}
