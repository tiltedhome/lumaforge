import { mkdir, readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { createPattern, DEFAULT_PATTERN } from "../src/patterns.js";
import { DEFAULT_PROJECT, freshProject } from "../src/state.js";
import { encodeSTL } from "../src/exports.js";
import { manufacturingReport } from "../src/validation.js";

const run = promisify(execFile);
const root = "examples";
function namedExample(name, shape, id, symmetry) {
  return {
    ...DEFAULT_PROJECT,
    name,
    lightExit: "side",
    shape,
    pattern: { ...DEFAULT_PATTERN, id, symmetry },
  };
}
for (const [slug, project] of [
  [
    "harmonic-bloom",
    namedExample(
      "Harmonic bloom",
      "round",
      "harmonic-bloom",
      DEFAULT_PATTERN.symmetry,
    ),
  ],
  ["square-resonance", namedExample("Square resonance", "square", "orbit", 7)],
  ["radial-fan", freshProject()],
]) {
  const radius = geometryDimensions(project).wallRadius;
  const pattern = createPattern(project.pattern);
  const geometry = buildGeometry(project, (x, y) =>
    pattern(x / radius, y / radius),
  );
  const report = manufacturingReport(geometry, project);
  if (!report.printable)
    throw new Error(`Example failed geometry checks: ${slug}`);
  const dir = join(root, slug);
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "project.json"),
    JSON.stringify(project, null, 2) + "\n",
  );
  const files = [];
  for (const mesh of geometry.components) {
    const filename = mesh.name.toLowerCase().replace(/\s+/g, "-") + ".stl";
    const shared = slug === "radial-fan" && mesh !== geometry.housing;
    const file = join(shared ? join(root, "harmonic-bloom") : dir, filename);
    files.push(file);
    const bytes = encodeSTL(mesh);
    if (shared) {
      if (!(await readFile(file)).equals(bytes))
        throw Error("Shared part differs from the opening project: " + file);
    } else await writeFile(file, bytes);
  }
  const { stdout } = await run(
    "python3",
    ["scripts/slice_audit.py", String(project.layerHeight), ...files],
    { encoding: "utf8" },
  );
  const slices = JSON.parse(stdout);
  const summary = {
    triangles: report.triangles,
    volumeCm3: report.volumeCm3,
    massG: report.massG,
    extrusionMinutes: report.minutes,
    assumptions: report.assumptions,
    minimumSampledWebMm: geometry.mask.minimumSampledWeb ?? null,
    minimumSampledOpeningMm: geometry.mask.minimumSampledOpening ?? null,
    parts: report.parts.map(
      ({ name, dimensions, volumeMm3, support }, index) => ({
        name,
        dimensionsMm: dimensions,
        volumeMm3,
        support,
        sliceAudit: slices[index],
      }),
    ),
    warnings: report.checks
      .filter((check) => check.status !== "pass")
      .map(({ label, detail }) => ({ label, detail })),
  };
  await writeFile(
    join(dir, "manufacturing.json"),
    JSON.stringify(summary, null, 2) + "\n",
  );
  console.log(
    `${slug}: ${report.triangles} triangles, ${report.volumeCm3.toFixed(2)} cm³, ${geometry.mask.open} open cells`,
  );
}
