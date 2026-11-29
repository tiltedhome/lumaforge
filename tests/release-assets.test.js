import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { releaseAssets, versionEntry } from "../scripts/release-assets.js";

test("a nested worker-only change versions both HTML entry graphs under a Pages subpath", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "lumaforge-release-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "assets"));
  await mkdir(join(root, "src", "workers"), { recursive: true });
  const html =
    '<head><link href="./assets/mark.svg"></head><a href="./relief.html">Relief</a><script type="module" src="./src/start.js"></script>';
  for (const entry of ["index.html", "relief.html"])
    await writeFile(join(root, entry), html);
  await writeFile(
    join(root, "src/start.js"),
    'new Worker(new URL("./workers/trace.js", import.meta.url))',
  );
  await writeFile(join(root, "src/workers/trace.js"), "/* v1 */");
  const first = await releaseAssets(root);
  assert.deepEqual(first.entries, ["index.html", "relief.html"]);
  await writeFile(join(root, "src/workers/trace.js"), "/* v2 */");
  const current = await releaseAssets(root);
  assert.notEqual(first.id, current.id);
  assert.equal((await releaseAssets(root)).id, current.id);
  for (const entry of current.entries) {
    const built = versionEntry(html, current.id);
    const page = new URL(entry, "https://example.org/lumaforge/");
    const script = new URL(built.match(/src="([^"]+)"/)[1], page);
    assert.equal(
      new URL("./workers/trace.js", script).pathname,
      "/lumaforge/releases/" + current.id + "/src/workers/trace.js",
    );
    assert.ok(built.includes('href="./relief.html"'));
    assert.ok(
      built.includes('href="./releases/' + current.id + '/assets/mark.svg"'),
    );
  }
});
