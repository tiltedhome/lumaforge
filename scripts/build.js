import { standalone } from "./standalone.js";
import { access, cp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const output = "dist";
await access("src/studio.js");
await rm(output, { recursive: true, force: true });
await mkdir(output);
for (const file of ["index.html", "src", "assets", "examples", "docs"]) {
  await cp(file, join(output, file), { recursive: true });
}
await writeFile(join(output, ".nojekyll"), "");

standalone(output);
