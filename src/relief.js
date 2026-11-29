import { buildGeometry, geometryDimensions, squareScale } from "./geometry.js";

const TAU = 2 * Math.PI;
export const RELIEF_DEFAULTS = Object.freeze({
  minThickness: 0.8,
  maxThickness: 2,
  clearance: 0.35,
  invert: false,
  placement: "wall",
  radialSamples: 192,
  axialSamples: 48,
});
function range(value, min, max, name) {
  if (!Number.isFinite(value) || value < min || value > max)
    throw Error(name + " must be in " + min + "–" + max + ".");
  return value;
}

function artworkSampler(artwork) {
  if (!artwork)
    return (u, v) => {
      const x = 2 * u - 1,
        y = 1 - 2 * v;
      const theta = Math.atan2(y, x),
        r = Math.hypot(x, y);
      return (
        0.5 +
        0.36 * Math.cos(7 * theta + 6 * r) +
        0.14 * Math.sin(3 * theta - 14 * r)
      );
    };
  const { width: w, height: h } = artwork;
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    w > 512 ||
    h > 512
  )
    throw Error("Relief artwork accepts up to 512 × 512 pixels.");
  let data = artwork.pixels;
  if (typeof data === "string") {
    if (data.length !== 4 * Math.ceil((w * h) / 3))
      throw Error("Invalid relief artwork length.");
    data = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
  }
  if (!(data instanceof Uint8Array) || data.length !== w * h)
    throw Error("Invalid relief grayscale pixels.");
  return (u, v) => {
    const sx = u * (w - 1),
      sy = v * (h - 1),
      x0 = Math.floor(sx),
      y0 = Math.floor(sy);
    const x1 = Math.min(x0 + 1, w - 1),
      y1 = Math.min(y0 + 1, h - 1);
    const fx = sx - x0,
      fy = sy - y0;
    const top = data[y0 * w + x0] * (1 - fx) + data[y0 * w + x1] * fx;
    const bottom = data[y1 * w + x0] * (1 - fx) + data[y1 * w + x1] * fx;
    return (top * (1 - fy) + bottom * fy) / 255;
  };
}
function sideDimensions(project) {
  const d = geometryDimensions(project);
  if (!d.sidewall)
    throw Error(
      "The translucent insert fits a side-exit housing. Select side exit first.",
    );
  return d;
}

function carrierHalfWeb(d) {
  return Math.max(1.5, d.minFeature / 1.5, d.bridgeWidth / 1.5);
}

function photoPanel(d, aspect) {
  // The upper six-window bay lies between the 60° and 120° rib centerlines.
  // Insets allow for rib width, angular cell discretization and finite-source blur.
  const sourceSize = Number.isFinite(d.emitterSize) ? d.emitterSize : 1.6;
  const guard = Math.max(2, 3 * d.minFeature) + 2 * sourceSize;
  const bore = d.radius - d.thickness;
  const angularMargin = Math.asin(
    Math.min(
      1,
      (carrierHalfWeb(d) + 1.5 * d.minFeature + sourceSize / 2) / bore,
    ),
  );
  const halfAngle = Math.PI / 6 - angularMargin;
  const magnify = (z) => d.emitterZ / (d.emitterZ - z);
  const hood =
    (d.inner + d.clearance + 0.6 + d.thickness) *
    magnify(d.zStop + d.thickness);
  const pcb = (d.pcbLength / 2) * magnify(8 + 2 * d.pcbThickness);
  const inner = Math.max(d.innerWallRadius, hood, pcb) + guard;
  const outer = d.wallRadius - guard;
  if (inner >= outer || halfAngle <= 0)
    throw Error("No clear area remains for the upper photo panel.");
  const corner =
    d.shape === "round"
      ? outer
      : Math.max(
          0,
          (d.wallRadius * Math.min(d.radius, Math.max(0, d.cornerRadius))) /
            d.radius -
            guard,
        );
  // Test the upper-right corner against the eroded, homothetic outer boundary.
  // The bottom center clears the inner shadow. The bottom corners limit the rib angle.
  const slope = Math.tan(halfAngle),
    core = outer - corner;
  const bottomFor = (width) => Math.max(inner, width / (2 * slope));
  function fits(width) {
    const dx = width / 2 - core,
      dy = bottomFor(width) + width / aspect - core;
    return (
      Math.hypot(Math.max(0, dx), Math.max(0, dy)) +
        Math.min(0, Math.max(dx, dy)) <=
      corner
    );
  }
  let low = 0,
    high = 2 * outer;
  for (let i = 0; i < 52; i++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  const width = low,
    height = width / aspect,
    bottom = bottomFor(width),
    top = bottom + height;
  return {
    left: -width / 2,
    right: width / 2,
    bottom,
    top,
    width,
    height,
    centerX: 0,
    centerY: (top + bottom) / 2,
  };
}

function mappedArtwork(d, o) {
  if (!["wall", "panel"].includes(o.placement))
    throw Error("Choose wall or panel photo placement.");
  const sample = artworkSampler(o.artwork);
  const aspect = o.artwork ? o.artwork.width / o.artwork.height : 1;
  const panelBounds = o.placement === "panel" ? photoPanel(d, aspect) : null;
  const halfX = d.wallRadius * Math.min(1, aspect),
    halfY = d.wallRadius * Math.min(1, 1 / aspect);
  function gray(x, y) {
    let u, v;
    if (panelBounds) {
      const b = panelBounds;
      if (x < b.left || x > b.right || y < b.bottom || y > b.top) return 0;
      u = (x - b.left) / b.width;
      v = (b.top - y) / b.height;
    } else {
      u = (x / halfX + 1) / 2;
      v = (1 - y / halfY) / 2;
      if (o.artwork && (u < 0 || v < 0 || u > 1 || v > 1))
        return o.invert ? 0 : 1;
    }
    const g = sample(u, v);
    return o.invert ? 1 - g : g;
  }
  return { gray, panelBounds };
}

/** Geometrically compatible six-window carrier. Its ribs and hardware cast real shadows. */
export function buildReliefAssembly(project = {}) {
  const d = sideDimensions(project),
    halfWeb = carrierHalfWeb(d);
  return buildGeometry(project, (x, y) => {
    const angle = Math.atan2(y, x);
    const rib = (TAU / 6) * Math.round(angle / (TAU / 6));
    // Project a constant-width rib at the narrowest inner sleeve radius.
    return (d.radius - d.thickness) * Math.abs(Math.sin(angle - rib)) > halfWeb;
  });
}

export function buildReliefCarrier(project = {}) {
  return buildReliefAssembly(project).housing;
}

function sleeveProfile(d, clearance) {
  const housingBore = d.radius - d.thickness;
  const half = housingBore - clearance;
  const housingCorner =
    (Math.min(Math.max(0, d.cornerRadius), d.radius) * housingBore) / d.radius;
  const corner = Math.max(0, housingCorner - clearance);
  const isSquare = d.shape === "square";
  // Inward offsets of a rounded rectangle shrink its corner radius to zero.
  function radius(ux, uy, inset) {
    const h = half - inset,
      c = Math.max(0, corner - inset);
    return isSquare ? h * squareScale(ux, uy, h, c) : h;
  }
  const perimeter = isSquare ? 8 * (half - corner) + TAU * corner : TAU * half;
  return { half, corner, isSquare, radius, perimeter };
}
function angularSampling(d, profile, n) {
  const { radius, isSquare, perimeter } = profile;
  const directions = Array.from({ length: n }, (_, i) => [
    Math.cos((i * TAU) / n),
    Math.sin((i * TAU) / n),
  ]);
  let activeZMin = Infinity,
    activeZMax = -Infinity;
  for (const [ux, uy] of directions) {
    const r = radius(ux, uy, 0);
    const factor = isSquare ? squareScale(ux, uy, d.radius, d.cornerRadius) : 1;
    activeZMin = Math.min(
      activeZMin,
      d.emitterZ * (1 - r / (d.innerWallRadius * factor)),
    );
    activeZMax = Math.max(
      activeZMax,
      d.emitterZ * (1 - r / (d.wallRadius * factor)),
    );
  }
  // Every octant has the same arc lengths. The rounded-square octant
  // consists of a straight side followed by half of a quarter-circle.
  let maximumArcSpacing = perimeter / n;
  if (isSquare) {
    const straight = profile.half - profile.corner;
    let previous = 0;
    for (let i = 1; i <= n / 8; i++) {
      const [ux, uy] = directions[i],
        r = radius(ux, uy, 0),
        x = ux * r,
        y = uy * r;
      const length =
        y <= straight
          ? y
          : straight + profile.corner * Math.atan2(y - straight, x - straight);
      maximumArcSpacing = Math.max(maximumArcSpacing, length - previous);
      previous = length;
    }
  }
  return {
    directions,
    activeZMin,
    activeZMax,
    meanArcSpacing: perimeter / n,
    maximumArcSpacing,
  };
}

/** Choose a bounded mesh from the target circumferential sampling distance in millimetres. */
export function fineReliefSampling(project = {}, options = {}) {
  const d = sideDimensions(project);
  const spacing = range(
    options.spacing ?? project.nozzle ?? 0.4,
    0.1,
    2,
    "Relief sampling distance",
  );
  const profile = sleeveProfile(
    d,
    range(
      options.clearance ?? RELIEF_DEFAULTS.clearance,
      0.15,
      1.2,
      "Sleeve clearance",
    ),
  );
  const wanted = Math.max(32, 8 * Math.ceil(profile.perimeter / (8 * spacing))),
    n = Math.min(768, wanted);
  const { activeZMin, activeZMax, meanArcSpacing, maximumArcSpacing } =
    angularSampling(d, profile, n);
  const axial = Math.max(8, 1 + Math.ceil((activeZMax - activeZMin) / spacing)),
    rows = Math.min(128, axial);
  return {
    radialSamples: n,
    axialSamples: rows,
    requestedSpacing: spacing,
    radialCapped: n < wanted,
    axialCapped: rows < axial,
    meanArcSpacing,
    maximumArcSpacing,
    axialSpacing: (activeZMax - activeZMin) / (rows - 1),
  };
}
/** Laminar closed sleeve in world millimetres, with thickness varying inward from its fitting surface. */
export function buildRelief(project = {}, options = {}) {
  const d = sideDimensions(project),
    o = { ...RELIEF_DEFAULTS, ...options };
  const min = range(o.minThickness, 0.4, 3.2, "Minimum thickness");
  const max = range(o.maxThickness, min, 3.2, "Maximum thickness");
  const clearance = range(o.clearance, 0.15, 1.2, "Sleeve clearance");
  const n = range(o.radialSamples, 32, 768, "Angular samples"),
    rows = range(o.axialSamples, 8, 128, "Axial samples");
  if (!Number.isInteger(n) || n % 8 || !Number.isInteger(rows))
    throw Error(
      "Use a multiple of eight angular samples and an integer axial count.",
    );
  const { gray, panelBounds } = mappedArtwork(d, o);
  const profile = sleeveProfile(d, clearance);
  const { half, corner, isSquare, radius } = profile;
  const capOverlap = d.thickness + d.clearance - clearance;
  const occupied = Math.max(
    d.inner + d.clearance + 0.6 + d.thickness,
    d.heatsinkDiameter / 2 + 3,
    d.buttonDiameter / 2 + 3,
    Math.hypot(d.pcbWidth, d.pcbLength) / 2,
  );
  if (capOverlap < 0.12 || half - max <= occupied + 0.5)
    throw Error(
      "Sleeve dimensions leave insufficient cap capture or internal hardware clearance.",
    );
  const zMin = d.zNear,
    zMax = d.depth - d.thickness - 3.7 - clearance;
  const {
    directions,
    activeZMin,
    activeZMax,
    meanArcSpacing,
    maximumArcSpacing,
  } = angularSampling(d, profile, n);
  if (!(zMin < activeZMin && activeZMin < activeZMax && activeZMax < zMax))
    throw Error(
      "The axial capture band does not span the active optical window.",
    );
  const zRows = [
    zMin,
    ...Array.from(
      { length: rows },
      (_, j) => activeZMin + ((activeZMax - activeZMin) * j) / (rows - 1),
    ),
    zMax,
  ];
  const values = new Float32Array(n * rows),
    cosines = new Float32Array(n * rows);
  const positions = new Float32Array(6 * n * zRows.length),
    indices = new Uint32Array(12 * n * zRows.length);
  let cursor = 0;
  const vertex = (i, j, side) => 2 * (j * n + ((i + n) % n)) + side;
  let smallest = Infinity,
    largest = -Infinity,
    overhangs = 0;
  for (let j = 0; j < zRows.length; j++) {
    const z = zRows[j];
    for (let i = 0; i < n; i++) {
      const [ux, uy] = directions[i],
        r = radius(ux, uy, 0),
        x = r * ux,
        y = r * uy;
      const inWindow = j > 0 && j <= rows;
      let t = min;
      if (inWindow) {
        const magnification = d.emitterZ / (d.emitterZ - z);
        const brightness = gray(x * magnification, y * magnification);
        t = min + (max - min) * (1 - brightness);
        const k = (rows - j) * n + i;
        values[k] = t;
        // cos of the incident ray with the analytic outer profile's unit normal.
        let nx = ux,
          ny = uy;
        if (isSquare) {
          const start = half - corner;
          const dx = x - Math.max(-start, Math.min(start, x)),
            dy = y - Math.max(-start, Math.min(start, y));
          const length = Math.hypot(dx, dy);
          if (length > 1e-8) {
            nx = dx / length;
            ny = dy / length;
          } else if (Math.abs(x) > Math.abs(y)) {
            nx = Math.sign(x);
            ny = 0;
          } else {
            nx = 0;
            ny = Math.sign(y);
          }
        }
        cosines[k] = (nx * x + ny * y) / Math.hypot(x, y, z - d.emitterZ);
        smallest = Math.min(smallest, t);
        largest = Math.max(largest, t);
      }
      const innerRadius = radius(ux, uy, t),
        out = 3 * vertex(i, j, 0);
      positions.set([x, y, z, ux * innerRadius, uy * innerRadius, z], out);
      if (j > 0) {
        const prev = 3 * vertex(i, j - 1, 1),
          rPrev = Math.hypot(positions[prev], positions[prev + 1]);
        if (rPrev - innerRadius > z - zRows[j - 1] + 0.001) overhangs++;
      }
    }
  }
  function quad(a, b, c, d) {
    indices.set([a, b, c, a, c, d], cursor);
    cursor += 6;
  }
  for (let i = 0; i < n; i++) {
    for (let j = 1; j < zRows.length; j++) {
      const a = vertex(i, j - 1, 0),
        b = vertex(i + 1, j - 1, 0),
        c = vertex(i + 1, j, 0),
        e = vertex(i, j, 0);
      quad(a, b, c, e);
      quad(a + 1, e + 1, c + 1, b + 1);
    }
    const a = vertex(i, 0, 0),
      b = vertex(i + 1, 0, 0);
    quad(a, a + 1, b + 1, b);
    const p = vertex(i, zRows.length - 1, 0),
      q = vertex(i + 1, zRows.length - 1, 0);
    quad(p, q, q + 1, p + 1);
  }
  const warnings = [];
  if (min < 2 * (project.nozzle ?? 0.4))
    warnings.push("Minimum wall is thinner than two nominal nozzle widths.");
  if (overhangs)
    warnings.push(
      overhangs +
        " sampled inner-face segments exceed a 45° inward-growing overhang.",
    );
  const mesh = {
    name: "Translucent relief insert",
    positions,
    indices,
  };
  return {
    mesh,
    warnings,
    thicknessGrid: { width: n, height: rows, values, cosines },
    stats: {
      placement: o.placement,
      panelBounds,
      outerWidth: half * 2,
      height: zMax - zMin,
      zMin,
      zMax,
      activeZMin,
      activeZMax,
      wallRadius: d.wallRadius,
      minThickness: min,
      maxThickness: max,
      radialClearance: clearance,
      axialClearance: clearance,
      meanArcSpacing,
      maximumArcSpacing,
      axialSpacing: (activeZMax - activeZMin) / (rows - 1),
      radialSamples: n,
      axialSamples: rows,
      minimumSampledThickness: smallest,
      maximumSampledThickness: largest,
      capOverlap,
      minimumInternalClearance: half - max - occupied,
      overhangs,
    },
  };
}
