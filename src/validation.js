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

export function manufacturingReport(geometry, project = {}) {
  const p = {
    ...GEOMETRY_DEFAULTS,
    nozzle: 0.4,
    layerHeight: 0.2,
    material: "PETG",
    buildVolume: 220,
    ...project,
  };
  const density = densities[String(p.material).toUpperCase()] ?? 1.24;
  const parts = geometry.components.map((mesh) => {
    const info = meshDiagnostics(mesh);
    return { ...info, massG: (info.volumeMm3 * density) / 1000 };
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
  const warnings = geometry.stats?.warnings ?? [];
  for (const detail of warnings) check("Assembly clearance", "warn", detail);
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
