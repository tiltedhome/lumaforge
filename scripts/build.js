import { standalone } from "./standalone.js";
import { releaseAssets, stampBuild, versionEntry } from "./release-assets.js";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const output = "dist";
const release = await releaseAssets();
await rm(output, { recursive: true, force: true });
await mkdir(output);
for (const file of ["src", "assets", "examples", "docs"]) {
  await cp(file, join(output, file), { recursive: true });
}
await writeFile(join(output, ".nojekyll"), "");
for (const entry of release.entries) {
  const html = await readFile(entry, "utf8");
  await writeFile(join(output, entry), stampBuild(html, release.id));
}
standalone(output);

// Stable paths serve older, cached HTML during the transition from source-root
// Pages. New entry points reference the complete content-addressed graph.
const graph = join(output, "releases", release.id);
await mkdir(graph, { recursive: true });
for (const directory of ["src", "assets"]) {
  await cp(directory, join(graph, directory), { recursive: true });
}
for (const entry of release.entries) {
  const html = await readFile(entry, "utf8");
  await writeFile(join(output, entry), versionEntry(html, release.id));
}
console.log("Pages application graph", release.id);
