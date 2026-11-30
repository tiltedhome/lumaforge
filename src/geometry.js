// Right-handed millimetres. The wall is z=0 and the emitter faces -z.
export function rayAtPlane(source, target, planeZ) {
  const t = (planeZ - source[2]) / (target[2] - source[2]);
  if (!Number.isFinite(t) || t < 0 || t > 1) return null;
  return [
    source[0] + t * (target[0] - source[0]),
    source[1] + t * (target[1] - source[1]),
    planeZ,
  ];
}

export const GEOMETRY_DEFAULTS = Object.freeze({
  shape: /** @type {'round' | 'square'} */ ("round"),
  lightExit: /** @type {"side" | "rear"} */ ("side"),
  diameter: 96,
  width: 96,
  cornerRadius: 11,
  depth: 44,
  throwRatio: 3,
  thickness: 2,
  emitterZ: 32,
  buttonDiameter: 14,
  clearance: 0.3,
  ledWidth: 3.5,
  ledHeight: 0.7,
  substrateDiameter: 16,
  substrateThickness: 1.6,
  heatsinkDiameter: 23,
  heatsinkHeight: 5,
  pcbWidth: 10,
  pcbLength: 15,
  pcbThickness: 1.6,
  mountDiameter: 28,
  screwDiameter: 3.4,
  cableWidth: 5,
  cableAngle: 270,
  minFeature: 0.9,
  bridgeWidth: 1.2,
  apertureDetail: "standard",
  edgeRelief: false,
});

const tau = Math.PI * 2;
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

export function geometryDimensions(project = {}) {
  const p = { ...GEOMETRY_DEFAULTS, ...project };
  for (const key of Object.keys(GEOMETRY_DEFAULTS)) {
    if (typeof GEOMETRY_DEFAULTS[key] === "number" && !Number.isFinite(p[key]))
      throw new Error("Invalid dimension: " + key);
  }
  if (!["standard", "refined"].includes(p.apertureDetail))
    throw new Error("Invalid aperture detail.");
  const radius = (p.shape === "square" ? p.width : p.diameter) / 2;
  const inner = p.mountDiameter / 2;
  const thickness = p.thickness;
  if (
    p.throwRatio < 2 ||
    p.throwRatio > 6 ||
    radius < 16 ||
    radius > 180 ||
    thickness < 0.6 ||
    thickness > 8 ||
    p.emitterZ < 12 ||
    p.emitterZ >= p.depth - thickness ||
    inner < 6 ||
    inner > radius * 0.5 ||
    p.clearance < 0 ||
    p.clearance > 2 ||
    p.buttonDiameter <= 2 ||
    p.buttonDiameter >= radius ||
    p.minFeature <= 0 ||
    p.bridgeWidth <= 0
  ) {
    throw new Error(
      "Housing, emitter or mounting dimensions leave insufficient space.",
    );
  }
  for (const key of [
    "ledWidth",
    "ledHeight",
    "heatsinkHeight",
    "heatsinkDiameter",
    "pcbLength",
    "pcbWidth",
    "pcbThickness",
    "substrateDiameter",
    "substrateThickness",
    "screwDiameter",
    "cableWidth",
  ]) {
    if (p[key] <= 0 || p[key] >= radius * 2)
      throw new Error("Hardware dimension out of range: " + key);
  }
  const zNear = p.emitterZ * 0.75;
  const zFar = zNear - thickness;
  const flare = (p.emitterZ - zFar) / (p.emitterZ - zNear);
  const apertureRadius = (radius - 2 * thickness) / flare;
  if (
    (p.lightExit === "rear" && apertureRadius <= inner + 3 * thickness) ||
    zFar <= 3 * thickness ||
    inner <= 2 * thickness + p.clearance ||
    p.screwDiameter + thickness >= inner ||
    p.cableWidth >= inner ||
    p.heatsinkDiameter / 2 + p.clearance + thickness >= radius - 2 * thickness
  )
    throw new Error(
      "Mask or mount has insufficient radial or axial clearance.",
    );
  const sidewall = p.lightExit !== "rear";
  // Mount shoulder, opaque rear floor, and lower/upper cut heights at the outer sleeve.
  const rear = Math.max(5, 1 + 1.5 * thickness),
    rearTop = rear + thickness;
  const zOuterMin = Math.max(
    0.25 * p.emitterZ,
    rearTop + Math.max(1, thickness / 2),
  );
  const zOuterMax = (p.emitterZ * (p.throwRatio - 1)) / p.throwRatio;
  const zStop = Math.max(
    rearTop + p.clearance + 3,
    8 + 2 * p.pcbThickness + p.clearance + 1,
  );
  if (
    sidewall &&
    (zOuterMax - zOuterMin < Math.max(3, thickness) ||
      zStop + thickness >= p.emitterZ - 1 ||
      zOuterMax + thickness >= p.depth - thickness - 4.3 ||
      inner + 2 * thickness + 1 >= radius - thickness)
  )
    throw new Error(
      "Sidewall, rear baffle and mount need greater depth or a smaller electronics stack.",
    );
  return {
    ...p,
    radius,
    inner,
    zNear: sidewall ? rearTop : zNear,
    zFar: sidewall ? rear : zFar,
    sidewall,
    zOuterMin,
    zOuterMax,
    zStop,
    innerWallRadius: sidewall
      ? (radius * p.emitterZ) / (p.emitterZ - zOuterMin)
      : 4 * (inner + thickness),
    flare,
    apertureRadius,
    wallRadius: sidewall ? p.throwRatio * radius : 4 * apertureRadius,
    nozzle: clamp(Number(project.nozzle) || 0.4, 0.1, 2),
  };
}

// Distance from origin to a rounded square boundary along a given angle.
export function squareScale(cos, sin, half, corner) {
  const a = Math.max(Math.abs(cos), Math.abs(sin));
  const b = Math.min(Math.abs(cos), Math.abs(sin));
  const k = half - clamp(corner, 0, half);
  if ((half * b) / a <= k) return 1 / a;
  const along = k * (a + b);
  return (
    (along +
      Math.sqrt(Math.max(0, along * along - 2 * k * k + (half - k) ** 2))) /
    half
  );
}

class MeshBuilder {
  constructor(name) {
    this.name = name;
    this.positions = [];
    this.indices = [];
    this.vertices = new Map();
    this.pointIds = new WeakMap();
  }
  vertex(p) {
    const prior = this.pointIds.get(p);
    if (prior !== undefined) return prior;
    const key = p.map((x) => Math.round(x * 1e6)).join(",");
    if (!this.vertices.has(key)) {
      this.vertices.set(key, this.positions.length / 3);
      this.positions.push(...p);
    }
    const id = this.vertices.get(key);
    this.pointIds.set(p, id);
    return id;
  }
  face(...points) {
    const ids = points.map((p) => this.vertex(p));
    for (let i = 1; i < ids.length - 1; i++) {
      if (new Set([ids[0], ids[i], ids[i + 1]]).size === 3)
        this.indices.push(ids[0], ids[i], ids[i + 1]);
    }
  }
  finish() {
    return {
      name: this.name,
      positions: Float32Array.from(this.positions),
      indices: Uint32Array.from(this.indices),
    };
  }
}

function makeRing(d, n) {
  const directions = Array.from({ length: n }, (_, i) => {
    const x = Math.cos((tau * i) / n),
      y = Math.sin((tau * i) / n);
    return [
      x,
      y,
      d.shape === "square" ? squareScale(x, y, d.radius, d.cornerRadius) : 1,
    ];
  });
  return (i, r, z, weight = 1) => {
    const [x, y, k] = directions[(i + n) % n];
    const s = r * (1 + (k - 1) * weight);
    return [s * x, s * y, z];
  };
}

function loft(builder, ring, n, profile, closed = true) {
  const end = closed ? profile.length : profile.length - 1;
  for (let j = 0; j < end; j++) {
    const a = profile[j],
      b = profile[(j + 1) % profile.length];
    for (let i = 0; i < n; i++)
      builder.face(
        ring(i, ...a),
        ring(i + 1, ...a),
        ring(i + 1, ...b),
        ring(i, ...b),
      );
  }
}

// Ensure one attached stencil and exclude point-only diagonal cell contacts.
function repairMask(cells, n, rows, bridgeCells) {
  const at = (j, i) => j * n + ((i + n) % n);
  const seen = new Uint8Array(cells.length),
    stack = [];
  function visit(index) {
    if (!seen[index] && cells[index]) {
      seen[index] = 1;
      stack.push(index);
    }
  }
  function flood() {
    while (stack.length) {
      const index = stack.pop(),
        j = Math.floor(index / n),
        i = index % n;
      visit(at(j, i + 1));
      visit(at(j, i - 1));
      if (j > 0) visit(index - n);
      if (j < rows - 1) visit(index + n);
    }
  }
  visit(0);
  flood();
  // Start each island at its inward-most cell, then extend a printable radial bridge.
  for (let j = 1; j < rows; j++)
    for (let i = 0; i < n; i++)
      if (cells[at(j, i)] && !seen[at(j, i)]) {
        for (let k = j; k >= 0 && !seen[at(k, i)]; k--) {
          for (let w = 0; w < bridgeCells; w++) cells[at(k, i + w)] = 1;
          visit(at(k, i));
        }
        flood();
      }
  let changed;
  do {
    changed = false;
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < n; i++) {
        const a = at(j, i),
          b = at(j, i + 1),
          c = a + n,
          d = b + n;
        if (
          cells[a] === cells[d] &&
          cells[b] === cells[c] &&
          cells[a] !== cells[b]
        ) {
          cells[cells[a] ? b : a] = 1;
          changed = true;
        }
      }
  } while (changed);
}

// Fit a dual contour to transitions between neighboring mask samples. Each vertex
// is shared by all adjacent faces, and the far-plane vertex uses the same ray.
function fitContour(
  cells,
  original,
  n,
  layers,
  center,
  target,
  crossings,
  refined,
) {
  const offsets = new Map();
  const at = (j, i) => j * n + ((i + n) % n);
  function edgeCross(a, b) {
    const ai = at(...a),
      bi = at(...b),
      key = Math.min(ai, bi) * cells.length + Math.max(ai, bi);
    if (original[ai] !== cells[ai] || original[bi] !== cells[bi]) return 0.5;
    if (crossings.has(key)) {
      const saved = crossings.get(key);
      return ai < bi ? saved : 1 - saved;
    }
    const p = center[ai],
      q = center[bi],
      open = original[ai] === 0;
    let low = 0,
      high = 1;
    for (let k = 0; k < 5; k++) {
      const t = (low + high) / 2;
      if (!!target(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) === open)
        low = t;
      else high = t;
    }
    const t = (low + high) / 2;
    crossings.set(key, ai < bi ? t : 1 - t);
    return t;
  }
  for (let j = 2; j <= layers; j++)
    for (let i = 0; i < n; i++) {
      const corners = [
        [j - 1, i - 1],
        [j, i - 1],
        [j, i],
        [j - 1, i],
      ];
      // Synthetic bridge positions remain fixed.
      if (
        !refined &&
        corners.some((c) => original[at(...c)] !== cells[at(...c)])
      )
        continue;
      let row = 0,
        col = 0,
        hits = 0;
      for (let k = 0; k < 4; k++) {
        const a = corners[k],
          b = corners[(k + 1) % 4];
        if (cells[at(...a)] === cells[at(...b)]) continue;
        const t = edgeCross(a, b);
        row += a[0] + 0.5 + t * (b[0] - a[0]) - j;
        col += a[1] + 0.5 + t * (b[1] - a[1]) - i;
        hits++;
      }
      if (hits === 2)
        offsets.set(at(j, i), [
          clamp(row / 2, -0.43, 0.43),
          clamp(col / 2, -0.43, 0.43),
        ]);
    }
  return offsets;
}

function rearBaffle(builder, ring, n, d, bore) {
  // Block direct sight through the mounting bore. Four struts carry the blind
  // hood, leaving wiring access and space for releasing the post fingers.
  const ri = d.inner + d.clearance + 0.6,
    ro = ri + d.thickness,
    floor = d.zNear,
    low = d.zStop,
    high = low + d.thickness;
  loft(
    builder,
    ring,
    n,
    [
      [d.radius - d.thickness, floor],
      [ro, floor, 0],
    ],
    false,
  );
  loft(
    builder,
    ring,
    n,
    [
      [ri, floor, 0],
      [bore, floor, 0],
      [bore, d.zFar, 0],
      [d.radius, d.zFar],
      [d.radius, floor],
    ],
    false,
  );
  loft(
    builder,
    ring,
    n,
    [
      [0, low, 0],
      [ri, low, 0],
    ],
    false,
  );
  loft(
    builder,
    ring,
    n,
    [
      [ro, low, 0],
      [ro, high, 0],
      [0, high, 0],
    ],
    false,
  );
  const support = (i) =>
    ((i + n) % n) % (n / 4) < Math.max(2, Math.round(n / 36));
  for (let i = 0; i < n; i++) {
    const plane = (z) => [
      ring(i, ri, z, 0),
      ring(i, ro, z, 0),
      ring(i + 1, ro, z, 0),
      ring(i + 1, ri, z, 0),
    ];
    const a = plane(floor),
      b = plane(low);
    if (!support(i)) {
      builder.face(...a);
      builder.face(...b.reverse());
      continue;
    }
    for (let k = 0; k < 4; k++) {
      if ((k === 0 && support(i - 1)) || (k === 2 && support(i + 1))) continue;
      const j = (k + 1) % 4;
      builder.face(a[k], a[j], b[j], b[k]);
    }
  }
}

// Minimum distance between closed, finite line segments in 3D. The closest
// pair is either on the interior stationary point, or on a segment endpoint.
function edgeSeparation(p, q, r, s) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const u = sub(q, p),
    v = sub(s, r),
    w = sub(p, r);
  const a = dot(u, u),
    b = dot(u, v),
    c = dot(v, v),
    d = dot(u, w),
    e = dot(v, w);
  const dist = (t, h) =>
    Math.hypot(
      w[0] + t * u[0] - h * v[0],
      w[1] + t * u[1] - h * v[1],
      w[2] + t * u[2] - h * v[2],
    );
  let best = Math.min(
    dist(0, clamp(e / c, 0, 1)),
    dist(1, clamp((e + b) / c, 0, 1)),
    dist(clamp(-d / a, 0, 1), 0),
    dist(clamp((b - d) / a, 0, 1), 1),
  );
  const denom = a * c - b * b;
  if (denom > 1e-12 * a * c) {
    const t = (b * e - c * d) / denom,
      h = (a * e - b * d) / denom;
    if (t >= 0 && t <= 1 && h >= 0 && h <= 1) best = Math.min(best, dist(t, h));
  }
  return best;
}

// Inspect whole runs between opposing material boundaries. Testing both sleeve
// skins captures the smaller actual width after radial taper and contour fitting.
function sleeveWidths(cells, n, layers, index, point, minimum, protect = null) {
  const stripMin = [Infinity, Infinity],
    grow = new Set();
  function inspect(value, ids, left, right) {
    let width = Infinity;
    for (const inner of [false, true]) {
      const vertices = ids.map(([j, i]) => point(j, i, inner));
      width = Math.min(
        width,
        edgeSeparation(vertices[0], vertices[1], vertices[2], vertices[3]),
      );
    }
    stripMin[value] = Math.min(stripMin[value], width);
    if (value && width < minimum + 0.001) {
      if (protect) for (const [j, i] of ids) protect.add(index(j, i));
      // Grow into both adjoining open cells on very narrow ligaments. Otherwise
      // grow toward the preceding side only, bounding projected area loss.
      grow.add(left);
      if (width < minimum * 0.55) grow.add(right);
    }
  }
  for (let j = 1; j <= layers; j++)
    for (let i = 0; i < n; i++) {
      const value = cells[index(j, i)];
      if (value !== cells[index(j, i - 1)]) {
        let end = i + 1;
        while (end < i + n && cells[index(j, end)] === value) end++;
        if (end - i <= n / 4)
          inspect(
            value,
            [
              [j, i],
              [j + 1, i],
              [j, end],
              [j + 1, end],
            ],
            index(j, i - 1),
            index(j, end),
          );
      }
      if (value !== cells[index(j - 1, i)]) {
        let end = j + 1;
        while (end <= layers && cells[index(end, i)] === value) end++;
        if (end <= layers || value !== cells[index(end, i)])
          inspect(
            value,
            [
              [j, i],
              [j, i + 1],
              [end, i],
              [end, i + 1],
            ],
            index(j - 1, i),
            index(end, i),
          );
      }
    }
  return { stripMin, grow };
}

function makeHousing(d, target) {
  const feature = Math.max(d.sidewall ? 0.4 : 0.5, d.minFeature);
  const standardSectors = d.sidewall
    ? 8 *
      clamp(
        Math.ceil((tau * d.radius) / feature / 8),
        12,
        feature < 0.5 ? 96 : 48,
      )
    : 8 *
      clamp(
        Math.round((tau * (d.inner + d.apertureRadius)) / 2 / feature / 8),
        8,
        32,
      );
  const standardLayers = d.sidewall
    ? clamp(Math.ceil((d.zOuterMax - d.zOuterMin) / (0.58 * feature)), 8, 72)
    : clamp(
        Math.floor((d.apertureRadius - d.inner - d.thickness) / feature),
        5,
        72,
      );
  const refined = d.sidewall && d.apertureDetail === "refined";
  const n = refined ? Math.min(1024, 2 * standardSectors) : standardSectors;
  const layers = refined ? Math.min(128, 2 * standardLayers) : standardLayers;
  const ring = makeRing(d, n),
    builder = new MeshBuilder("Housing");
  const bore = d.inner - d.thickness + d.clearance;
  const start = d.sidewall ? d.innerWallRadius / 4 : d.inner + d.thickness;
  const end = d.sidewall ? d.wallRadius / 4 : d.apertureRadius;
  const profile = [d.sidewall ? [start - 1, 1] : [bore, 0], [start, 1]];
  for (let j = 1; j <= layers; j++)
    profile.push([start + ((end - start) * j) / layers, 1]);
  if (d.sidewall) profile.push([end + 1, 1]);
  else profile.push([d.radius - d.thickness, 1], [d.radius, 1]);
  const rows = profile.length - 1,
    cells = new Uint8Array(rows * n);
  function gridPoint(j, i, top) {
    const [r, w] = profile[j];
    let low = r;
    if (j > 0 && j <= layers + 1) low *= d.flare;
    return ring(i, top ? r : low, top ? d.zNear : d.zFar, w);
  }
  const centers = Array(cells.length);
  let desired = 0;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < n; i++) {
      let open = false;
      if (j >= 1 && j <= layers) {
        const a = gridPoint(j, i, true),
          b = gridPoint(j + 1, i + 1, true);
        centers[j * n + i] = [2 * (a[0] + b[0]), 2 * (a[1] + b[1])];
        open = !!target(...centers[j * n + i]);
      }
      cells[j * n + i] = open ? 0 : 1;
      if (open) desired++;
    }
  const original = cells.slice();
  repairMask(
    cells,
    n,
    rows,
    clamp(
      Math.ceil(
        d.bridgeWidth /
          ((tau * (d.sidewall ? d.radius - d.thickness : start)) / n),
      ),
      1,
      refined ? 16 : 8,
    ),
  );
  const index = (j, i) => j * n + ((i + n) % n);
  const upperBand = d.depth - d.thickness - 4;
  const near = Array.from({ length: profile.length * n }, (_, k) =>
    gridPoint(Math.floor(k / n), k % n, true),
  );
  // Boundary roots depend only on the original target, so reuse them across repairs.
  const crossings = new Map();
  function fitAndMeasure() {
    const offsets = fitContour(
      cells,
      original,
      n,
      layers,
      centers,
      target,
      crossings,
      refined,
    );
    const fitted = near.slice();
    for (const [k, [dy, dx]] of offsets) {
      const j = Math.floor(k / n),
        i = k % n,
        p = near[k];
      const r = near[index(j + Math.sign(dy), i)],
        a = near[index(j, i + Math.sign(dx))];
      fitted[k] = [
        p[0] + Math.abs(dx) * (a[0] - p[0]) + Math.abs(dy) * (r[0] - p[0]),
        p[1] + Math.abs(dx) * (a[1] - p[1]) + Math.abs(dy) * (r[1] - p[1]),
        p[2],
      ];
    }
    // A nearly diagonal contour can fold a quad. Find a positive orientation for
    // a shared top and bottom tessellation before lifting to the far plane.
    const cross = (a, b, c) =>
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (let pass = 0; pass < 8; pass++) {
      const shrink = new Set();
      for (let j = 1; j <= layers; j++)
        for (let i = 0; i < n; i++) {
          const corners = [
            index(j, i),
            index(j + 1, i),
            index(j + 1, i + 1),
            index(j, i + 1),
          ];
          const ok = corners.map((a, k) => {
            const b = corners[(k + 1) % 4],
              c = corners[(k + 2) % 4];
            return (
              cross(fitted[a], fitted[b], fitted[c]) >
              0.05 * cross(near[a], near[b], near[c])
            );
          });
          if (!((ok[0] && ok[2]) || (ok[1] && ok[3])))
            corners.forEach((x) => shrink.add(x));
        }
      if (!shrink.size) break;
      for (const k of shrink)
        fitted[k] = [
          (near[k][0] + fitted[k][0]) / 2,
          (near[k][1] + fitted[k][1]) / 2,
          d.zNear,
        ];
      if (pass === 7) for (const k of offsets.keys()) fitted[k] = near[k];
    }
    const far = d.sidewall
      ? []
      : fitted.map((q, k) => {
          const j = Math.floor(k / n);
          return j > 0 && j <= layers + 1
            ? [q[0] * d.flare, q[1] * d.flare, d.zFar]
            : gridPoint(j, k % n, false);
        });
    // In side-exit designs the chart is a scaled wall plane. Intersect each
    // fitted wall ray with the two homothetic sleeve profiles. All vertices on
    // corresponding faces scale about S, so their complete triangular surfaces
    // transmit the same point-source pencil, including rays along either edge.
    function sideVertex(p, k, depth) {
      const j = Math.floor(k / n),
        i = k % n,
        rad = d.radius - depth;
      if (j === 0 || j === rows)
        return ring(i, rad, j === 0 ? d.zNear : upperBand);
      const wallR = 4 * Math.hypot(p[0], p[1]),
        ux = (4 * p[0]) / wallR,
        uy = (4 * p[1]) / wallR;
      const scale =
        d.shape === "square"
          ? squareScale(ux, uy, d.radius, d.cornerRadius)
          : 1;
      const r = rad * scale;
      return [r * ux, r * uy, d.emitterZ * (1 - r / wallR)];
    }
    const facing = d.sidewall
      ? fitted.map((q, k) => sideVertex(q, k, d.thickness))
      : fitted;
    const away = d.sidewall ? fitted.map((q, k) => sideVertex(q, k, 0)) : far;
    function point(j, i, top) {
      return (top ? facing : away)[index(j, i)];
    }
    if (d.sidewall)
      return {
        point,
        cross,
        fitted,
        sideVertex,
        facing,
        ...sleeveWidths(cells, n, layers, index, point, d.minFeature),
      };
    // For one-cell strips, measure the closest distance between opposite side
    // segments on the near face, where the tapered aperture is narrowest.
    const stripMin = [Infinity, Infinity];
    function segmentDistance(p, a, b) {
      const u = b[0] - a[0],
        v = b[1] - a[1],
        dx = p[0] - a[0],
        dy = p[1] - a[1];
      const w = d.sidewall ? b[2] - a[2] : 0,
        dz = d.sidewall ? p[2] - a[2] : 0;
      const t = clamp(
        (dx * u + dy * v + dz * w) / (u * u + v * v + w * w),
        0,
        1,
      );
      return Math.hypot(dx - t * u, dy - t * v, dz - t * w);
    }
    for (let j = 1; j <= layers; j++)
      for (let i = 0; i < n; i++) {
        const material = cells[index(j, i)];
        const face = [
          point(j, i, true),
          point(j + 1, i, true),
          point(j + 1, i + 1, true),
          point(j, i + 1, true),
        ];
        const neighbors = [
          cells[index(j, i - 1)],
          cells[index(j + 1, i)],
          cells[index(j, i + 1)],
          cells[index(j - 1, i)],
        ];
        for (let k = 0; k < 2; k++) {
          if (neighbors[k] === material || neighbors[k + 2] === material)
            continue;
          const a = face[k],
            b = face[(k + 1) % 4],
            c = face[k + 2],
            e = face[(k + 3) % 4];
          stripMin[material] = Math.min(
            stripMin[material],
            segmentDistance(a, c, e),
            segmentDistance(b, c, e),
            segmentDistance(c, a, b),
            segmentDistance(e, a, b),
          );
        }
      }
    return {
      point,
      cross,
      fitted,
      sideVertex,
      facing,
      stripMin,
      grow: new Set(),
    };
  }
  let surface = fitAndMeasure(),
    repairPasses = 0;
  while (repairPasses < (refined ? 24 : 8) && surface.grow.size) {
    for (const cell of surface.grow) cells[cell] = 1;
    repairMask(cells, n, rows, 1);
    surface = fitAndMeasure();
    repairPasses++;
  }
  const { point, cross, fitted } = surface;
  let { stripMin } = surface;
  const lip = Math.max(2 * d.nozzle, 0.6, 0.4 * d.thickness);
  const edgeOffsets = new Map();
  function cellCorners(j, i) {
    return [index(j, i), index(j + 1, i), index(j + 1, i + 1), index(j, i + 1)];
  }
  function materialNeighbors(j, i) {
    return [
      cells[index(j, i - 1)],
      j < rows - 1 && cells[index(j + 1, i)],
      cells[index(j, i + 1)],
      j > 0 && cells[index(j - 1, i)],
    ];
  }
  function alternate(chart) {
    return (
      cross(chart[0], chart[1], chart[2]) <= 0 ||
      cross(chart[2], chart[3], chart[0]) <= 0
    );
  }
  if (d.sidewall && d.edgeRelief && d.thickness - lip >= 0.2) {
    // Expand the interior mouth of each cut. The outside lip stays on the
    // original projection rays, and the cut widens only behind that lip.
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < n; i++) {
        if (!cells[index(j, i)]) continue;
        const corners = cellCorners(j, i);
        const neighbors = materialNeighbors(j, i);
        for (let k = 0; k < 4; k++) {
          const m = (k + 1) % 4;
          if (
            !neighbors[k] &&
            !(k === 1 && j === rows - 1) &&
            !(k === 3 && !j)
          ) {
            for (const [id, opposite] of [
              [corners[k], corners[(k + 3) % 4]],
              [corners[m], corners[(m + 1) % 4]],
            ]) {
              const p = fitted[id],
                q = fitted[opposite];
              const a = surface.facing[id],
                b = surface.facing[opposite];
              const fraction = Math.min(
                0.32,
                0.18 / Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
              );
              const delta = edgeOffsets.get(id) ?? [0, 0];
              delta[0] += fraction * (q[0] - p[0]);
              delta[1] += fraction * (q[1] - p[1]);
              edgeOffsets.set(id, delta);
            }
          }
        }
      }
  }
  let flared = surface.facing;
  if (edgeOffsets.size) {
    // Retire local offsets wherever the original triangulation or the sampled
    // ligaments would be compromised. The unchanged contour is always valid.
    for (let pass = 0; pass < 8 && edgeOffsets.size; pass++) {
      const inset = fitted.slice(),
        inner = surface.facing.slice();
      for (const [id, [dx, dy]] of edgeOffsets) {
        const [x, y, z] = fitted[id];
        inset[id] = [x + dx, y + dy, z];
        inner[id] = surface.sideVertex(inset[id], id, d.thickness);
      }
      const protect = new Set();
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < n; i++) {
          if (!cells[index(j, i)]) continue;
          const ids = cellCorners(j, i);
          if (!ids.some((id) => edgeOffsets.has(id))) continue;
          const chart = ids.map((id) => fitted[id]);
          const q = ids.map((id) => inset[id]);
          const k = alternate(chart) ? 1 : 0;
          const neighbors = materialNeighbors(j, i);
          for (let a = 0; a < 4; a++) {
            if (neighbors[a]) continue;
            const b = (a + 1) % 4;
            // The inner opening must contain the outer lip's projection.
            // Drop miters where the neighboring edges disagree on the direction.
            for (const l of [a, b])
              if (cross(chart[a], chart[b], q[l]) < -1e-10) protect.add(ids[l]);
          }
          for (const l of [k, k + 2]) {
            const a = (l + 1) % 4,
              b = (l + 2) % 4;
            if (
              cross(q[l], q[a], q[b]) <=
              0.2 * cross(chart[l], chart[a], chart[b])
            )
              ids.forEach((id) => protect.add(id));
          }
        }
      const widths = sleeveWidths(
        cells,
        n,
        layers,
        index,
        (j, i, top) => (top ? inner[index(j, i)] : point(j, i, false)),
        d.minFeature,
        protect,
      );
      let removed = false;
      for (const id of protect) if (edgeOffsets.delete(id)) removed = true;
      if (!removed) {
        flared = inner;
        stripMin = widths.stripMin;
        break;
      }
      if (pass === 7) edgeOffsets.clear();
    }
  }
  const bridgeWallQuads = [];
  const open = cells.reduce((a, v) => a + (1 - v), 0);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < n; i++) {
      if (!cells[j * n + i]) continue;
      const ids = cellCorners(j, i);
      const p = ids.map((id) => point(Math.floor(id / n), id % n, false));
      const q = ids.map((id) => flared[id]);
      const chart = d.sidewall ? ids.map((id) => fitted[id]) : q;
      if (original[j * n + i] === 0)
        bridgeWallQuads.push(chart.flatMap((v) => [4 * v[0], 4 * v[1]]));
      const alt = alternate(chart);
      if (alt) builder.face(p[1], p[0], p[3], p[2]);
      else builder.face(p[0], p[3], p[2], p[1]);
      if (d.sidewall || j < rows - 1) {
        if (alt) builder.face(q[1], q[2], q[3], q[0]);
        else builder.face(...q);
      }
      const blocked = materialNeighbors(j, i);
      for (let k = 0; k < 4; k++)
        if (
          !blocked[k] &&
          !(d.sidewall && ((k === 1 && j === rows - 1) || (k === 3 && j === 0)))
        ) {
          const m = (k + 1) % 4;
          if (edgeOffsets.size) {
            const a = surface.sideVertex(fitted[ids[k]], ids[k], lip);
            const b = surface.sideVertex(fitted[ids[m]], ids[m], lip);
            builder.face(p[k], p[m], b, a);
            builder.face(a, b, q[m], q[k]);
          } else builder.face(p[k], p[m], q[m], q[k]);
        }
    }
  const rim = d.depth - d.thickness;
  if (d.sidewall) rearBaffle(builder, ring, n, d, bore);
  const rimStart = d.sidewall ? upperBand : d.zNear;
  loft(
    builder,
    ring,
    n,
    [
      [d.radius, rimStart],
      [d.radius, rim - 0.45],
      [d.radius - 0.35, rim],
      [d.radius - d.thickness, rim],
      [d.radius - d.thickness, rim - 1.1],
      [d.radius - d.thickness + 0.55, rim - 1.7],
      [d.radius - d.thickness + 0.55, rim - 2.8],
      [d.radius - d.thickness, rim - 3.4],
      [d.radius - d.thickness, rimStart],
    ],
    false,
  );
  return {
    mesh: builder.finish(),
    mask: {
      sidewall: d.sidewall,
      innerWallRadius: d.innerWallRadius,
      zOuterMin: d.zOuterMin,
      zOuterMax: d.zOuterMax,
      zRearTop: d.zNear,
      zRear: d.zFar,
      zNear: d.zNear,
      zFar: d.zFar,
      wallRadius: d.wallRadius,
      repairPasses,
      refined,
      relievedEdges: edgeOffsets.size,
      edgeLipMm: edgeOffsets.size ? lip : null,
      sectors: n,
      rows: layers,
      desired,
      open,
      bridged: desired - open,
      bridgeWallQuads,
      minimumSampledWeb: Number.isFinite(stripMin[1]) ? stripMin[1] : null,
      minimumSampledOpening: Number.isFinite(stripMin[0]) ? stripMin[0] : null,
    },
  };
}

// Four axial screws run through slots in the cap and metal spacers into the sink.
function heatCarrier(d) {
  const hole = d.buttonDiameter / 2 + d.clearance;
  const radius = (hole + d.heatsinkDiameter / 2) / 2;
  const workable =
    radius - hole >= 1.7 && d.heatsinkDiameter / 2 - radius >= 1.7;
  return { radius, workable, hole };
}

function capTabs(mesh, ring, n, d, inner, outer, roof) {
  const heights = [roof - 3.7, roof - 2.25, roof - 1.8, roof];
  const radii = [
    outer,
    outer + d.clearance + 0.28,
    outer + d.clearance + 0.28,
    outer,
  ];
  const has = (i) => ((i + n) % n) % (n / 4) < n / 8;
  const point = (i, level, isOuter) =>
    ring(i, isOuter ? radii[level] : inner, heights[level]);
  for (let i = 0; i < n; i++) {
    if (!has(i)) {
      mesh.face(
        ring(i, inner, roof),
        ring(i + 1, inner, roof),
        ring(i + 1, outer, roof),
        ring(i, outer, roof),
      );
      continue;
    }
    mesh.face(
      point(i, 0, false),
      point(i + 1, 0, false),
      point(i + 1, 0, true),
      point(i, 0, true),
    );
    for (let k = 0; k < heights.length - 1; k++) {
      mesh.face(
        point(i, k, true),
        point(i + 1, k, true),
        point(i + 1, k + 1, true),
        point(i, k + 1, true),
      );
      mesh.face(
        point(i, k, false),
        point(i, k + 1, false),
        point(i + 1, k + 1, false),
        point(i + 1, k, false),
      );
      if (!has(i - 1))
        mesh.face(
          point(i, k, false),
          point(i, k, true),
          point(i, k + 1, true),
          point(i, k + 1, false),
        );
      if (!has(i + 1))
        mesh.face(
          point(i + 1, k, true),
          point(i + 1, k, false),
          point(i + 1, k + 1, false),
          point(i + 1, k + 1, true),
        );
    }
  }
}

function makeCap(d) {
  const n = 128,
    ring = makeRing(d, n),
    shell = new MeshBuilder("Front cap");
  const roof = d.depth - d.thickness,
    lip = d.radius - d.thickness - d.clearance;
  const { hole, radius, workable } = heatCarrier(d);
  const radii = workable
    ? [hole + 0.45, radius - 1.2, radius + 1.2, radius + 2.7]
    : [hole + 0.45, hole + 2.7];
  const join = radii.at(-1);
  if (join >= lip - d.thickness)
    throw new Error("Button or heatsink exceeds the front cap mounting area.");
  function isCut(i, j) {
    const a = (tau * (i + 0.5)) / n;
    return (
      workable &&
      j === 1 &&
      Math.min(Math.abs(Math.sin(a)), Math.abs(Math.cos(a))) <
        1.35 / (radius - 1.2)
    );
  }
  for (let j = 0; j < radii.length - 1; j++)
    for (let i = 0; i < n; i++) {
      if (isCut(i, j)) continue;
      const plane = (z) => [
        ring(i, radii[j], z, 0),
        ring(i, radii[j + 1], z, 0),
        ring(i + 1, radii[j + 1], z, 0),
        ring(i + 1, radii[j], z, 0),
      ];
      const a = plane(roof),
        b = plane(d.depth);
      shell.face(...a.slice().reverse());
      shell.face(...b);
      const cuts = [
        isCut(i - 1, j),
        isCut(i, j + 1),
        isCut(i + 1, j),
        isCut(i, j - 1),
      ];
      for (let k = 0; k < 4; k++)
        if (cuts[k]) {
          const m = (k + 1) % 4;
          shell.face(a[k], a[m], b[m], b[k]);
        }
    }
  loft(
    shell,
    ring,
    n,
    [
      [hole + 0.45, d.depth, 0],
      [hole, d.depth - 0.35, 0],
      [hole, roof, 0],
      [hole + 0.45, roof, 0],
    ],
    false,
  );
  loft(
    shell,
    ring,
    n,
    [
      [join, roof, 0],
      [lip - d.thickness, roof],
    ],
    false,
  );
  capTabs(shell, ring, n, d, lip - d.thickness, lip, roof);
  const bezel = Math.min(2, d.thickness * 0.6);
  const profile = [
    [lip, roof],
    [d.radius - 0.35, roof],
    [d.radius, roof + 0.45],
    [d.radius, d.depth - bezel],
    [d.radius - 0.2, d.depth - bezel * 0.48],
    [d.radius - bezel, d.depth],
  ];
  const outer = d.radius - bezel;
  for (let r = outer - 1.5; r > join + 1; r -= 1.5) {
    const w = clamp((r - join) / (outer - join), 0, 1);
    profile.push(
      [r, d.depth, w],
      [r - 0.16, d.depth - 0.12, w],
      [r - 0.35, d.depth, w],
    );
  }
  profile.push([join, d.depth, 0]);
  loft(shell, ring, n, profile, false);
  return shell.finish();
}

function makeMount(d) {
  const mesh = new MeshBuilder("Wall mount"),
    n = 96,
    ring = makeRing(d, n);
  const r = d.inner,
    t = d.thickness,
    hole = d.screwDiameter;
  const radii = [r - 2 * t, r - t, r, r + t, r + t + hole, r + 2 * t + hole];
  const heights = [
    0,
    t,
    d.sidewall
      ? Math.min(d.zFar - 0.3, Math.max(t + 0.5, d.cableWidth))
      : Math.max(t + 0.5, d.cableWidth),
    d.zFar,
    d.zNear,
    d.zNear + d.clearance + 0.15,
    d.zNear + d.clearance + 0.7,
    d.zNear + d.clearance + 1.8,
  ];
  if (heights[2] >= d.zFar) throw new Error("Cable exit exceeds post height.");
  const rows = radii.length - 1,
    bands = heights.length - 1;
  const cells = new Uint8Array(n * rows * bands);
  const idx = (i, j, k) => (k * rows + j) * n + ((i + n) % n);
  const filled = (i, j, k) =>
    j >= 0 && j < rows && k >= 0 && k < bands && cells[idx(i, j, k)];
  // Four split fingers carry a lead-in bevel and a retaining shoulder above the mask.
  const at = (i, j, k) => {
    const bead =
      j === 1 && k === 6 ? Math.min(t * 0.45, d.clearance + 0.45) : 0;
    return ring(i, radii[j] + bead, heights[k], 0);
  };
  for (let k = 0; k < bands; k++)
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < n; i++) {
        const a = (tau * (i + 0.5)) / n;
        const radial = (radii[j] + radii[j + 1]) / 2;
        const screwCut =
          j === 3 &&
          Math.abs(Math.cos(a - (d.cableAngle * Math.PI) / 180)) * radial <
            hole / 2;
        const cableRay = a - (d.cableAngle * Math.PI) / 180;
        const cableCut =
          k < 2 &&
          Math.cos(cableRay) > 0 &&
          Math.abs(Math.sin(cableRay)) * radial < d.cableWidth / 2;
        const splitFinger = k >= 3 && i % (n / 4) < 2;
        cells[idx(i, j, k)] =
          !screwCut &&
          !cableCut &&
          !splitFinger &&
          (k === 0 || j === 0 || (k < 3 && j === 1))
            ? 1
            : 0;
      }
  for (let k = 0; k < bands; k++)
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < n; i++) {
        if (!filled(i, j, k)) continue;
        const a = [
          at(i, j, k),
          at(i, j + 1, k),
          at(i + 1, j + 1, k),
          at(i + 1, j, k),
        ];
        const b = [
          at(i, j, k + 1),
          at(i, j + 1, k + 1),
          at(i + 1, j + 1, k + 1),
          at(i + 1, j, k + 1),
        ];
        if (!filled(i, j, k - 1)) mesh.face(...a.slice().reverse());
        if (!filled(i, j, k + 1)) mesh.face(...b);
        const neighbors = [
          [i - 1, j],
          [i, j + 1],
          [i + 1, j],
          [i, j - 1],
        ];
        neighbors.forEach(([ii, jj], side) => {
          if (!filled(ii, jj, k)) {
            const m = (side + 1) % 4;
            mesh.face(a[side], a[m], b[m], b[side]);
          }
        });
      }
  return mesh.finish();
}

function cylinder(d, name, r, low, high) {
  const mesh = new MeshBuilder(name),
    ring = makeRing(d, 64);
  loft(
    mesh,
    ring,
    64,
    [
      [0, low, 0],
      [r, low, 0],
      [r, high, 0],
      [0, high, 0],
    ],
    false,
  );
  return mesh.finish();
}

function box(name, w, h, low, high) {
  const mesh = new MeshBuilder(name);
  const plane = (z) => [
    [-w / 2, -h / 2, z],
    [w / 2, -h / 2, z],
    [w / 2, h / 2, z],
    [-w / 2, h / 2, z],
  ];
  const a = plane(low),
    b = plane(high);
  mesh.face(...a.slice().reverse());
  mesh.face(...b);
  for (let i = 0; i < 4; i++)
    mesh.face(a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]);
  return mesh.finish();
}

function carrierHardware(d, low) {
  const { radius, workable } = heatCarrier(d);
  const top = low + d.heatsinkHeight,
    roof = d.depth - d.thickness;
  const outer = d.heatsinkDiameter / 2;
  if (!workable) return [cylinder(d, "Heatsink", outer, low, top)];
  const n = 96,
    ring = makeRing(d, n),
    mesh = new MeshBuilder("Heatsink");
  const rad = [0, radius - 1.45, radius + 1.45, outer];
  // Replace a small polar grid patch at each fastener with a circular bored patch.
  const half = 3,
    period = n / 4;
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < n; i++) {
      if (j === 1 && (i % period < half || i % period >= period - half))
        continue;
      for (const z of [top, low]) {
        const corners = [
          ring(i, rad[j], z, 0),
          ring(i, rad[j + 1], z, 0),
          ring(i + 1, rad[j + 1], z, 0),
          ring(i + 1, rad[j], z, 0),
        ];
        mesh.face(...(z === low ? corners.reverse() : corners));
      }
    }
  loft(
    mesh,
    ring,
    n,
    [
      [outer, low, 0],
      [outer, top, 0],
    ],
    false,
  );
  const spacers = new MeshBuilder("Metal spacers"),
    screws = new MeshBuilder("M2 fasteners");
  for (let k = 0; k < 4; k++) {
    const index = k * period,
      angle = (tau * k) / 4,
      x = radius * Math.cos(angle),
      y = radius * Math.sin(angle);
    const boundary = [];
    for (let i = index - half; i <= index + half; i++)
      boundary.push([i, rad[2]]);
    for (let i = index + half; i >= index - half; i--)
      boundary.push([i, rad[1]]);
    const bore = (p, z) => {
      const [u, v] = ring(p[0], p[1], z, 0),
        a = Math.atan2(v - y, u - x);
      return [x + Math.cos(a), y + Math.sin(a), z];
    };
    for (let j = 0; j < boundary.length; j++) {
      const a = boundary[j],
        b = boundary[(j + 1) % boundary.length];
      for (const z of [low, top]) {
        const pts = [
          bore(a, z),
          ring(...a, z, 0),
          ring(...b, z, 0),
          bore(b, z),
        ];
        mesh.face(...(z === low ? pts.reverse() : pts));
      }
      mesh.face(bore(a, low), bore(a, top), bore(b, top), bore(b, low));
    }
    const offset = (i, r, z) => [
      x + r * Math.cos((tau * i) / 24),
      y + r * Math.sin((tau * i) / 24),
      z,
    ];
    if (roof > top)
      loft(spacers, offset, 24, [
        [1.05, top],
        [1.65, top],
        [1.65, roof],
        [1.05, roof],
      ]);
    loft(
      screws,
      offset,
      24,
      [
        [0, low + 0.35],
        [0.88, low + 0.35],
        [0.88, d.depth],
        [1.8, d.depth],
        [1.8, d.depth + 0.55],
        [1.6, d.depth + 0.75],
        [0, d.depth + 0.75],
      ],
      false,
    );
  }
  return [
    mesh.finish(),
    ...(spacers.indices.length ? [spacers.finish()] : []),
    screws.finish(),
  ];
}

export function buildGeometry(project = {}, target = () => false) {
  const d = geometryDimensions(project);
  const { mesh: housing, mask } = makeHousing(d, target);
  const mount = makeMount(d),
    cap = makeCap(d),
    components = [housing, mount, cap];
  const substrateZ = d.emitterZ + d.ledHeight,
    back = substrateZ + d.substrateThickness;
  const hardware = [
    box("3535 LED", d.ledWidth, d.ledWidth, d.emitterZ, substrateZ),
    cylinder(d, "LED substrate", d.substrateDiameter / 2, substrateZ, back),
    ...carrierHardware(d, back),
    box("Driver", d.pcbWidth, d.pcbLength, 4, 4 + d.pcbThickness),
    box(
      "ESP32-S3",
      d.pcbWidth,
      d.pcbLength,
      8 + d.pcbThickness,
      8 + 2 * d.pcbThickness,
    ),
    cylinder(
      d,
      "Center button",
      d.buttonDiameter / 2,
      d.depth - d.thickness,
      d.depth + 0.9,
    ),
  ];
  const warnings = [];
  if (!heatCarrier(d).workable)
    warnings.push(
      "Sink and button leave insufficient room for M2 mounting holes. Resize before assembly.",
    );
  if (d.substrateDiameter >= d.heatsinkDiameter)
    warnings.push("MCPCB extends to or beyond the sink edge.");
  if (d.ledWidth * Math.SQRT2 > d.substrateDiameter)
    warnings.push("Emitter corners overhang the LED substrate.");
  if (d.clearance + 0.45 > d.thickness * 0.45)
    warnings.push("Wall mount bead engagement is reduced by fit clearance.");
  if (d.thickness < 1.4)
    warnings.push("Cap catch relief leaves a thin outer rim.");

  if (back + d.heatsinkHeight >= d.depth - d.thickness)
    warnings.push("Heatsink intersects front cap.");
  if (
    Math.hypot(d.pcbWidth, d.pcbLength) / 2 + d.clearance >
    d.inner - 2 * d.thickness
  )
    warnings.push("PCB corners exceed the mounting-post bore.");
  if (8 + 2 * d.pcbThickness >= (d.sidewall ? d.zStop : d.zFar))
    warnings.push("PCB stack exceeds post height.");
  if (mask.minimumSampledWeb !== null && mask.minimumSampledWeb < d.minFeature)
    warnings.push(
      "Narrowest sampled web is " +
        mask.minimumSampledWeb.toFixed(2) +
        " mm; requested " +
        d.minFeature +
        " mm. Increase aperture spacing or reduce pattern complexity.",
    );
  if (mask.open === 0) warnings.push("No projected cells remain open.");
  return {
    components,
    housing,
    mount,
    cap,
    hardware,
    source: [0, 0, d.emitterZ],
    mask,
    stats: {
      triangles: components.reduce((a, m) => a + m.indices.length / 3, 0),
      warnings,
      requestedApertures: mask.desired,
      openApertures: mask.open,
      bridgedCells: mask.bridged,
    },
  };
}

export function validateMesh(mesh) {
  const { positions: v, indices: f } = mesh,
    edges = new Map(),
    count = v.length / 3;
  const bounds = {
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  };
  const triangles = f.length / 3,
    parents = Int32Array.from({ length: triangles }, (_, i) => i);
  function root(x) {
    while (x !== parents[x]) {
      parents[x] = parents[parents[x]];
      x = parents[x];
    }
    return x;
  }
  let volume = 0,
    degenerate = 0,
    finite = true,
    misoriented = 0;
  for (let i = 0; i < v.length; i++) {
    finite = finite && Number.isFinite(v[i]);
    bounds.min[i % 3] = Math.min(bounds.min[i % 3], v[i]);
    bounds.max[i % 3] = Math.max(bounds.max[i % 3], v[i]);
  }
  for (let k = 0; k < f.length; k += 3) {
    const a = 3 * f[k],
      b = 3 * f[k + 1],
      c = 3 * f[k + 2];
    const ux = v[b] - v[a],
      uy = v[b + 1] - v[a + 1],
      uz = v[b + 2] - v[a + 2];
    const vx = v[c] - v[a],
      vy = v[c + 1] - v[a + 1],
      vz = v[c + 2] - v[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (!(nx * nx + ny * ny + nz * nz > 1e-16)) degenerate++;
    volume += (v[a] * nx + v[a + 1] * ny + v[a + 2] * nz) / 6;
    for (let j = 0; j < 3; j++) {
      const u = f[k + j],
        w = f[k + ((j + 1) % 3)],
        key = Math.min(u, w) * count + Math.max(u, w);
      const e = edges.get(key);
      if (e) {
        e.count++;
        e.sum += u < w ? 1 : -1;
        parents[root(k / 3)] = root(e.triangle);
      } else edges.set(key, { count: 1, sum: u < w ? 1 : -1, triangle: k / 3 });
    }
  }
  let boundaryEdges = 0,
    nonManifoldEdges = 0;
  for (const e of edges.values()) {
    if (e.count === 1) boundaryEdges++;
    if (e.count > 2) nonManifoldEdges++;
    if (e.count === 2 && e.sum !== 0) misoriented++;
  }
  const shells = new Set(parents.map((_, i) => root(i))).size;
  return {
    triangles,
    volume,
    bounds,
    finite,
    connected: shells === 1,
    shells,
    watertight: boundaryEdges === 0,
    manifold:
      !boundaryEdges &&
      !nonManifoldEdges &&
      !degenerate &&
      !misoriented &&
      finite,
    degenerate,
    boundaryEdges,
    nonManifoldEdges,
    misoriented,
  };
}
