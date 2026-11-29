import { GEOMETRY_DEFAULTS, geometryDimensions } from "./geometry.js";
import { DEFAULT_PATTERN, createPattern } from "./patterns.js";
export const DEFAULT_PROJECT = {
  ...GEOMETRY_DEFAULTS,
  version: 2,
  lightExit: "side",
  pattern: { ...DEFAULT_PATTERN },
  led: true,
  brightness: 1,
  temperature: 2700,
  ambient: 0.25,
  exposure: 1,
  wallColor: "#413a32",
  finish: "Graphite",
  material: "PETG",
  printOrientation: "back",
  emitterSize: 1.6,
  beamAngle: 120,
  nozzle: 0.4,
  layerHeight: 0.2,
  buildVolume: 220,
};
// Keep the historical Harmonic bloom project as a reproducible design fixture.
export function freshProject() {
  const project = structuredClone(DEFAULT_PROJECT);
  return { ...project, pattern: { ...project.pattern, id: "radial-fan" } };
}
export function parseProject(raw) {
  if (typeof raw !== "string" || raw.length > 2000000)
    throw Error("Project exceeds the 2 MB limit.");
  const data = JSON.parse(raw);
  if (
    !data ||
    ![1, 2].includes(data.version) ||
    !data.pattern ||
    typeof data.pattern !== "object" ||
    Array.isArray(data.pattern)
  )
    throw Error("A LumaForge version 1 or 2 project is required.");
  const project = { ...DEFAULT_PROJECT };
  for (const [key, value] of Object.entries(DEFAULT_PROJECT)) {
    if (key === "pattern" || key === "version" || data[key] === undefined)
      continue;
    if (
      typeof data[key] !== typeof value ||
      (typeof value === "number" && !Number.isFinite(data[key]))
    )
      throw Error("Invalid project value for " + key);
    project[key] = data[key];
  }
  // Version 1 cut the rear annulus. Preserve the printable design on import.
  if (data.version === 1) project.lightExit = "rear";
  else if (!["side", "rear"].includes(data.lightExit))
    throw Error("Choose a sidewall or rear-face light exit.");
  if (
    !["round", "square"].includes(project.shape) ||
    !/^#[0-9a-f]{6}$/i.test(project.wallColor)
  )
    throw Error("Invalid housing shape or wall color.");
  const limits = {
    depth: [12, 200],
    emitterZ: [12, 190],
    brightness: [0, 4],
    temperature: [1800, 10000],
    ambient: [0, 2],
    exposure: [0.01, 8],
    emitterSize: [0, 12],
    beamAngle: [1, 179],
    nozzle: [0.1, 2],
    layerHeight: [0.02, 1.5],
    buildVolume: [25, 1000],
    minFeature: [0.1, 12],
    bridgeWidth: [0.1, 12],
  };
  for (const [key, [min, max]] of Object.entries(limits)) {
    if (project[key] < min || project[key] > max)
      throw Error("Out-of-range project value for " + key);
  }
  if (
    !["back", "front", "side"].includes(project.printOrientation) ||
    !["PETG", "PLA", "ABS", "ASA"].includes(project.material)
  )
    throw Error("Unsupported print profile.");
  project.pattern = { ...DEFAULT_PATTERN, ...data.pattern };
  geometryDimensions(project);
  createPattern(project.pattern);
  return project;
}
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("lumaforge", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("projects");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
let db;
async function database() {
  return (db ??= openDB().catch((error) => {
    db = undefined;
    throw error;
  }));
}
export async function loadProject() {
  try {
    const d = await database();
    const value = await new Promise((res, rej) => {
      const r = d
        .transaction("projects")
        .objectStore("projects")
        .get("current");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    if (value) return parseProject(value);
  } catch {}
  try {
    return parseProject(localStorage.getItem("lumaforge-project"));
  } catch {
    return freshProject();
  }
}
export async function saveProject(p) {
  const raw = JSON.stringify(p);
  try {
    const d = await database();
    await new Promise((res, rej) => {
      const t = d.transaction("projects", "readwrite");
      t.objectStore("projects").put(raw, "current");
      t.oncomplete = res;
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  } catch {
    localStorage.setItem("lumaforge-project", raw);
  }
}
