import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

// Hash paths and bytes, including both HTML entry points. One graph-wide name
// keeps imports, nested Workers, CSS and images on the same release.
export async function releaseAssets(root = ".") {
  const entries = [];
  for (const candidate of await readdir(root, { withFileTypes: true })) {
    if (
      candidate.isFile() &&
      ["index.html", "relief.html"].includes(candidate.name)
    )
      entries.push(candidate.name);
  }
  entries.sort();
  const files = [];
  async function walk(dir) {
    for (const child of await readdir(join(root, dir), {
      withFileTypes: true,
    })) {
      const path = dir + "/" + child.name;
      if (child.isDirectory()) await walk(path);
      else if (child.isFile()) files.push(path);
    }
  }
  await walk("src");
  await walk("assets");
  files.sort();
  const hash = createHash("sha256");
  const digests = new Map();
  for (const path of [...entries, ...files]) {
    const digest = createHash("sha256")
      .update(await readFile(join(root, path)))
      .digest("hex");
    digests.set(path, digest);
    hash.update(path + "\0" + digest + "\n");
  }
  return { id: hash.digest("hex").slice(0, 20), entries, files, digests };
}

export function stampBuild(html, id) {
  const marker = '<meta name="lumaforge-build" content="' + id + '" />';
  return html.replace(/<\/head>/i, marker + "\n</head>");
}

export function versionEntry(html, id) {
  const recovery = `<script>
addEventListener("error", function (event) {
  var script = event.target;
  if (!(script instanceof HTMLScriptElement) || script.type !== "module") return;
  var url = new URL(location.href);
  if (url.searchParams.has("refresh-build")) return;
  url.searchParams.set("refresh-build", Date.now().toString(36));
  location.replace(url);
}, true);
</script>`;
  return stampBuild(html, id)
    .replace(/<\/head>/i, recovery + "\n</head>")
    .replace(
      /\b(src|href)=(["'])\.\/(src|assets)\//g,
      "$1=$2./releases/" + id + "/$3/",
    );
}
