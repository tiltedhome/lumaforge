// Bundle the same native module graph into a portable document. The TypeScript
// parser provides literal source ranges; no application code executes at build time.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const mime = {
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".json": "application/json",
  ".wasm": "application/wasm",
};

export function standalone(directory = "dist") {
  const root = resolve(directory),
    htmlFile = resolve(root, "index.html");
  const records = [],
    registered = new Map(),
    active = new Set();
  function local(spec, from) {
    if (!spec.startsWith("./") && !spec.startsWith("../"))
      throw Error("Expected a relative asset in " + from + ": " + spec);
    const path = resolve(dirname(from), spec),
      rel = relative(root, path);
    if (isAbsolute(rel) || rel === ".." || rel.startsWith("../"))
      throw Error("Asset escapes build directory: " + spec);
    return path;
  }
  function asset(path) {
    const type = mime[extname(path)];
    if (!type) throw Error("Unrecognized offline asset: " + path);
    let bytes = readFileSync(path);
    if (type === "text/css") {
      if (active.has(path)) throw Error("Circular stylesheet import: " + path);
      active.add(path);
      const source = bytes
        .toString("utf8")
        .replace(/url\(\s*(["']?)([^)"']+)\1\s*\)/gi, (all, _, spec) => {
          if (/^(?:data:|#)/.test(spec)) return all;
          return 'url("' + asset(local(spec, path)) + '")';
        })
        .replace(
          /@import\s+(["'])([^"']+)\1/gi,
          (_, q, spec) => '@import "' + asset(local(spec, path)) + '"',
        );
      active.delete(path);
      bytes = Buffer.from(source);
    }
    return "data:" + type + ";base64," + bytes.toString("base64");
  }
  // file: documents have an opaque origin. Chromium rejects module Worker
  // bootstrap from a blob in this context, while classic Blob workers work.
  // Emit a self-contained classic worker using the already locked TS compiler.
  function workerBundle(entry) {
    const units = new Map();
    function unit(path) {
      const name = relative(root, path).split("\\").join("/");
      if (units.has(name)) return name;
      units.set(name, "");
      const code = readFileSync(path, "utf8");
      const ast = ts.createSourceFile(
        path,
        code,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.JS,
      );
      const edits = [];
      function visit(node) {
        let literal;
        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
          literal = node.moduleSpecifier;
        if (
          ts.isCallExpression(node) &&
          node.expression.kind === ts.SyntaxKind.ImportKeyword
        )
          literal = node.arguments[0];
        if (literal) {
          if (!ts.isStringLiteralLike(literal))
            throw Error("Worker import requires a static path: " + path);
          edits.push([
            literal.getStart(ast),
            literal.end,
            JSON.stringify(unit(local(literal.text, path))),
          ]);
        }
        if (
          ts.isNewExpression(node) &&
          node.expression.getText(ast) === "URL" &&
          node.arguments?.[1]?.getText(ast) === "import.meta.url"
        ) {
          const file = node.arguments[0];
          if (!ts.isStringLiteralLike(file))
            throw Error("Worker asset requires a static path: " + path);
          edits.push([
            node.getStart(ast),
            node.end,
            "new URL(" + JSON.stringify(asset(local(file.text, path))) + ")",
          ]);
        }
        ts.forEachChild(node, visit);
      }
      visit(ast);
      let source = code;
      for (const [a, b, replacement] of edits.sort((a, b) => b[0] - a[0]))
        source = source.slice(0, a) + replacement + source.slice(b);
      const compiled = ts.transpileModule(source, {
        fileName: "worker-unit.ts",
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.CommonJS,
        },
      }).outputText;
      units.set(name, compiled);
      return name;
    }
    const main = unit(entry);
    const factories = Array.from(
      units,
      ([name, src]) =>
        JSON.stringify(name) + ":function(exports, require){\n" + src + "\n}",
    );
    return (
      "(() => { const factories={" +
      factories.join(",") +
      "}; const cache=Object.create(null);" +
      "function require(id){if(!Object.hasOwn(cache,id)){cache[id]={}; factories[id](cache[id],require);}return cache[id];}" +
      "require(" +
      JSON.stringify(main) +
      ");})();"
    );
  }
  function register(path) {
    if (registered.has(path)) return registered.get(path);
    if (active.has(path))
      throw Error(
        "Offline bundle requires an acyclic native module graph: " + path,
      );
    active.add(path);
    const code = readFileSync(path, "utf8");
    const ast = ts.createSourceFile(
      path,
      code,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.JS,
    );
    if (ast.parseDiagnostics.length)
      throw Error("Invalid JavaScript in " + path);
    const edits = [];
    function visit(node) {
      if (
        ts.isNewExpression(node) &&
        node.expression.getText(ast) === "Worker"
      ) {
        const [url, options] = node.arguments || [];
        if (
          !url ||
          !ts.isNewExpression(url) ||
          url.expression.getText(ast) !== "URL" ||
          url.arguments?.[1]?.getText(ast) !== "import.meta.url" ||
          !ts.isStringLiteralLike(url.arguments[0])
        )
          throw Error(
            "Worker entry must use a literal URL relative to import.meta.url: " +
              path,
          );
        const entry = local(url.arguments[0].text, path);
        const id = records.push([workerBundle(entry)]) - 1;
        edits.push({ start: url.getStart(ast), end: url.end, replace: id });
        if (options) {
          if (!ts.isObjectLiteralExpression(options))
            throw Error("Offline worker options must be a literal object");
          for (const prop of options.properties)
            if (prop.name?.getText(ast) === "type")
              edits.push({
                start: prop.initializer.getStart(ast),
                end: prop.initializer.end,
                replace: '"classic"',
              });
        }
        return;
      }
      let literal;
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
        literal = node.moduleSpecifier;
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword
      )
        literal = node.arguments[0];
      if (
        ts.isNewExpression(node) &&
        node.expression.getText(ast) === "URL" &&
        node.arguments?.[1]?.getText(ast) === "import.meta.url"
      )
        literal = node.arguments[0];
      if (literal) {
        if (!ts.isStringLiteralLike(literal))
          throw Error(
            "Dynamic module/asset path requires explicit packaging: " + path,
          );
        const dep = local(literal.text, path);
        const replace =
          extname(dep) === ".js" ? register(dep) : JSON.stringify(asset(dep));
        edits.push({ start: literal.getStart(ast), end: literal.end, replace });
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
    edits.sort((a, b) => a.start - b.start);
    let cursor = 0;
    const segments = [];
    for (const edit of edits) {
      segments.push(code.slice(cursor, edit.start), edit.replace);
      cursor = edit.end;
    }
    segments.push(code.slice(cursor));
    active.delete(path);
    const id = records.push(segments) - 1;
    registered.set(path, id);
    return id;
  }
  let html = readFileSync(htmlFile, "utf8");
  html = html.replace(
    /(<(?:link|img)\b[^>]*?\s(?:src|href)=)(["'])(.*?)\2/gi,
    (_, prefix, q, spec) => prefix + q + asset(local(spec, htmlFile)) + q,
  );
  let entries = 0;
  html = html.replace(
    /<script\b([^>]*?)src=(["'])(.*?)\2([^>]*)>\s*<\/script>/gi,
    (_, before, q, spec, after) => {
      if (!/\btype=["']module["']/i.test(before + after))
        throw Error("External non-module script in index.html");
      const entry = register(local(spec, htmlFile));
      entries++;
      const payload = JSON.stringify(records).replace(/</g, "\\u003c");
      return `<script type="module">
const sources=${payload}, urls=[];
for(const chunks of sources){
  const text=chunks.map(piece=>typeof piece==='number'?JSON.stringify(urls[piece]):piece).join('');
  urls.push(URL.createObjectURL(new Blob([text],{type:'text/javascript'})));
}
await import(urls[${entry}]);
</script>`;
    },
  );
  if (entries !== 1) throw Error("Expected a single studio entry module.");
  const output = resolve(root, "lumaforge-offline.html");
  writeFileSync(output, html);
  return output;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  console.log(standalone(process.argv[2]));
