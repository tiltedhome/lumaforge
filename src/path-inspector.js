// Slice the same indexed surfaces used by the optical solver. Section
// coordinates (r,z) are signed radial distance and distance out from the wall.
const EPS = 1e-7;

function sliceMesh(mesh, source, ux, uy) {
  const p = mesh.positions,
    f = mesh.indices;
  const count = p.length / 3;
  const r = new Float64Array(count),
    w = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const x = p[3 * i] - source[0],
      y = p[3 * i + 1] - source[1];
    r[i] = ux * x + uy * y;
    w[i] = ux * y - uy * x;
  }
  const segments = [];
  function onEdge(i, j) {
    const t = w[i] / (w[i] - w[j]);
    return [
      r[i] + t * (r[j] - r[i]),
      p[3 * i + 2] + t * (p[3 * j + 2] - p[3 * i + 2]),
    ];
  }
  for (let k = 0; k < f.length; k += 3) {
    const a = f[k],
      b = f[k + 1],
      c = f[k + 2],
      left = w[a] < 0,
      middle = w[b] < 0,
      right = w[c] < 0;
    if (left === middle && middle === right) continue;
    const first = left !== middle ? onEdge(a, b) : onEdge(b, c);
    const last = right !== left ? onEdge(c, a) : onEdge(b, c);
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) > EPS) {
      segments.push([first[0], first[1], last[0], last[1]]);
    }
  }
  return segments;
}

// A clipped line segment subtends a continuous interval of wall coordinates
// as seen from the emitter. Union those intervals to find whole clear windows.
function clearWindows(parts, height, extent) {
  const opaque = [];
  for (const part of parts)
    for (const [r0, z0, r1, z1] of part.segments) {
      const dz = z1 - z0;
      if (Math.max(z0, z1) < 0 || Math.min(z0, z1) >= height - EPS) continue;
      let a = 0,
        b = 1;
      if (Math.abs(dz) > EPS) {
        const t0 = -z0 / dz,
          t1 = (height - EPS - z0) / dz;
        a = Math.max(0, Math.min(t0, t1));
        b = Math.min(1, Math.max(t0, t1));
      }
      if (a > b) continue;
      const project = (t) =>
        (height * (r0 + t * (r1 - r0))) / (height - z0 - t * dz);
      const x = project(a),
        y = project(b);
      const lo = Math.max(-extent, Math.min(x, y)),
        hi = Math.min(extent, Math.max(x, y));
      if (hi >= lo) opaque.push([lo, hi]);
    }
  opaque.sort((a, b) => a[0] - b[0]);
  const gaps = [];
  let end = -extent;
  for (const [a, b] of opaque) {
    if (a > end + EPS) gaps.push([end, a]);
    end = Math.max(end, b);
  }
  if (end < extent - EPS) gaps.push([end, extent]);
  return gaps;
}

function firstHit(parts, height, wallR) {
  let best = Infinity,
    hit = null;
  for (const part of parts)
    for (const [a, z, b, h] of part.segments) {
      const dr = b - a,
        dz = h - z,
        det = wallR * dz + height * dr;
      if (Math.abs(det) < EPS) continue;
      const t = (a * dz - (z - height) * dr) / det;
      const u = (a * -height - (z - height) * wallR) / det;
      if (t <= 1e-6 || t > 1 + EPS || u < -EPS || u > 1 + EPS || t >= best)
        continue;
      best = t;
      hit = { part: part.name, r: t * wallR, z: height * (1 - t) };
    }
  return hit;
}

function preferredAzimuth(geometry, image) {
  if (!image?.visibility) return 17.35;
  const bins = Array.from({ length: 90 }, () => ({
    weight: 0,
    best: -1,
    angle: 0,
  }));
  let projectedRadius = 0;
  const housing = geometry.housing.positions;
  for (let i = 0; i < housing.length; i += 3)
    projectedRadius = Math.max(
      projectedRadius,
      Math.abs(housing[i] - geometry.source[0]),
      Math.abs(housing[i + 1] - geometry.source[1]),
    );
  // Wall irradiance identifies a promising section; actual rays are verified
  // from the intersection contours. No wall-image samples are drawn as rays.
  const stride = Math.max(1, Math.floor(image.width / 220));
  for (let y = 0; y < image.height; y += stride)
    for (let x = 0; x < image.width; x += stride) {
      const v = image.visibility[y * image.width + x];
      if (v <= 0) continue;
      const wx =
        image.extent * ((2 * (x + 0.5)) / image.width - 1) - geometry.source[0];
      const wy =
        image.extent * (1 - (2 * (y + 0.5)) / image.height) -
        geometry.source[1];
      const radius = Math.hypot(wx, wy);
      if (radius <= projectedRadius + 1) continue;
      const angle = (Math.atan2(wy, wx) + Math.PI) % Math.PI;
      const bin =
        bins[
          Math.min(bins.length - 1, Math.floor((angle * bins.length) / Math.PI))
        ];
      bin.weight += v;
      if (v > bin.best) {
        bin.best = v;
        bin.angle = angle;
      }
    }
  const best = bins.reduce((a, b) => (a.weight >= b.weight ? a : b));
  return best.weight ? (best.angle * 180) / Math.PI : 17.35;
}

export function inspectLightPaths(geometry, illumination, options = {}) {
  const auto = !Number.isFinite(options.angleDegrees);
  const requested = auto
    ? preferredAzimuth(geometry, illumination)
    : options.angleDegrees;
  // Infinitesimal positive-side convention when a slider angle coincides
  // exactly with a radial mesh seam or the planar face of a component.
  const angle =
    (((((requested % 180) + 180) % 180) + 0.000001) * Math.PI) / 180;
  const ux = Math.cos(angle),
    uy = Math.sin(angle),
    height = geometry.source[2];
  const parts = [...geometry.components, ...(geometry.hardware || [])].map(
    (mesh, index) => ({
      name: mesh.name,
      hardware: index >= geometry.components.length,
      segments: sliceMesh(mesh, geometry.source, ux, uy),
    }),
  );
  const shell =
    parts[geometry.components.indexOf(geometry.housing)] || parts[0];
  let minR = 0,
    maxR = 0,
    rearZ = Infinity,
    frontZ = 0;
  for (const [a, z, b, h] of shell.segments) {
    minR = Math.min(minR, a, b);
    maxR = Math.max(maxR, a, b);
    rearZ = Math.min(rearZ, z, h);
    frontZ = Math.max(frontZ, z, h);
  }
  const field = illumination?.extent || geometry.mask.wallRadius * 1.5;
  // Clip to the square wall image's true extent along this section.
  const extent = field / Math.max(Math.abs(ux), Math.abs(uy));
  const windows =
    options.lightOn === false ? [] : clearWindows(parts, height, extent);
  const candidates = [];
  for (const [a, b] of windows) {
    for (const [lo, hi] of [
      [a, Math.min(b, minR)],
      [Math.max(a, maxR), b],
    ]) {
      if (hi - lo > 1e-4) candidates.push({ lo, hi, width: hi - lo });
    }
  }
  candidates.sort((a, b) => b.width - a.width);
  const rays = [];
  for (const { lo, hi, width } of candidates.slice(0, 6)) {
    // Multiple paths are useful for a single large open slot.
    for (const f of width > 5 ? [0.25, 0.75] : [0.5]) {
      const wallR = lo + (hi - lo) * f;
      if (firstHit(parts, height, wallR)) continue;
      const sideR = wallR < 0 ? minR : maxR,
        sideZ = height * (1 - sideR / wallR);
      const side = sideZ >= rearZ - EPS && sideZ <= frontZ + EPS;
      const z = side ? sideZ : rearZ;
      rays.push({
        wallR,
        exitFace: side ? "Sidewall" : "Rear",
        exitR: wallR * (1 - z / height),
        exitZ: z,
      });
    }
  }
  const blocked = [];
  for (const wallR of options.lightOn === false
    ? []
    : [0.65 * maxR, -0.65 * Math.abs(minR), 1.2 * maxR, 0]) {
    const hit = firstHit(parts, height, wallR);
    if (hit) blocked.push({ wallR, ...hit });
  }
  return {
    angleDegrees: (angle * 180) / Math.PI,
    ux,
    uy,
    source: geometry.source,
    height,
    parts,
    shellName: shell.name,
    minR,
    maxR,
    rearZ,
    frontZ,
    extent,
    rays,
    blocked,
  };
}

const svgNS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs, txt) {
  const node = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(attrs))
    node.setAttribute(name, String(value));
  if (txt !== undefined) node.textContent = txt;
  return node;
}
function html(tag, className, txt) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (txt !== undefined) e.textContent = txt;
  return e;
}
function color(part) {
  if (part.hardware) return "#85b7ad";
  if (/mount/i.test(part.name)) return "#829293";
  return "#b2b2a8";
}

// Reassemble closed slice loops for even-odd fill. Unclosed chains retain their
// true outlines without inventing a chord through a gap.
function outlines(segments) {
  const ends = new Map();
  const key = (a, b) => Math.round(a * 1e5) + "," + Math.round(b * 1e5);
  const ids = segments.map(([a, b, c, d], i) => {
    const keys = [key(a, b), key(c, d)];
    for (const k of keys) {
      if (!ends.has(k)) ends.set(k, []);
      ends.get(k).push(i);
    }
    return keys;
  });
  const used = new Uint8Array(segments.length),
    chains = [];
  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    const first = ids[i][0];
    let index = i,
      from = first;
    const points = [];
    while (index !== undefined && !used[index]) {
      used[index] = 1;
      const rev = ids[index][1] === from,
        s = segments[index],
        to = ids[index][rev ? 0 : 1];
      points.push(rev ? [s[2], s[3]] : [s[0], s[1]]);
      if (to === first) {
        chains.push({ points, closed: true });
        break;
      }
      const next = ends.get(to)?.find((j) => !used[j]);
      if (next === undefined) {
        points.push(rev ? [s[0], s[1]] : [s[2], s[3]]);
        chains.push({ points, closed: false });
        break;
      }
      index = next;
      from = to;
    }
  }
  return chains;
}

function drawSection(data, mode, lightOn) {
  const fig = svgEl("svg", {
    viewBox: "0 0 350 310",
    role: "img",
    "aria-label": "Wall-mounted lamp optical cross-section",
    class: "lp-svg",
  });
  const span = Math.max(
    1,
    Math.abs(data.minR),
    data.maxR,
    ...data.rays.map((r) => Math.abs(r.wallR)),
  );
  const scale = Math.min(122 / span, 115 / Math.max(data.frontZ, 1));
  const wall = 92,
    mid = 150,
    point = (r, z) => [wall + z * scale, mid - r * scale];
  const line = (x1, y1, x2, y2, attrs) =>
    fig.append(svgEl("line", { x1, y1, x2, y2, ...attrs }));
  const text = (x, y, value, attrs = {}) =>
    fig.append(svgEl("text", { x, y, ...attrs }, value));
  fig.append(
    svgEl("rect", {
      x: wall - 12,
      y: 12,
      width: 12,
      height: 272,
      fill: "#323630",
    }),
  );
  for (let y = 16; y < 280; y += 8)
    line(wall - 11, y + 4, wall - 1, y - 2, {
      stroke: "#62665b",
      "stroke-width": 1,
    });
  line(wall, 12, wall, 284, { stroke: "#aeb2a4", "stroke-width": 1.4 });
  text(wall - 18, 150, "Mounting wall", {
    "text-anchor": "middle",
    transform: "rotate(-90 " + (wall - 18) + " 150)",
  });
  const solids = svgEl("g", {});
  fig.append(solids);
  for (const part of data.parts) {
    const paths = { closed: "", open: "" };
    for (const chain of outlines(part.segments)) {
      const v = chain.points.map(([r, z]) => {
        const [x, y] = point(r, z);
        return x.toFixed(3) + "," + y.toFixed(3);
      });
      paths[chain.closed ? "closed" : "open"] +=
        "M" + v.join("L") + (chain.closed ? "Z" : "");
    }
    for (const kind of ["closed", "open"])
      if (paths[kind])
        solids.append(
          svgEl("path", {
            d: paths[kind],
            "vector-effect": "non-scaling-stroke",
            stroke: color(part),
            "stroke-width": 0.85,
            "fill-rule": "evenodd",
            fill: kind === "closed" ? color(part) : "none",
            "fill-opacity": part.hardware ? 0.5 : 0.62,
          }),
        );
  }
  const paths = svgEl("g", {});
  fig.append(paths);
  const [sx, sy] = point(0, data.height);
  for (const ray of data.rays) {
    const [tx, ty] = point(ray.wallR, 0);
    paths.append(
      svgEl("line", {
        x1: sx,
        y1: sy,
        x2: tx,
        y2: ty,
        stroke: "#f1bf66",
        "stroke-width": 1.2,
        "stroke-opacity": 0.85,
        "vector-effect": "non-scaling-stroke",
      }),
    );
    fig.append(svgEl("circle", { cx: tx, cy: ty, r: 2, fill: "#f1bf66" }));
  }
  const blocked = data.blocked[0];
  if (blocked) {
    const [tx, ty] = point(blocked.r, blocked.z);
    line(sx, sy, tx, ty, {
      stroke: "#e98576",
      "stroke-width": 1.7,
      "stroke-dasharray": "3 2",
    });
    line(tx - 2, ty - 2, tx + 2, ty + 2, {
      stroke: "#e98576",
      "stroke-width": 1.5,
    });
    line(tx - 2, ty + 2, tx + 2, ty - 2, {
      stroke: "#e98576",
      "stroke-width": 1.5,
    });
  }
  fig.append(
    svgEl("circle", {
      cx: sx,
      cy: sy,
      r: 3.2,
      fill: lightOn ? "#ffe09a" : "#788077",
      stroke: "#232520",
      "stroke-width": 0.8,
    }),
  );

  function callout(r, z, x, y, label) {
    const [ax, ay] = point(r, z);
    fig.append(
      svgEl("path", {
        d: "M" + ax + " " + ay + "L" + (x - 14) + " " + y + "H" + (x - 4),
        fill: "none",
        stroke: "#858b7e",
        "stroke-width": 0.85,
      }),
    );
    text(x, y + 4, label);
  }
  callout(
    0,
    data.height,
    207,
    146,
    lightOn ? "LED emitting face" : "LED switched off",
  );
  const top = data.rays.reduce(
    (b, r) => (!b || r.exitR > b.exitR ? r : b),
    null,
  );
  if (top) {
    callout(top.exitR, top.exitZ, 207, 36, top.exitFace + " opening · 4×");
    const [ax, ay] = point(top.exitR, top.exitZ),
      w = 122,
      h = 60;
    fig.append(
      svgEl("rect", {
        x: 207,
        y: 47,
        width: w,
        height: h,
        fill: "#292c27",
        stroke: "#555a50",
        rx: 3,
      }),
    );
    const lens = svgEl("svg", {
      x: 207,
      y: 47,
      width: w,
      height: h,
      overflow: "hidden",
      viewBox: [ax - w / 8, ay - h / 8, w / 4, h / 4].join(" "),
      "aria-hidden": "true",
    });
    lens.append(solids.cloneNode(true), paths.cloneNode(true));
    fig.append(lens);
  }
  const shell = data.parts.find((p) => p.name === data.shellName);
  const rear = shell.segments
    .filter(
      (s) => Math.abs(s[1] - data.rearZ) < 0.02 && s[0] < data.minR * 0.32,
    )
    .sort(
      (a, b) =>
        Math.abs(a[0] - data.minR * 0.65) - Math.abs(b[0] - data.minR * 0.65),
    )[0];
  if (rear)
    callout(
      rear[0],
      rear[1],
      207,
      208,
      mode === "side" ? "Opaque rear deck" : "Rear stencil",
    );
  const bar = [1, 2, 5, 10, 20, 50, 100].find((x) => x * scale >= 23) || 100;
  line(200, 260, 200 + bar * scale, 260, {
    stroke: "#a4a99c",
    "stroke-width": 1,
  });
  for (const x of [200, 200 + bar * scale])
    line(x, 257, x, 263, { stroke: "#a4a99c", "stroke-width": 1 });
  text(200, 278, bar + " mm", { class: "lp-dim" });
  return fig;
}

const preferences = new WeakMap();
const cachedSections = new WeakMap();
export function renderPathInspector(container, result, project = {}) {
  if (!document.getElementById("path-inspector-style")) {
    const style = document.createElement("link");
    style.id = "path-inspector-style";
    style.rel = "stylesheet";
    style.href = new URL("./path-inspector.css", import.meta.url).href;
    document.head.append(style);
  }
  container.replaceChildren();
  const root = html("section", "path-inspector");
  root.setAttribute("aria-label", "Light path inspector");
  container.append(root);
  if (!result?.geometry) {
    root.append(
      html("p", "lp-caption", "Waiting for generated lamp geometry."),
    );
    return;
  }
  const { geometry, illumination } = result,
    mode = geometry.mask?.sidewall === false ? "rear" : "side";
  const lightOn = project.led !== false && project.brightness !== 0;
  root.dataset.mode = mode;
  const toolbar = html("div", "lp-toolbar"),
    auto = html("button", "toolbtn", "Auto section");
  auto.type = "button";
  const label = html("label", "lp-slider-label", "Section angle");
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = "179";
  slider.step = "1";
  slider.setAttribute("aria-label", "Cross-section azimuth");
  const degree = html("output", "lp-degree");
  label.append(slider, degree);
  toolbar.append(auto, label);
  const figure = html("div", "lp-figure"),
    legend = html("div", "lp-legend");
  const status = html("p", "lp-caption");
  for (const [klass, text] of [
    ["transmitted", "Transmitted ray"],
    ["blocked", "Blocked ray"],
    ["printed", "Printed section"],
    ["hardware", "Hardware"],
  ]) {
    const item = html("span", ""),
      swatch = html("i", klass);
    item.append(swatch, document.createTextNode(text));
    legend.append(item);
  }
  root.append(toolbar, figure, legend, status);
  let manual = preferences.get(container) ?? null,
    frame;
  let cache = cachedSections.get(geometry);
  if (!cache) {
    cache = new Map();
    cachedSections.set(geometry, cache);
  }
  function update() {
    auto.setAttribute("aria-pressed", String(manual === null));
    const key =
      (manual ?? "auto") + ":" + lightOn + ":" + (illumination?.width ?? 0);
    let data = cache.get(key);
    if (!data) {
      data = inspectLightPaths(geometry, illumination, {
        angleDegrees: manual,
        lightOn,
      });
      if (cache.size >= 4) cache.delete(cache.keys().next().value);
      cache.set(key, data);
    }
    slider.value = String(Math.min(179, Math.round(data.angleDegrees)));
    degree.textContent = data.angleDegrees.toFixed(1) + "°";
    slider.setAttribute(
      "aria-valuetext",
      data.angleDegrees.toFixed(1) + " degrees",
    );
    root.dataset.transmitted = String(data.rays.length);
    figure.replaceChildren(drawSection(data, mode, lightOn));
    const side = data.rays.filter((r) => r.exitFace === "Sidewall").length,
      rear = data.rays.length - side;
    const message = lightOn
      ? data.rays.length
        ? "Traced through " +
          (side && rear
            ? "side and rear openings"
            : side
              ? "sidewall openings"
              : "rear openings") +
          " to the mounting wall."
        : "No center-source ray reaches the visible wall in this section."
      : "The emitter is off.";
    status.textContent =
      message + " The cut uses the generated housing and hardware surfaces.";
  }
  auto.onclick = () => {
    manual = null;
    preferences.delete(container);
    update();
  };
  slider.oninput = () => {
    manual = Number(slider.value);
    preferences.set(container, manual);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  };
  update();
}
