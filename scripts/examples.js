import { mkdir, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { createPattern, DEFAULT_PATTERN } from "../src/patterns.js";
import { DEFAULT_PROJECT } from "../src/state.js";
import { encodeSTL } from "../src/exports.js";
import { manufacturingReport } from "../src/validation.js";

const run = promisify(execFile);
const root = "examples";
for (const [slug, name, shape, id, symmetry] of [
  [
    "harmonic-bloom",
    "Harmonic bloom",
    "round",
    "harmonic-bloom",
    DEFAULT_PATTERN.symmetry,
  ],
  ["square-resonance", "Square resonance", "square", "orbit", 7],
]) {
  const project = {
    ...DEFAULT_PROJECT,
    name,
    lightExit: "side",
    shape,
    pattern: { ...DEFAULT_PATTERN, id, symmetry },
  };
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
    files.push(join(dir, filename));
    await writeFile(join(dir, filename), encodeSTL(mesh));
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
    `${name}: ${report.triangles} triangles, ${report.volumeCm3.toFixed(2)} cm³, ${geometry.mask.open} open cells`,
  );
}
