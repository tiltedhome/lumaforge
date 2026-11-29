import { compileExpression } from "./expression.js";

export const PRESETS = [
  ["harmonic-bloom", "Harmonic bloom", "Polar geometry"],
  ["radial-fan", "Radial fan", "Radial geometry"],
  ["rosette", "Aurora rosette", "Radial geometry"],
  ["spirograph", "Spirograph", "Parametric curves"],
  ["orbit", "Orbital resonance", "Celestial geometry"],
  ["moon-phases", "Moon phases", "Celestial geometry"],
  ["sunflower", "Sunflower", "Fibonacci geometry"],
  ["voronoi", "Voronoi cells", "Tessellations"],
  ["flower", "Flower of life", "Sacred geometry"],
  ["branches", "Winter branches", "Fractals"],
  ["labyrinth", "Noise labyrinth", "Organic geometry"],
  ["waves", "Wave interference", "Interference"],
  ["text", "Stencil lettering", "Typography"],
  ["artwork", "Vector emblem", "Custom artwork"],
  ["equation", "Polar equation", "Equations"],
].map(([id, name, family]) => ({ id, name, family }));
export const DEFAULT_PATTERN = Object.freeze({
  id: "harmonic-bloom",
  symmetry: 8,
  complexity: 3,
  density: 0.55,
  scale: 1,
  rotation: 0,
  phase: 0,
  apertureWidth: 0.052,
  seed: 42,
  harmonics: 2,
  curvature: 1,
  randomness: 0.5,
  recursionDepth: 3,
  negativeSpace: 0.5,
  mode: "polar",
  expression: "0.64 + 0.26*cos(k*theta)",
  text: "LUMA",
});
const controlsByPreset = {
  "harmonic-bloom": [
    "symmetry",
    "complexity",
    "density",
    "phase",
    "harmonics",
    "curvature",
  ],
  "radial-fan": ["symmetry", "density", "complexity", "curvature", "phase"],
  rosette: ["symmetry", "phase", "harmonics", "curvature"],
  spirograph: ["symmetry", "phase"],
  orbit: ["symmetry", "phase", "density"],
  "moon-phases": ["phase", "density"],
  sunflower: ["phase", "density"],
  voronoi: ["density", "seed"],
  flower: [],
  branches: ["symmetry", "phase", "randomness", "seed", "recursionDepth"],
  labyrinth: ["complexity", "density", "seed"],
  waves: ["complexity", "density", "phase"],
  text: [],
  artwork: [],
  equation: ["symmetry", "harmonics", "phase", "seed"],
};
// Accept the project pattern as well as the preset ID for expression-specific controls.
export function supportsParameter(pattern, key) {
  const id = typeof pattern === "string" ? pattern : pattern?.id;
  if (!Object.hasOwn(controlsByPreset, id)) return false;
  if (key === "rotation" || key === "scale") return true;
  const eq = id === "equation" && typeof pattern === "object" ? pattern : null;
  const source = eq
    ? String(eq.expression ?? DEFAULT_PATTERN.expression) +
      (eq.mode === "parametric" ? " " + (eq.expressionY || "") : "")
    : "";
  if (key === "apertureWidth" || key === "negativeSpace")
    return (
      id !== "text" &&
      id !== "artwork" &&
      id !== "moon-phases" &&
      !(eq?.mode === "implicit" && /[<>]/.test(source))
    );
  if (!controlsByPreset[id].includes(key)) return false;
  if (eq) {
    const variable = {
      symmetry: "k",
      harmonics: "m",
      phase: "delta",
      seed: "seed",
    }[key];
    if (key === "phase" && /\bphase\b/.test(source)) return true;
    const namedTokens =
      source.replaceAll("δ", "delta").match(/[a-zA-Z][a-zA-Z0-9_]*/g) || [];
    return (
      namedTokens.some((token) => token === variable) &&
      !Object.hasOwn(eq.parameters || {}, variable)
    );
  }
  return true;
}
const tau = 2 * Math.PI;
const bound = (v, min, max, dflt) =>
  Number.isFinite(+v) ? Math.max(min, Math.min(max, +v)) : dflt;
export function randomSequence(seed) {
  let state = (Number(seed) || 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Bin line segments by their inflated bounds so sampling cost is local to the stroke.
function strokeField(segments, width) {
  const n = 32,
    bins = Array.from({ length: n * n }, () => []);
  const index = (v) =>
    Math.min(n - 1, Math.max(0, Math.floor(((v + 1) * n) / 2)));
  for (const [x, y, X, Y] of segments) {
    if (
      ![x, y, X, Y].every(Number.isFinite) ||
      Math.min(x, X) > 1 + width ||
      Math.max(x, X) < -1 - width ||
      Math.min(y, Y) > 1 + width ||
      Math.max(y, Y) < -1 - width
    )
      continue;
    const dx = X - x,
      dy = Y - y;
    const edge = [x, y, dx, dy, dx * dx + dy * dy];
    for (
      let b = index(Math.min(y, Y) - width);
      b <= index(Math.max(y, Y) + width);
      b++
    )
      for (
        let a = index(Math.min(x, X) - width);
        a <= index(Math.max(x, X) + width);
        a++
      )
        bins[b * n + a].push(edge);
  }
  return (x, y) =>
    bins[index(y) * n + index(x)].some(([ax, ay, dx, dy, len]) => {
      const u = len
        ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len))
        : 0;
      return (x - ax - u * dx) ** 2 + (y - ay - u * dy) ** 2 <= width * width;
    });
}
function curve(segments, point, count = 360, start = 0, end = tau) {
  let a = point(start);
  for (let i = 1; i <= count; i++) {
    const b = point(start + ((end - start) * i) / count);
    segments.push([...a, ...b]);
    a = b;
  }
}
const polar = (r, t) => [r * Math.cos(t), r * Math.sin(t)];
const rot = (x, y, t) => [
  x * Math.cos(t) - y * Math.sin(t),
  x * Math.sin(t) + y * Math.cos(t),
];

// 5 by 7 integer stencil source, row-major with the highest bit on the left.
const glyphs = {
  A: "0e11111f111111",
  B: "1e11111e11111e",
  C: "0f10101010100f",
  D: "1e11111111111e",
  E: "1f10101e10101f",
  F: "1f10101e101010",
  G: "0f10101311110f",
  H: "1111111f111111",
  I: "1f04040404041f",
  J: "0702020212120c",
  K: "11121418141211",
  L: "1010101010101f",
  M: "111b1515111111",
  N: "11191915131311",
  O: "0e11111111110e",
  P: "1e11111e101010",
  Q: "0e11111115120d",
  R: "1e11111e141211",
  S: "0f10100e01011e",
  T: "1f040404040404",
  U: "1111111111110e",
  V: "111111110a0a04",
  W: "1111111515150a",
  X: "11110a040a1111",
  Y: "11110a04040404",
  Z: "1f01020408101f",
  0: "0e11131519110e",
  1: "040c040404040e",
  2: "0e11010204081f",
  3: "1e01010e01011e",
  4: "02060a121f0202",
  5: "1f10101e01011e",
  6: "0e10101e11110e",
  7: "1f010204080808",
  8: "0e11110e11110e",
  9: "0e11110f01010e",
  " ": "00000000000000",
  "-": "0000001f000000",
  "!": "04040404040004",
  "?": "0e110102040004",
  ".": "00000000000004",
  "+": "0004041f040400",
};
function lettering(text, radial) {
  const lines = String(text).replaceAll("\r\n", "\n").toUpperCase().split("\n");
  if (lines.length > 4 || lines.some((s) => s.length > 32))
    throw Error("Use up to four lines of 32 characters each.");
  const glyphRows = lines.map((line) =>
    Array.from(line || " ", (c) => {
      if (!Object.hasOwn(glyphs, c))
        throw Error(
          "Use A–Z, digits or simple punctuation. Import other glyphs as outlined SVG.",
        );
      return glyphs[c].match(/../g).map((h) => parseInt(h, 16));
    }),
  );
  const pixel = Math.min(
    0.056,
    1.3 / (Math.max(1, ...lines.map((l) => l.length)) * 6 - 1),
    0.56 / (Math.ceil(lines.length / 2) * 8 - 1),
  );
  return (x, y) => {
    return glyphRows.some((line, i) => {
      const upper = i % 2 === 0;
      const side = upper ? 1 : -1;
      const lane = Math.floor(i / 2) - (Math.ceil(lines.length / 2) - 1) / 2;
      const mid = side * 0.59 + lane * 8 * pixel;
      // Unwrap the upper or lower arc independently to retain both lines.
      const xx = radial ? 0.61 * Math.atan2(x, side * y) : x;
      const yy = radial ? side * Math.hypot(x, y) : y;
      const col = Math.floor(xx / pixel + (line.length * 6 - 1) / 2),
        row = Math.floor((mid - yy) / pixel + 3.5);
      if (
        col < 0 ||
        col >= line.length * 6 ||
        row < 0 ||
        row >= 7 ||
        col % 6 === 5
      )
        return false;
      return Boolean(line[Math.floor(col / 6)][row] & (16 >> (col % 6)));
    });
  };
}
// Prefix sums keep the optional box blur linear in the imported image area.
function thresholdMask(data, w, h, threshold, blur, minArea) {
  const mask = new Uint8Array(w * h);
  const stride = w + 1;
  const sums = new Uint32Array(stride * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data.charCodeAt(y * w + x);
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + row;
    }
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const left = Math.max(0, x - blur),
        right = Math.min(w, x + blur + 1),
        top = Math.max(0, y - blur),
        bottom = Math.min(h, y + blur + 1);
      const sum =
        sums[bottom * stride + right] -
        sums[top * stride + right] -
        sums[bottom * stride + left] +
        sums[top * stride + left];
      mask[y * w + x] = Number(
        sum < threshold * 255 * (right - left) * (bottom - top),
      );
    }
  if (minArea < 2) return mask;
  const seen = new Uint8Array(mask.length),
    queue = new Uint32Array(mask.length);
  for (let seed = 0; seed < mask.length; seed++) {
    if (!mask[seed] || seen[seed]) continue;
    let head = 0,
      tail = 0;
    function visit(i) {
      if (mask[i] && !seen[i]) {
        seen[i] = 1;
        queue[tail++] = i;
      }
    }
    visit(seed);
    while (head < tail) {
      const i = queue[head++];
      if (i % w) visit(i - 1);
      if (i % w < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i + w < mask.length) visit(i + w);
    }
    if (tail < minArea) for (let n = 0; n < tail; n++) mask[queue[n]] = 0;
  }
  return mask;
}
function maskField(asset, threshold, blur, minArea) {
  if (!asset)
    return (x, y) => {
      // Bundled five-point outline in the upper projection sector.
      const dx = x,
        dy = y - 0.55,
        a = Math.atan2(dy, dx) - Math.PI / 2,
        r = Math.hypot(dx, dy);
      return r < 0.03 || Math.abs(r - (0.21 + 0.07 * Math.cos(5 * a))) < 0.035;
    };
  const { width: w, height: h, pixels } = asset;
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    w * h > 262144 ||
    typeof pixels !== "string" ||
    pixels.length !== 4 * Math.ceil((w * h) / 3)
  )
    throw Error("Invalid artwork mask.");
  const data = atob(pixels);
  if (data.length !== w * h) throw Error("Artwork mask size mismatch.");
  const mask = thresholdMask(data, w, h, threshold, blur, minArea);
  const hw = 0.78 * Math.min(1, w / h),
    hh = 0.78 * Math.min(1, h / w);
  return (x, y) => {
    const col = Math.floor((x / hw + 1) * 0.5 * w),
      row = Math.floor((1 - y / hh) * 0.5 * h);
    return (
      col >= 0 && row >= 0 && col < w && row < h && mask[row * w + col] === 1
    );
  };
}
function makeField(p) {
  const segments = [];
  const n = Math.round(bound(p.symmetry, 2, 32, 12));
  const complexity = Math.round(bound(p.complexity, 1, 8, 3));
  const density = bound(p.density, 0.08, 1, 0.55);
  const phase = (bound(p.phase, -360, 360, 0) * Math.PI) / 180;
  const width =
    bound(p.apertureWidth, 0.005, 0.2, 0.052) *
    0.5 *
    (0.6 + 0.8 * bound(p.negativeSpace, 0, 1, 0.5));
  const curvePower = bound(p.curvature, 0.3, 2, 1);
  const rng = randomSequence(p.seed);
  const noise = bound(p.randomness, 0, 1, 0.5);
  const harmonics = Math.round(bound(p.harmonics, 1, 8, 2));
  if (p.id === "moon-phases") {
    const orbitRadius = 0.76,
      moonRadius = 0.16 * Math.sqrt(density / 0.55);
    const disks = Array.from({ length: 8 }, (_, i) => {
      const bearing = (i * tau) / 8,
        cycle = bearing + phase;
      // Orthographic visible hemisphere facing +z. Sun motion from new to
      // full illuminates the right limb first, independently of chart bearing.
      const sx = Math.sin(cycle),
        sz = -Math.cos(cycle);
      return {
        x: orbitRadius * Math.sin(bearing),
        y: orbitRadius * Math.cos(bearing),
        sunX: Math.abs(sx) < 1e-12 ? 0 : sx,
        sunZ: Math.abs(sz) < 1e-12 ? 0 : sz,
      };
    });
    return (x, y) => {
      for (const disk of disks) {
        const dx = x - disk.x,
          dy = y - disk.y;
        const zSquared = moonRadius * moonRadius - dx * dx - dy * dy;
        if (zSquared <= 0) continue;
        return dx * disk.sunX + Math.sqrt(zSquared) * disk.sunZ > 0;
      }
      return false;
    };
  }
  if (p.id === "radial-fan") {
    const rootRadius = 0.45,
      tipRadius = 0.965;
    const rootWidth = Math.min(0.68, (0.2 * width) / 0.026);
    const tipWidth = Math.min(0.9, rootWidth + (0.32 * density) / 0.55);
    return (x, y) => {
      const progress =
        (Math.hypot(x, y) - rootRadius) / (tipRadius - rootRadius);
      if (progress < 0 || progress > 1) return false;
      const sweep = 0.028 * (complexity - 3) * progress;
      const sector = ((Math.atan2(y, x) - phase) * n) / tau - 0.125 - sweep;
      const angularWidth =
        rootWidth + (tipWidth - rootWidth) * progress ** curvePower;
      return Math.abs(sector - Math.round(sector)) <= angularWidth / 2;
    };
  }
  if (p.id === "text") return lettering(p.text, p.textLayout === "radial");
  if (p.id === "artwork")
    return maskField(
      p.artwork,
      bound(p.threshold, 0, 1, 0.5),
      Math.round(bound(p.smoothing, 0, 4, 0)),
      Math.round(bound(p.minIslandArea, 0, 64, 0)),
    );
  if (p.id === "equation") {
    let source = String(p.expression);
    if (p.mode === "implicit") {
      source = source.replace(/^\s*f\(x,\s*y\)\s*=\s*/, "");
      const equality = source.match(/^([^<>=]+)=([^<>=]+)$/);
      if (equality) source = "(" + equality[1] + ")-(" + equality[2] + ")";
    } else {
      source = source.replace(
        /^\s*(?:r\((?:theta|θ)\)|[xy]\(t\)|y)\s*=\s*/,
        "",
      );
    }
    const evaluate = compileExpression(source);
    const ctx = {
      x: 0,
      y: 0,
      t: 0,
      theta: 0,
      r: 0,
      a: 0.3,
      b: 0.2,
      c: 0,
      k: n,
      m: harmonics,
      A: 0.8,
      B: 0.7,
      delta: phase,
      phase,
      seed: p.seed,
    };
    for (const key of ["a", "b", "c", "k", "m", "A", "B", "delta"])
      if (p.parameters && Object.hasOwn(p.parameters, key))
        ctx[key] = bound(p.parameters[key], -100, 100, ctx[key]);
    if (p.mode === "implicit") {
      const predicate = source.includes(">") || source.includes("<");
      return (x, y) => {
        Object.assign(ctx, {
          x,
          y,
          r: Math.hypot(x, y),
          theta: Math.atan2(y, x),
        });
        const v = evaluate(ctx);
        return predicate ? v === 1 : Math.abs(v) <= width;
      };
    }
    if (p.mode === "cartesian")
      curve(
        segments,
        (x) => {
          ctx.x = x;
          return [x, evaluate(ctx)];
        },
        640,
        -1,
        1,
      );
    else if (p.mode === "parametric") {
      const fy = compileExpression(
        String(p.expressionY || "B*sin(3*t)").replace(/^\s*y\(t\)\s*=\s*/, ""),
      );
      curve(
        segments,
        (t) => {
          ctx.t = t;
          return [evaluate(ctx), fy(ctx)];
        },
        720,
      );
    } else
      curve(
        segments,
        (t) => {
          ctx.theta = t;
          ctx.t = t;
          return polar(evaluate(ctx), t);
        },
        720,
      );
  } else if (p.id === "harmonic-bloom") {
    // Swept, overlapping petals open tangentially as their radii grow. Their
    // roots enter the obscured zone and their lobes stay within the outer rim.
    for (let i = 0; i < n; i++)
      curve(
        segments,
        (t) => {
          const u = (1 + Math.cos(t)) * 0.5;
          const r = 0.41 + 0.55 * u ** curvePower;
          const sweep = (0.46 + 0.08 * complexity) * (u - 0.5);
          const side =
            (0.46 + 0.27 * density) * Math.sin(t) * (0.3 + 0.9 * (1 - u));
          const harmonic =
            0.028 * Math.sin(harmonics * t + phase) * Math.sin(t);
          return polar(r, (i * tau) / n + phase + sweep + side + harmonic);
        },
        120,
      );
  } else if (p.id === "rosette") {
    curve(
      segments,
      (t) => {
        const wave = (1 + Math.cos(n * t + phase)) * 0.5;
        return polar(
          0.35 +
            0.57 * wave ** curvePower +
            0.018 * Math.sin(harmonics * n * t + phase),
          t,
        );
      },
      Math.max(384, n * 48),
    );
  } else if (p.id === "spirograph") {
    const a = n - 1;
    curve(
      segments,
      (t) => [
        0.64 * Math.cos(t) + 0.28 * Math.cos(a * t + phase),
        0.64 * Math.sin(t) - 0.28 * Math.sin(a * t + phase),
      ],
      n * 64,
    );
  } else if (p.id === "orbit") {
    for (let i = 0; i < n; i++)
      curve(
        segments,
        (t) =>
          rot(
            0.6 + 0.29 * Math.cos(t),
            (0.14 + 0.05 * density) * Math.sin(t),
            (tau * i) / n + phase,
          ),
        80,
      );
  } else if (p.id === "sunflower") {
    const count = Math.round(80 + 180 * density),
      points = Array.from({ length: count }, (_, i) =>
        polar(
          0.94 * Math.sqrt((i + 0.5) / count),
          i * Math.PI * (3 - Math.sqrt(5)) + phase,
        ),
      );
    for (const [x, y] of points) segments.push([x, y, x, y]);
    return strokeField(segments, Math.max(width, 0.018));
  } else if (p.id === "voronoi") {
    const count = Math.round(14 + 35 * density),
      sites = Array.from({ length: count }, () => [
        2 * rng() - 1,
        2 * rng() - 1,
      ]);
    return (x, y) => {
      let d1 = Infinity,
        d2 = Infinity,
        near,
        second;
      for (const s of sites) {
        const d = (x - s[0]) ** 2 + (y - s[1]) ** 2;
        if (d < d1) {
          d2 = d1;
          second = near;
          d1 = d;
          near = s;
        } else if (d < d2) {
          d2 = d;
          second = s;
        }
      }
      return (
        d2 - d1 <
        2 * width * Math.hypot(near[0] - second[0], near[1] - second[1])
      );
    };
  } else if (p.id === "flower") {
    const spacing = 0.32,
      row = (spacing * Math.sqrt(3)) / 2;
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++) {
        const x = (i + 0.5 * (Math.abs(j) % 2)) * spacing,
          y = j * row;
        if (Math.hypot(x, y) < 0.85)
          curve(
            segments,
            (t) => [x + spacing * Math.cos(t), y + spacing * Math.sin(t)],
            60,
          );
      }
  } else if (p.id === "branches") {
    function branch(x, y, t, length, depth) {
      const [dx, dy] = polar(length, t),
        X = x + dx,
        Y = y + dy;
      segments.push([x, y, X, Y]);
      if (depth > 0)
        for (const sign of [-1, 1])
          branch(
            X,
            Y,
            t + sign * (0.43 + 0.22 * noise * rng()),
            length * 0.64,
            depth - 1,
          );
    }
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n + phase,
        [x, y] = polar(0.32, a);
      branch(x, y, a, 0.29, Math.round(bound(p.recursionDepth, 1, 5, 3)));
    }
  } else if (p.id === "labyrinth" || p.id === "waves") {
    const f = 6 + complexity * 2.5,
      seedOffset = rng() * tau;
    return (x, y) => {
      const a = Math.hypot(x - 0.35, y),
        b = Math.hypot(x + 0.35, y);
      const wave =
        p.id === "waves"
          ? Math.cos(f * a + phase) + Math.cos(f * b - phase)
          : Math.sin(f * x + 2 * Math.sin(f * 0.47 * y) + seedOffset) +
            Math.cos(f * y + 1.7 * Math.cos(f * 0.39 * x + seedOffset));
      return Math.abs(wave) < Math.min(0.8, f * width * (0.6 + 0.6 * density));
    };
  } else throw Error("Unknown pattern preset.");
  return strokeField(segments, width);
}

export function createPattern(config = {}) {
  let layers = 0;
  function compile(input, depth) {
    if (++layers > 12 || depth > 3)
      throw Error("Use up to 12 layers and 3 nested transformations.");
    const p = {
      ...DEFAULT_PATTERN,
      ...input,
      id: input.id || input.preset || DEFAULT_PATTERN.id,
    };
    const fn = makeField(p);
    const kids = (p.layers || []).map((layer) => {
      const op = layer?.operation || "union";
      if (!["union", "intersect", "subtract", "xor"].includes(op))
        throw Error("Unknown layer operation.");
      return [op, compile(layer, depth + 1)];
    });
    const rot = (-bound(p.rotation, -3600, 3600, 0) * Math.PI) / 180,
      cs = Math.cos(rot),
      sn = Math.sin(rot);
    const scale = bound(p.scale, 0.1, 4, 1),
      tx = bound(p.offsetX, -2, 2, 0),
      ty = bound(p.offsetY, -2, 2, 0);
    return (x, y) => {
      const xx = ((x - tx) * cs - (y - ty) * sn) / scale,
        yy = ((x - tx) * sn + (y - ty) * cs) / scale;
      let open = fn(xx, yy);
      for (const [op, child] of kids) {
        const value = child(xx, yy);
        if (op === "subtract") open = open && !value;
        else if (op === "intersect") open = open && value;
        else if (op === "xor") open = open !== value;
        else open = open || value;
      }
      return p.invert ? !open : open;
    };
  }
  const input =
    typeof config === "string"
      ? { id: config }
      : typeof config.pattern === "string"
        ? { ...config, id: config.pattern }
        : config.pattern || config;
  return compile(input, 0);
}
