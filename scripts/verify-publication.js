import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { releaseAssets, versionEntry } from "./release-assets.js";

const base = new URL(process.argv[2]);
if (!base.pathname.endsWith("/"))
  throw Error("Expected the trailing Pages project slash");
const release = await releaseAssets();
async function bytes(path) {
  const response = await fetch(new URL(path, base), {
    cache: "no-cache",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Error(path + " returned HTTP " + response.status);
  return Buffer.from(await response.arrayBuffer());
}
async function check() {
  let graph;
  for (const entry of release.entries) {
    const html = (
      await bytes(entry === "index.html" ? "./" : entry)
    ).toString();
    const source = await readFile(entry, "utf8");
    // A site may still have branch publishing enabled. Verify that variant
    // byte-for-byte as well; a bare 200 or a working old lamp is insufficient.
    const versioned = html === versionEntry(source, release.id);
    if (!versioned && html !== source)
      throw Error("A different release served " + entry);
    const prefix = versioned ? "releases/" + release.id + "/" : "";
    if (graph !== undefined && graph !== prefix)
      throw Error("HTML entry points disagree about the active graph");
    graph = prefix;
  }
  for (let start = 0; start < release.files.length; start += 6) {
    await Promise.all(
      release.files.slice(start, start + 6).map(async (path) => {
        const sha = createHash("sha256")
          .update(await bytes(graph + path))
          .digest("hex");
        if (sha !== release.digests.get(path))
          throw Error("A different release served " + graph + path);
      }),
    );
  }
  console.log(
    "Confirmed",
    release.entries.length,
    "HTML entries and",
    release.files.length,
    "runtime assets at",
    base.href,
    "for",
    release.id,
    graph ? "(versioned Actions artifact)" : "(branch source publication)",
  );
}
const deadline = Date.now() + (process.env.GITHUB_ACTIONS ? 660000 : 0);
for (;;) {
  try {
    await check();
    break;
  } catch (error) {
    if (Date.now() >= deadline) throw error;
    console.warn(error.message + ". Checking again after CDN propagation.");
    await setTimeout(20000);
  }
}
