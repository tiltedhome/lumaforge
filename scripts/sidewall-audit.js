// Test-only occlusion experiment. These virtual light stops never enter the
// printable parts, application renderer or production optical model.
import { renderProjection } from "../src/optics.js";

function inFootprint(x, y, radius, corner, shape) {
  if (shape === "round") return Math.hypot(x, y) <= radius;
  const dx = Math.abs(x) - radius + corner,
    dy = Math.abs(y) - radius + corner;
  return (
    Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) +
      Math.min(Math.max(dx, dy), 0) <=
    corner
  );
}

// Solve the rounded-square equation independently of the mesh generator.
function boundary(dx, dy, dims) {
  if (dims.shape === "round") return dims.radius;
  let lo = dims.radius,
    hi = dims.radius * Math.SQRT2;
  for (let i = 0; i < 32; i++) {
    const m = (lo + hi) / 2;
    if (inFootprint(dx * m, dy * m, dims.radius, dims.cornerRadius, dims.shape))
      lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

function stops(dims, zRear) {
  const n = 720,
    clearance = 0.02;
  const sleevePositions = [],
    rearPositions = [0, 0, zRear - clearance],
    sleeveIndices = [],
    rearIndices = [];
  // Wrap the sleeve just outside the shell, from back lip to above the die.
  // The disk covers only the rear exit plane. A side-transmitted ray is already
  // outside its footprint when it descends to this plane.
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * i) / n,
      dx = Math.cos(angle),
      dy = Math.sin(angle);
    const r = boundary(dx, dy, dims) + clearance;
    const x = dx * r,
      y = dy * r,
      next = (i + 1) % n;
    sleevePositions.push(x, y, zRear - clearance, x, y, dims.depth + 1);
    rearPositions.push(x, y, zRear - clearance);
    sleeveIndices.push(
      2 * i,
      2 * next,
      2 * next + 1,
      2 * i,
      2 * next + 1,
      2 * i + 1,
    );
    rearIndices.push(0, 1 + i, 1 + next);
  }
  return {
    sleeve: {
      positions: Float32Array.from(sleevePositions),
      indices: Uint32Array.from(sleeveIndices),
    },
    rear: {
      positions: Float32Array.from(rearPositions),
      indices: Uint32Array.from(rearIndices),
    },
  };
}

export function nearestHit(mesh, s, d) {
  // Double-sided Möller–Trumbore limited to the emitter-to-wall segment.
  // This reader consumes only triangle indices and physical coordinates.
  const p = mesh.positions,
    indices = mesh.indices;
  let nearest = Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const ex = p[b] - p[a],
      ey = p[b + 1] - p[a + 1],
      ez = p[b + 2] - p[a + 2];
    const fx = p[c] - p[a],
      fy = p[c + 1] - p[a + 1],
      fz = p[c + 2] - p[a + 2];
    const hx = d[1] * fz - d[2] * fy,
      hy = d[2] * fx - d[0] * fz,
      hz = d[0] * fy - d[1] * fx;
    const determinant = ex * hx + ey * hy + ez * hz;
    if (Math.abs(determinant) < 1e-10) continue;
    const tx = s[0] - p[a],
      ty = s[1] - p[a + 1],
      tz = s[2] - p[a + 2];
    const u = (tx * hx + ty * hy + tz * hz) / determinant;
    if (u < 0 || u > 1) continue;
    const qx = ty * ez - tz * ey,
      qy = tz * ex - tx * ez,
      qz = tx * ey - ty * ex;
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) / determinant;
    if (v < 0 || u + v > 1) continue;
    const t = (fx * qx + fy * qy + fz * qz) / determinant;
    if (t > 1e-6 && t <= 1 && t < nearest) nearest = t;
  }
  return nearest;
}

function point(image, i) {
  return [
    image.extent * ((2 * ((i % image.width) + 0.5)) / image.width - 1),
    image.extent *
      (1 - (2 * (Math.floor(i / image.width) + 0.5)) / image.height),
  ];
}

export function auditSidewall(
  model,
  blank,
  dims,
  { resolution = 257, samples = 1, extent = 180, emitterSize = 1.6 } = {},
) {
  let zRear = Infinity;
  for (let i = 2; i < model.housing.positions.length; i += 3)
    zRear = Math.min(zRear, model.housing.positions[i]);
  const covers = stops(dims, zRear),
    options = { resolution, samples, extent, emitterSize };
  const solve = (extra) =>
    renderProjection(
      { ...model, components: [...model.components, ...extra] },
      options,
    );
  const base = solve([]),
    sealed = solve([covers.sleeve]),
    capped = solve([covers.rear]);
  const exteriorRays = [];
  let visibleBase = 0,
    visibleSealed = 0,
    hiddenSealed = 0,
    seenBehindMount = 0,
    coveredChanges = 0,
    allSealed = 0;
  for (let i = 0; i < base.visibility.length; i++) {
    const [x, y] = point(base, i);
    const underHousing = inFootprint(
      x,
      y,
      dims.radius,
      dims.cornerRadius,
      dims.shape,
    );
    if (base.visibility[i] > 0 && !underHousing) {
      visibleBase++;
      exteriorRays.push(i);
    }
    if (sealed.visibility[i] > 0) {
      allSealed++;
      if (underHousing) hiddenSealed++;
      else visibleSealed++;
      if (Math.hypot(x, y) <= dims.mountDiameter / 2) seenBehindMount++;
    }
    if (capped.visibility[i] !== base.visibility[i]) coveredChanges++;
  }
  let traced = 0,
    openThroughAssembly = 0,
    blankHitsSleeve = 0;
  if (samples === 1) {
    const { source } = model,
      limit = Math.min(48, exteriorRays.length);
    for (let j = 0; j < limit; j++) {
      const i =
        exteriorRays[Math.floor(((j + 0.5) * exteriorRays.length) / limit)];
      const [x, y] = point(base, i),
        direction = [x - source[0], y - source[1], -source[2]];
      const blocked = [...model.components, ...model.hardware].some((mesh) =>
        Number.isFinite(nearestHit(mesh, source, direction)),
      );
      if (!blocked) openThroughAssembly++;
      const t = nearestHit(blank.housing, source, direction);
      if (Number.isFinite(t)) {
        const hx = source[0] + t * direction[0],
          hy = source[1] + t * direction[1],
          hz = source[2] + t * direction[2];
        const radius = Math.hypot(hx, hy);
        const outer = boundary(hx / radius, hy / radius, dims),
          inner = outer * (1 - dims.thickness / dims.radius);
        if (
          radius >= inner - 0.12 &&
          radius <= outer + 0.12 &&
          hz > zRear + dims.thickness &&
          hz < source[2]
        )
          blankHitsSleeve++;
      }
      traced++;
    }
  }
  return {
    resolution,
    extent,
    samples,
    visibleBase,
    visibleWithSleeveCovered: visibleSealed,
    allWithSleeveCovered: allSealed,
    underHousingWithSleeveCovered: hiddenSealed,
    underMountWithSleeveCovered: seenBehindMount,
    changedWhenRearCovered: coveredChanges,
    referenceRays: traced,
    unobstructedReferenceRays: openThroughAssembly,
    blankSidewallHits: blankHitsSleeve,
  };
}
