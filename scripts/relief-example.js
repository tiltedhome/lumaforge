import { mkdir, writeFile } from "node:fs/promises";
import { buildRelief, buildReliefAssembly } from "../src/relief.js";
import { encodeSTL } from "../src/exports.js";

const directory = "examples/grayscale-sleeve";
await mkdir(directory, { recursive: true });
const sleeve = buildRelief().mesh;
const carrier = buildReliefAssembly().housing;
for (const [file, mesh] of [
  ["sleeve", sleeve],
  ["carrier", carrier],
])
  await writeFile(directory + "/" + file + ".stl", encodeSTL(mesh));
