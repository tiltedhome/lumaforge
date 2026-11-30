import test from "node:test";
import assert from "node:assert/strict";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { createPattern } from "../src/patterns.js";
import { renderProjection } from "../src/optics.js";

// Select only edges shared by the outer cylindrical skin and the bore of the
// test aperture. Central post, rear deck and cover have no vertices here.
// Perspective preserves lines, so each straight 3D edge projects to a segment.
function diskProfile(housing, sourceZ, radius, cx, cy, disk) {
  const { positions: p, indices: f } = housing,
    edges = [];
  for (let k = 0; k < f.length; k += 3) {
    const face = [3 * f[k], 3 * f[k + 1], 3 * f[k + 2]];
    const outer = face.filter(
      (i) => Math.abs(Math.hypot(p[i], p[i + 1]) - radius) < 1e-4,
    );
    if (
      outer.length !== 2 ||
      face.some((i) => p[i + 2] <= 0 || p[i + 2] >= sourceZ - 1e-4)
    )
      continue;
    const projected = outer.map((i) => {
      const m = sourceZ / (sourceZ - p[i + 2]);
      return [m * p[i], m * p[i + 1]];
    });
    if (projected.every(([x, y]) => Math.hypot(x - cx, y - cy) < disk + 5))
      edges.push(projected);
  }
  let length = 0,
    error2 = 0;
  for (const [[ax, ay], [bx, by]] of edges) {
    const len = Math.hypot(ax - bx, ay - by);
    if (len < 1e-7) continue;
    for (let i = 0; i < 8; i++) {
      const t = (i + 0.5) / 8;
      const err =
        Math.hypot(ax + t * (bx - ax) - cx, ay + t * (by - ay) - cy) - disk;
      error2 += (len / 8) * err * err;
    }
    length += len;
  }
  assert.ok(
    length > 2 * Math.PI * disk * 0.8 && length < 2 * Math.PI * disk * 1.25,
    "measured edge set must contain a complete aperture contour",
  );
  return { edges: edges.length, rms: Math.sqrt(error2 / length), length };
}

test("refined physical throat fits a circular wall cut more closely than standard meshing", (t) => {
  const cx = 101,
    cy = 7,
    disk = 19.7,
    dims = geometryDimensions({});
  const make = (apertureDetail) =>
    buildGeometry(
      { apertureDetail, edgeRelief: false },
      (x, y) => Math.hypot(x - cx, y - cy) < disk,
    );
  const coarse = diskProfile(
    make("standard").housing,
    dims.emitterZ,
    dims.radius,
    cx,
    cy,
    disk,
  );
  const fine = diskProfile(
    make("refined").housing,
    dims.emitterZ,
    dims.radius,
    cx,
    cy,
    disk,
  );
  t.diagnostic(
    "Projected canonical throat contour: " +
      JSON.stringify({ standard: coarse, refined: fine }),
  );
  assert.ok(fine.edges > coarse.edges);
  assert.ok(fine.rms < coarse.rms * 0.85);
});

function idealFlower(wallRadius) {
  const centers = [];
  for (let row = -4; row <= 4; row++)
    for (let col = -4; col <= 4; col++) {
      const x = (col + (Math.abs(row) % 2) / 2) * 0.32;
      const y = (row * 0.32 * Math.sqrt(3)) / 2;
      if (Math.hypot(x, y) < 0.85)
        centers.push([wallRadius * x, wallRadius * y]);
    }
  const r = 0.32 * wallRadius,
    halfWidth = 0.026 * wallRadius;
  return (x, y) =>
    centers.some(
      ([cx, cy]) => Math.abs(Math.hypot(x - cx, y - cy) - r) <= halfWidth,
    );
}

test("flower geometry and finite-source quadrature yield distinct errors against independent circles", (t) => {
  // Same field extent, resolution and solid in every pass, to isolate emitter
  // sampling error from mesh changes, texture filtering and screen resolution.
  const dims = geometryDimensions({}),
    field = createPattern("flower"),
    ideal = idealFlower(dims.wallRadius);
  const project = { apertureDetail: "standard", edgeRelief: false };
  const model = buildGeometry(project, (x, y) =>
    field(x / dims.wallRadius, y / dims.wallRadius),
  );
  const resolution = 288,
    extent = dims.wallRadius * 1.16;
  const [point, fast, fine, reference] = [1, 4, 16, 64].map((samples) =>
    renderProjection(model, { samples, emitterSize: 1.6, resolution, extent }),
  );
  let count = 0,
    edgeCount = 0,
    fastError = 0,
    fineError = 0,
    overlap = 0,
    union = 0;
  for (let i = 0; i < point.visibility.length; i++) {
    const x = extent * ((2 * ((i % resolution) + 0.5)) / resolution - 1);
    const y =
      extent * (1 - (2 * (Math.floor(i / resolution) + 0.5)) / resolution);
    const r = Math.hypot(x, y);
    if (r < dims.innerWallRadius || r > dims.wallRadius) continue;
    count++;
    const desired = ideal(x, y),
      actual = point.visibility[i] > 0;
    if (desired || actual) union++;
    if (desired && actual) overlap++;
    const v = reference.visibility[i];
    if (v <= 0 || v >= 1) continue;
    edgeCount++;
    fastError += Math.abs(fast.visibility[i] - v);
    fineError += Math.abs(fine.visibility[i] - v);
  }
  const fourMAE = fastError / edgeCount,
    sixteenMAE = fineError / edgeCount;
  t.diagnostic(
    "Reachable-band Flower point IoU " +
      (overlap / union).toFixed(5) +
      "; partial-edge MAE against 8x8 source: 2x2 = " +
      fourMAE.toFixed(5) +
      ", 4x4 = " +
      sixteenMAE.toFixed(5),
  );
  assert.ok(
    overlap / union > 0.7,
    "canonical point-source silhouette lost expected circles",
  );
  assert.ok(
    edgeCount / count > 0.15,
    "finite die should cause substantial partial visibility along these arcs",
  );
  assert.ok(
    sixteenMAE < 0.045 && sixteenMAE < fourMAE * 0.65,
    "more die samples should resolve the same physical penumbra better",
  );
});

test("Flower edge relief preserves the point-source throat and recovers finite-source transmission", (t) => {
  const dims = geometryDimensions({}),
    field = createPattern("flower");
  const target = (x, y) => field(x / dims.wallRadius, y / dims.wallRadius);
  const models = [false, true].map((edgeRelief) =>
    buildGeometry(
      { apertureDetail: "refined", edgeRelief, nozzle: 0.4 },
      target,
    ),
  );
  assert.ok(
    models[1].mask.relievedEdges > 0,
    "at least one interior aperture mouth must be widened",
  );
  assert.equal(models[1].mask.edgeLipMm, 0.8);
  for (const samples of [1, 16]) {
    const images = models.map((m) =>
      renderProjection(m, {
        extent: 160,
        resolution: 288,
        samples,
        emitterSize: 1.6,
      }),
    );
    let flux0 = 0,
      flux1 = 0,
      partial = 0,
      changed = 0;
    for (let i = 0; i < images[0].data.length; i++) {
      const base = images[0].visibility[i],
        relieved = images[1].visibility[i];
      flux0 += images[0].data[i];
      flux1 += images[1].data[i];
      if (base !== relieved) changed++;
      if (relieved > 0 && relieved < 1) partial++;
    }
    t.diagnostic(
      samples +
        " source samples: " +
        changed +
        " changed wall pixels, flux gain " +
        (100 * (flux1 / flux0 - 1)).toFixed(4) +
        "%, " +
        partial +
        " partial-transmission pixels",
    );
    if (samples === 1) {
      // The exterior silhouette is cut on exactly the same rays.
      assert.equal(changed, 0);
    } else {
      assert.ok(
        flux1 > flux0 * 1.0001,
        "wider channel mouths must pass some previously vignetted light",
      );
      assert.ok(
        partial > 1000,
        "emitter extent must still produce a penumbra after relief",
      );
    }
  }
});

test("taller Flower example preserves more of the reachable analytic circles than the stock housing", (t) => {
  for (const shape of ["round", "square"]) {
    const standard = {
      shape,
      depth: 44,
      emitterZ: 32,
      apertureDetail: "standard",
      edgeRelief: false,
    };
    const example = {
      shape,
      depth: 52,
      emitterZ: 40,
      apertureDetail: "refined",
      edgeRelief: true,
    };
    const dims = geometryDimensions(example),
      pattern = createPattern("flower"),
      ideal = idealFlower(dims.wallRadius);
    const inside = (x, y, r) => {
      if (shape === "round") return Math.hypot(x, y) <= r;
      const c = (r * dims.cornerRadius) / dims.radius;
      return (
        Math.hypot(
          Math.max(0, Math.abs(x) - r + c),
          Math.max(0, Math.abs(y) - r + c),
        ) <= c
      );
    };
    const scores = [];
    for (const p of [standard, example]) {
      const model = buildGeometry(p, (x, y) =>
        pattern(x / dims.wallRadius, y / dims.wallRadius),
      );
      assert.ok(
        model.mask.minimumSampledWeb >= dims.minFeature,
        "requested web width",
      );
      const size = 288,
        extent = dims.wallRadius * (shape === "square" ? 1.48 : 1.16);
      const wall = renderProjection(model, {
        emitterSize: 1.6,
        samples: 16,
        resolution: size,
        extent,
      });
      let same = 0,
        union = 0;
      for (let i = 0; i < wall.visibility.length; i++) {
        const x = extent * ((2 * ((i % size) + 0.5)) / size - 1),
          y = extent * (1 - (2 * (Math.floor(i / size) + 0.5)) / size);
        if (
          inside(x, y, dims.innerWallRadius) ||
          !inside(x, y, dims.wallRadius)
        )
          continue;
        const want = ideal(x, y),
          see = wall.visibility[i] >= 0.5;
        if (want && see) same++;
        if (want || see) union++;
      }
      scores.push(same / union);
    }
    t.diagnostic(
      shape +
        " reachable-band finite IoU: stock " +
        scores[0].toFixed(5) +
        ", taller shared example " +
        scores[1].toFixed(5),
    );
    assert.ok(scores[1] > scores[0] + 0.008);
  }
});
