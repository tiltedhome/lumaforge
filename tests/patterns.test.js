import test from "node:test";
import assert from "node:assert/strict";
import { compileExpression } from "../src/expression.js";
import {
  createPattern,
  PRESETS,
  randomSequence,
  supportsParameter,
} from "../src/patterns.js";
import { rasterDimensions } from "../src/artwork.js";

test("numeric grammar has right-associative powers, unary signs, constants and named functions", () => {
  for (const [s, v] of [
    ["2^3^2", 512],
    ["-2^2", -4],
    ["2^-3", 0.125],
    ["2 * cos(π) + max(x,3)", 2],
    ["abs(-x) > 2", 1],
    ["1e-2 + .25", 0.26],
  ])
    assert.ok(Math.abs(compileExpression(s)({ x: 4 }) - v) < 1e-12, s);
  assert.ok(Number.isNaN(compileExpression("sqrt(-1)")({})));
});
test("parser rejects unsupported constructs, incomplete expressions and resource exhaustion", () => {
  for (const expr of [
    "constructor",
    "process.exit()",
    "a;1",
    "foo(1)",
    "2x",
    "1 +",
    "min(1)",
    "cos(1,2)",
    "1e999",
    "x[1]",
    "1?2:3",
    "(".repeat(50) + "x" + ")".repeat(50),
    "1+".repeat(100) + "1",
  ])
    assert.throws(() => compileExpression(expr), undefined, expr);
});
function sample(p) {
  const fn = createPattern(p),
    bits = [];
  for (let j = -64; j <= 64; j += 2)
    for (let i = -64; i <= 64; i += 2) {
      const x = i / 64,
        y = j / 64,
        r = Math.hypot(x, y);
      if (r > 0.32 && r < 0.98) bits.push(+fn(x, y));
    }
  return bits.join("");
}
test("each family opens a distinct, reproducible sector pattern on the target annulus", () => {
  const results = new Set();
  for (const { id } of PRESETS) {
    const bits = sample({ id });
    assert.ok(bits.includes("1") && bits.includes("0"), id);
    assert.equal(bits, sample({ id }), id);
    assert.ok(!results.has(bits), id);
    results.add(bits);
  }
});
test("seeded variations can be reproduced from a serialized project", () => {
  const project = { pattern: { id: "voronoi", seed: 1807, density: 0.47 } };
  assert.equal(sample(project), sample(JSON.parse(JSON.stringify(project))));
  assert.notEqual(
    sample(project),
    sample({ id: "voronoi", seed: 1808, density: 0.47 }),
  );
  const a = randomSequence(42),
    b = randomSequence(42);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
});
test("transformed layers implement actual Boolean combinations", () => {
  const a = { id: "equation", mode: "implicit", expression: "x>0" },
    b = { ...a, expression: "y>0" };
  for (const [operation, expected] of [
    ["union", [true, true, true, false]],
    ["intersect", [true, false, false, false]],
    ["subtract", [false, true, false, false]],
    ["xor", [false, true, true, false]],
  ]) {
    const fn = createPattern({ ...a, layers: [{ ...b, operation }] });
    assert.deepEqual(
      [
        [0.4, 0.6],
        [0.4, -0.6],
        [-0.4, 0.6],
        [-0.4, -0.6],
      ].map(([x, y]) => fn(x, y)),
      expected,
    );
  }
  const rotate = createPattern({ ...a, rotation: 90 });
  assert.equal(rotate(0, 0.8), true);
  assert.equal(rotate(0, -0.8), false);
  assert.throws(() => createPattern({ ...a, layers: Array(12).fill(a) }));
});
test("independent polar, implicit, parametric and Cartesian samples agree with geometric fixtures", () => {
  for (const config of [
    { mode: "polar", expression: "r(θ) = 0.6" },
    { mode: "implicit", expression: "x*x+y*y-0.36 = 0" },
    { mode: "parametric", expression: "0.6*cos(t)", expressionY: "0.6*sin(t)" },
  ]) {
    const f = createPattern({ id: "equation", ...config, apertureWidth: 0.01 });
    assert.equal(f(0, 0.6), true);
    assert.equal(f(0, 0.4), false);
  }
  const f = createPattern({
    id: "equation",
    mode: "cartesian",
    expression: "y = 0.5*x",
  });
  assert.equal(f(0.6, 0.3), true);
  assert.equal(f(0.3, 0.6), false);
});
test("multiline and radial lettering preserve the text choice", () => {
  assert.notEqual(
    sample({ id: "text", text: "A\nB" }),
    sample({ id: "text", text: "B\nA" }),
  );
  assert.notEqual(
    sample({ id: "text", text: "ABC" }),
    sample({ id: "text", text: "ABC", textLayout: "radial" }),
  );
});
test("grayscale masks preserve orientation, aspect ratio, and adjustable threshold", () => {
  const p = {
    id: "artwork",
    artwork: {
      width: 2,
      height: 2,
      pixels: btoa(String.fromCharCode(0, 255, 180, 255)),
    },
  };
  const fn = createPattern(p);
  assert.equal(fn(-0.3, 0.3), true);
  assert.equal(fn(0.3, 0.3), false);
  assert.equal(fn(-0.3, -0.3), false);
  assert.equal(createPattern({ ...p, threshold: 0.9 })(-0.3, -0.3), true);
  assert.throws(() =>
    createPattern({ ...p, artwork: { ...p.artwork, pixels: "A" } }),
  );
});
test("raster images are bounded before decompression", () => {
  function png(w, h) {
    const bytes = new Uint8Array(24),
      v = new DataView(bytes.buffer);
    [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, w, h].forEach((x, i) =>
      v.setUint32(i * 4, x),
    );
    return bytes;
  }
  assert.deepEqual(rasterDimensions(png(640, 480)).size, [640, 480]);
  assert.throws(() => rasterDimensions(png(4000, 4000)));
  assert.throws(() => rasterDimensions(new Uint8Array(30)));
});
test("curved text retains both annular lines and rejects missing glyphs", () => {
  const both = createPattern({
    id: "text",
    text: "A\nB",
    textLayout: "radial",
  });
  const top = createPattern({ id: "text", text: "A", textLayout: "radial" });
  let additions = 0;
  for (let i = -25; i < 25; i++)
    for (let j = -42; j < -18; j++)
      if (both(i / 50, j / 50) && !top(i / 50, j / 50)) additions++;
  assert.ok(additions > 10);
  assert.throws(() => createPattern({ id: "text", text: "💡" }));
  assert.throws(() => createPattern({ id: "text", text: "X".repeat(33) }));
  assert.equal(
    createPattern({ id: "equation", mode: "implicit", expression: "x>=0" })(
      0,
      0.5,
    ),
    true,
  );
});
test("artwork smoothing precedes thresholding and simplification removes isolated islands", () => {
  const bytes = new Uint8Array(25).fill(255);
  bytes[6] = 0;
  bytes[18] = bytes[19] = bytes[23] = bytes[24] = 0;
  const project = {
    id: "artwork",
    artwork: {
      width: 5,
      height: 5,
      pixels: btoa(String.fromCharCode(...bytes)),
    },
  };
  const point = (i, j) => [
    ((2 * (i + 0.5)) / 5 - 1) * 0.78,
    (1 - (2 * (j + 0.5)) / 5) * 0.78,
  ];
  assert.equal(createPattern(project)(...point(1, 1)), true);
  assert.equal(
    createPattern({ ...project, smoothing: 1 })(...point(1, 1)),
    false,
  );
  const filtered = createPattern({ ...project, minIslandArea: 3 });
  assert.equal(filtered(...point(1, 1)), false);
  assert.equal(filtered(...point(3, 3)), true);
});
test("preset inspector exposes only meaningful parameter families", () => {
  for (const { id } of PRESETS) {
    assert.equal(supportsParameter(id, "scale"), true);
    assert.equal(supportsParameter(id, "rotation"), true);
  }
  assert.equal(supportsParameter("sunflower", "density"), true);
  assert.equal(supportsParameter("text", "symmetry"), false);
  assert.equal(supportsParameter("waves", "seed"), false);
  assert.equal(supportsParameter("labyrinth", "seed"), true);
  assert.equal(
    supportsParameter(
      { id: "equation", mode: "implicit", expression: "x>0" },
      "apertureWidth",
    ),
    false,
  );
  assert.equal(
    supportsParameter({ id: "equation", expression: "a*cos(k*t)" }, "symmetry"),
    true,
  );
  assert.equal(
    supportsParameter(
      { id: "equation", expression: "a*cos(k*t)", parameters: { k: 5 } },
      "symmetry",
    ),
    false,
  );
  assert.equal(
    supportsParameter({ id: "equation", expression: "a*cos(t)" }, "symmetry"),
    false,
  );
});
test("implicit definitions and equalities describe the same zero level set", () => {
  const masks = [
    "f(x,y) = x*x+y*y-0.42",
    "x*x+y*y = 0.42",
    "x*x+y*y-0.42 = 0",
  ].map((expression) =>
    sample({ id: "equation", mode: "implicit", expression }),
  );
  assert.ok(masks[0].includes("1"));
  assert.equal(masks[0], masks[1]);
  assert.equal(masks[1], masks[2]);
});
