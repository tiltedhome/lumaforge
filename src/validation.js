import { GEOMETRY_DEFAULTS, validateMesh } from "./geometry.js";

const densities = { PLA: 1.24, PETG: 1.27, ABS: 1.04, ASA: 1.07 };
export function meshDiagnostics(mesh) {
  const result = validateMesh(mesh);
  return {
    ...result,
    name: mesh.name,
    volumeMm3: result.volume,
    dimensions: result.bounds.max.map((v, i) => v - result.bounds.min[i]),
  };
}

// Downward-facing area steeper than the support threshold, with the build plate
// excluded. This conservative surface test cannot determine bridge anchor spans.
export function supportCandidates(mesh, bounds, orientation = "back") {
  const axis = orientation === "side" ? 0 : 2;
  const up = orientation === "front" ? -1 : 1;
  const bed = up === 1 ? bounds.min[axis] : -bounds.max[axis];
  const p = mesh.positions,
    indices = mesh.indices;
  let areaMm2 = 0,
    bedContactMm2 = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i],
      b = 3 * indices[i + 1],
      c = 3 * indices[i + 2];
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const projected = -(axis === 0 ? nx : nz) * up;
    if (projected <= 0) continue;
    const twiceArea = Math.hypot(nx, ny, nz);
    if (projected < twiceArea * Math.SQRT1_2) continue;
    const top = Math.max(up * p[a + axis], up * p[b + axis], up * p[c + axis]);
    if (top <= bed + 1e-4) bedContactMm2 += projected / 2;
    else areaMm2 += twiceArea / 2;
  }
  return { areaMm2, bedContactMm2 };
}

export function manufacturingReport(geometry, project = {}) {
  const p = {
    ...GEOMETRY_DEFAULTS,
    nozzle: 0.4,
    layerHeight: 0.2,
    material: "PETG",
    buildVolume: 220,
    printOrientation: "back",
    ...project,
  };
  const density = densities[String(p.material).toUpperCase()] ?? 1.24;
  const parts = geometry.components.map((mesh) => {
    const info = meshDiagnostics(mesh);
    return {
      ...info,
      support: supportCandidates(mesh, info.bounds, p.printOrientation),
      massG: (info.volumeMm3 * density) / 1000,
    };
  });
  const volumeCm3 = parts.reduce((n, x) => n + x.volumeMm3 / 1000, 0);
  const triangles = parts.reduce((n, x) => n + x.triangles, 0);
  const closed = parts.every(
    (x) =>
      x.watertight && x.manifold && x.connected && x.finite && x.volumeMm3 > 0,
  );
  const within = parts.every((x) =>
    x.dimensions.every((v) => v <= p.buildVolume),
  );
  const checks = [];
  const check = (label, status, detail) =>
    checks.push({ label, status, detail });
  check(
    "Mesh integrity",
    closed ? "pass" : "fail",
    closed
      ? `${parts.length} connected, closed, consistently oriented solids`
      : "Inspect open edges, winding or disconnected shells.",
  );
  check(
    "Build envelope",
    within ? "pass" : "fail",
    `Individual components against a ${p.buildVolume} mm cubic bed`,
  );
  check(
    "Wall thickness",
    p.thickness >= 2 * p.nozzle ? "pass" : "warn",
    `${p.thickness} mm nominal wall · ${p.nozzle} mm nozzle`,
  );
  if (geometry.mask?.sidewall && p.edgeRelief) {
    const lip = geometry.mask.edgeLipMm;
    check(
      "Aperture edge relief",
      lip ? "pass" : "warn",
      lip
        ? `${lip.toFixed(2)} mm outer lip along relieved edges. Interior cuts retain the sampled minimum web where possible. Check lip toolpaths in the slicer.`
        : "The sleeve has no edges with enough room for relief at the current nozzle and minimum web settings.",
    );
  }
  check(
    "Layer height",
    p.layerHeight <= 0.8 * p.nozzle ? "pass" : "warn",
    `${p.layerHeight} mm per layer; guideline ≤80% of nozzle diameter`,
  );
  check(
    "Stencil bridges",
    p.bridgeWidth >= 2 * p.nozzle ? "pass" : "warn",
    `${p.bridgeWidth} mm requested width · ${geometry.mask?.bridged ?? 0} aperture cells filled for connectivity`,
  );
  const overhangArea = parts.reduce(
    (sum, part) => sum + part.support.areaMm2,
    0,
  );
  check(
    "Overhang screening",
    overhangArea > 1 ? "warn" : "pass",
    `${Math.round(overhangArea)} mm² of downward faces at ≥45° from vertical in ${p.printOrientation}-down orientation; inspect bridges and support in a slicer.`,
  );
  for (const part of parts) {
    if (part.support.bedContactMm2 < p.nozzle * p.nozzle) {
      check(
        "Bed contact",
        "warn",
        `${part.name} has no substantial flat bed contact in this orientation.`,
      );
    }
  }
  const sampledOpening = geometry.mask?.minimumSampledOpening;
  if (Number.isFinite(sampledOpening)) {
    check(
      "Sampled aperture width",
      sampledOpening >= p.nozzle ? "pass" : "warn",
      `Narrowest sampled opening ${sampledOpening.toFixed(2)} mm · nozzle ${p.nozzle} mm. Slicer compensation and flow can close small openings.`,
    );
  }
  const warnings = geometry.stats?.warnings ?? [];
  for (const detail of warnings) check("Design check", "warn", detail);
  check(
    "Thermal qualification",
    "warn",
    "Measure the assembled LED board, heatsink and enclosure under sustained load.",
  );
  const rate = p.nozzle * p.layerHeight * 45;
  return {
    parts,
    triangles,
    volumeCm3,
    massG: volumeCm3 * density,
    minutes: rate > 0 ? (volumeCm3 * 1000) / rate / 60 : 0,
    checks,
    printable: closed && within,
    assumptions: {
      densityGcm3: density,
      speedMmPerSecond: 45,
      flowMm3PerSecond: rate,
    },
  };
}
