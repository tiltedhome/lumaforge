import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  buildGeometry,
  GEOMETRY_DEFAULTS,
  geometryDimensions,
} from "../src/geometry.js";
import { createPattern, DEFAULT_PATTERN } from "../src/patterns.js";
import { encodeSTL } from "../src/exports.js";
import { manufacturingReport } from "../src/validation.js";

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
    version: 1,
    name,
    ...GEOMETRY_DEFAULTS,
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
  for (const mesh of geometry.components) {
    const filename = mesh.name.toLowerCase().replace(/\s+/g, "-") + ".stl";
    await writeFile(join(dir, filename), encodeSTL(mesh));
  }
  console.log(
    `${name}: ${report.triangles} triangles, ${report.volumeCm3.toFixed(2)} cm³, ${geometry.mask.open} open cells`,
  );
}
