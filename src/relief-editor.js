import { GEOMETRY_DEFAULTS } from "./geometry.js";
import { loadProject } from "./state.js";
import { readArtwork } from "./artwork.js";
import { encodeSTL } from "./exports.js";
import { createRenderer } from "./renderer.js";

const $ = (id) => document.getElementById(id);
const stored = await loadProject();
const project = { ...stored, lightExit: "side" };
const baseNotice =
  stored.lightExit === "rear"
    ? "This insert uses a side-exit carrier. The studio rear-exit project is unchanged."
    : "";
let revision = 0,
  sequence = 0,
  timer,
  worker,
  busy = false,
  model,
  mode = "map",
  lightKey,
  uploadId = 0;
const buttons = ["download", "carrier", "mount", "cap"];
const inputs = [
  "shape",
  "size",
  "min-t",
  "max-t",
  "clearance",
  "invert",
  "quality",
  "placement",
];
const renderer = createRenderer($("mesh"));
renderer.options({ hardware: false });
const sizeKey = () => (project.shape === "square" ? "width" : "diameter");
$("shape").value = project.shape;
$("size").value = String(project[sizeKey()]);
function syncShape() {
  $("size-label").textContent =
    project.shape === "square" ? "Housing width" : "Housing diameter";
}
syncShape();

// Generate a continuous grayscale square and submit it through the photo pathway.
function demo() {
  const width = 192,
    pixels = new Uint8Array(width * width);
  for (let j = 0; j < width; j++)
    for (let i = 0; i < width; i++) {
      const x = ((i + 0.5) / width) * 2 - 1,
        y = 1 - ((j + 0.5) / width) * 2;
      const r = Math.hypot(x, y),
        angle = Math.atan2(y, x);
      const gray =
        0.5 +
        0.29 * Math.cos(24 * r + 2.7 * Math.cos(4 * angle)) +
        0.17 * Math.cos(5 * angle - 8 * r);
      pixels[j * width + i] = Math.round(255 * gray);
    }
  return { width, height: width, pixels };
}
const defaultArt = demo();
let artwork = defaultArt;
const saveKey = "lumaforge:relief:v1";
const housingSignature = JSON.stringify(
  Object.keys(GEOMETRY_DEFAULTS).map((key) => stored[key]),
);
let userCalibrated = false;
function restore() {
  try {
    const raw = localStorage.getItem(saveKey);
    if (!raw || raw.length > 360000) return;
    const state = JSON.parse(raw);
    if (state.version !== 1) return;
    const opts = state.options || {};
    for (const id of ["min-t", "max-t", "clearance", "transmission"]) {
      const n = opts[id],
        input = $(id);
      if (Number.isFinite(n) && n >= +input.min && n <= +input.max)
        input.value = String(n);
    }
    if (+$("min-t").value > +$("max-t").value) {
      $("min-t").value = "0.8";
      $("max-t").value = "2";
    }
    $("quality").value = opts.quality === "fine" ? "fine" : "standard";
    $("invert").checked = opts.invert === true;
    $("placement").value = opts.placement === "panel" ? "panel" : "wall";
    userCalibrated = opts.calibrated === true;
    if (userCalibrated)
      $("calibration-note").textContent =
        "User-entered transmission. Use data from your printed material.";
    if (
      state.housingSignature === housingSignature &&
      ["round", "square"].includes(opts.shape) &&
      Number.isFinite(opts.size) &&
      opts.size >= 60 &&
      opts.size <= 160
    ) {
      project.shape = opts.shape;
      project[sizeKey()] = opts.size;
      $("shape").value = project.shape;
      $("size").value = String(opts.size);
      syncShape();
    }
    const a = state.artwork;
    if (
      a &&
      Number.isInteger(a.width) &&
      Number.isInteger(a.height) &&
      a.width > 0 &&
      a.height > 0 &&
      a.width <= 512 &&
      a.height <= 512 &&
      typeof a.pixels === "string" &&
      a.pixels.length === Math.ceil((a.width * a.height) / 3) * 4 &&
      atob(a.pixels).length === a.width * a.height
    ) {
      artwork = a;
      $("source-name").textContent = String(
        state.name || "Imported image",
      ).slice(0, 256);
      $("source-detail").textContent =
        `${a.width} × ${a.height} grayscale samples`;
    }
  } catch {
    /* Device storage may be disabled or contain an older draft. */
  }
}
function save() {
  if (invalid() || !$("transmission").checkValidity()) return;
  const options = {};
  for (const id of ["min-t", "max-t", "clearance", "transmission", "size"])
    options[id] = +$(id).value;
  Object.assign(options, {
    shape: project.shape,
    quality: $("quality").value,
    invert: $("invert").checked,
    calibrated: userCalibrated,
    placement: $("placement").value,
  });
  try {
    localStorage.setItem(
      saveKey,
      JSON.stringify({
        version: 1,
        options,
        housingSignature,
        artwork: artwork === defaultArt ? null : artwork,
        name: $("source-name").textContent.slice(0, 256),
      }),
    );
  } catch {
    /* The active design and downloads continue when storage is unavailable. */
  }
}
restore();
function drawSource() {
  const c = $("source"),
    scratch = document.createElement("canvas");
  scratch.width = artwork.width;
  scratch.height = artwork.height;
  const ctx = scratch.getContext("2d"),
    im = ctx.createImageData(scratch.width, scratch.height);
  const pixels =
    typeof artwork.pixels === "string"
      ? Uint8Array.from(atob(artwork.pixels), (v) => v.charCodeAt(0))
      : artwork.pixels;
  for (let i = 0; i < pixels.length; i++)
    im.data.set([pixels[i], pixels[i], pixels[i], 255], 4 * i);
  ctx.putImageData(im, 0, 0);
  const dest = c.getContext("2d"),
    scale = Math.min(c.width / scratch.width, c.height / scratch.height);
  const w = scale * scratch.width,
    h = scale * scratch.height;
  dest.fillStyle = "#141611";
  dest.fillRect(0, 0, c.width, c.height);
  dest.drawImage(scratch, (c.width - w) / 2, (c.height - h) / 2, w, h);
}
function status(message, error = false) {
  const node = $("status");
  node.textContent = message;
  node.toggleAttribute("data-error", error);
}
function ready(enabled) {
  for (const id of buttons) $(id).disabled = !enabled;
}
function invalid() {
  for (const id of ["size", "min-t", "max-t", "clearance"])
    if (!$(id).checkValidity())
      return (
        "Enter a valid value for " +
        $(id).closest("label").textContent.trim() +
        "."
      );
  if (+$("min-t").value > +$("max-t").value)
    return "Minimum thickness must be at most the maximum thickness.";
  return "";
}
function sequenceLight() {
  if (!model || mode !== "light") return;
  const transmission = $("transmission").valueAsNumber / 100;
  if (!$("transmission").checkValidity()) {
    status("Enter transmission between 1% and 99%.", true);
    return;
  }
  const key = revision + ":" + transmission;
  if (lightKey === key) return;
  lightKey = key;
  sequence++;
  busy = true;
  $("light").hidden = true;
  $("light-scale").textContent = "Tracing through the insert and carrier…";
  status("Calculating direct wall light…");
  worker.postMessage({ action: "light", revision, sequence, transmission });
}
function drawLight(field) {
  const c = $("light");
  c.width = field.width;
  c.height = field.height;
  const ctx = c.getContext("2d"),
    im = ctx.createImageData(c.width, c.height);
  // Fixed exposure preserves visible attenuation when comparing material settings.
  const exposure = 18;
  for (let i = 0; i < field.data.length; i++) {
    const linear = 1 - Math.exp(-exposure * Math.max(0, field.data[i]));
    const level = Math.pow(linear, 1 / 2.2);
    im.data.set([255 * level, 222 * level, 171 * level, 255], 4 * i);
  }
  ctx.putImageData(im, 0, 0);
  c.hidden = false;
  $("light-scale").textContent =
    `${Math.round(2 * field.extent)} mm field · ${field.width}² pixels · ${field.samples} source samples · relative peak ${field.peak.toPrecision(3)} · fixed 18× display exposure`;
}
function drawMap() {
  const { width, height, values } = model.sleeve.thicknessGrid;
  const c = $("map");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d"),
    im = ctx.createImageData(width, height);
  const lo = +$("min-t").value,
    hi = +$("max-t").value;
  const stops = [
    [255, 232, 173],
    [175, 135, 75],
    [51, 46, 39],
  ];
  for (let i = 0; i < values.length; i++) {
    const v = Math.max(0, Math.min(1, (values[i] - lo) / (hi - lo || 1))) * 2;
    const j = Math.min(1, Math.floor(v)),
      mix = v - j;
    const rgb = stops[j].map((n, k) => n * (1 - mix) + stops[j + 1][k] * mix);
    im.data.set([...rgb, 255], 4 * i);
  }
  ctx.putImageData(im, 0, 0);
  $("legend-thin").textContent = lo.toFixed(2) + " mm";
  $("legend-thick").textContent = hi.toFixed(2) + " mm";
}
function built(data) {
  model = data;
  ready(true);
  drawMap();
  const { outerWidth, height } = data.sleeve.stats;
  $("width-result").textContent = outerWidth.toFixed(1) + " mm";
  $("height-result").textContent = height.toFixed(1) + " mm";
  $("triangles").textContent = (
    data.sleeve.mesh.indices.length / 3
  ).toLocaleString();
  $("warnings").textContent = [baseNotice, ...data.sleeve.warnings]
    .filter(Boolean)
    .join(" ");
  renderer.update({
    view: "model",
    geometry: {
      components: [data.sleeve.mesh],
      hardware: [],
      source: [0, 0, project.emitterZ],
    },
    project: { ...project, finish: "Ivory", material: "Ivory", led: false },
  });
  $("sampling").textContent =
    `${data.sleeve.stats.radialSamples} angular × ${data.sleeve.stats.axialSamples} axial samples` +
    (data.fine
      ? ` · maximum perimeter pitch ${data.fine.maximumArcSpacing.toFixed(2)} mm${data.fine.radialCapped ? " (sample cap reached)" : ""}`
      : "");
  status("Sleeve and matching carrier ready.");
  sequenceLight();
}
function startWorker() {
  const w = new Worker(new URL("./relief.worker.js", import.meta.url), {
    type: "module",
  });
  w.onmessage = ({ data }) => {
    if (
      data.revision !== revision ||
      (data.sequence !== undefined && data.sequence !== sequence)
    )
      return;
    busy = false;
    if (data.action === "error") {
      status(data.message, true);
      if (data.sequence !== undefined) {
        lightKey = undefined;
        $("light-scale").textContent = data.message;
      }
      return;
    }
    if (data.action === "built") built(data);
    if (data.action === "light") {
      drawLight(data.field);
      status("Direct-light estimate ready.");
    }
  };
  w.onerror = () => {
    busy = false;
    ready(false);
    model = null;
    status("The generation worker stopped. Change a setting to retry.", true);
    w.terminate();
    worker = null;
  };
  return w;
}
function regenerate() {
  clearTimeout(timer);
  revision++;
  sequence++;
  lightKey = undefined;
  model = null;
  ready(false);
  $("light").hidden = true;
  $("warnings").textContent = "";
  const error = invalid();
  if (busy) {
    worker?.terminate();
    worker = null;
    busy = false;
  }
  if (error) {
    status(error, true);
    return;
  }
  project[sizeKey()] = +$("size").value;
  save();
  $("placement-note").textContent =
    $("placement").value === "panel"
      ? "Fits the whole image upright in the upper carrier window."
      : "Samples the image in wall coordinates. The central housing covers part of the image.";
  status("Generating printable sleeve and carrier…");
  timer = setTimeout(() => {
    worker ??= startWorker();
    busy = true;
    worker.postMessage({
      action: "build",
      revision,
      project,
      quality: $("quality").value,
      options: {
        artwork,
        placement: $("placement").value,
        minThickness: +$("min-t").value,
        maxThickness: +$("max-t").value,
        clearance: +$("clearance").value,
        invert: $("invert").checked,
      },
    });
  }, 90);
}
for (const id of inputs)
  $(id).addEventListener("input", () => {
    if (id === "shape") {
      project.shape = $("shape").value;
      $("size").value = String(project[sizeKey()]);
      syncShape();
    }
    regenerate();
  });
$("transmission").addEventListener("input", () => {
  userCalibrated = true;
  save();
  $("calibration-note").textContent =
    "User-entered transmission. Use data from your printed material.";
  lightKey = undefined;
  sequence++;
  $("light").hidden = true;
  sequenceLight();
});
const captions = {
  map: "The horizontal axis follows the sleeve around one full turn. Light tones indicate thinner material.",
  mesh: "The printable insert, in assembly coordinates. Drag to orbit; pinch or scroll to zoom.",
  light:
    "Estimated direct light through both sleeve surfaces, carrier ribs, mount and hardware. Scattering and reflections require a measured material model.",
};
for (const b of document.querySelectorAll("[data-view]"))
  b.onclick = () => {
    mode = b.dataset.view;
    for (const tab of document.querySelectorAll("[data-view]"))
      tab.setAttribute("aria-pressed", String(tab === b));
    for (const view of ["map", "mesh", "light"])
      $(view + "-view").hidden = view !== mode;
    $("caption").textContent = captions[mode];
    if (mode === "light") {
      $("calibration").open = true;
      sequenceLight();
    }
  };
$("camera").onclick = () => renderer.reset();
$("upload").onclick = () => $("file").click();
$("file").onchange = async () => {
  const file = $("file").files[0];
  if (!file) return;
  const task = ++uploadId;
  try {
    if (
      /\.svg$/i.test(file.name) ||
      !["", "image/png", "image/jpeg"].includes(file.type)
    )
      throw Error("Choose a PNG or JPEG image.");
    const data = await readArtwork(file, 512);
    if (task !== uploadId) return;
    artwork = data;
    $("placement").value = "panel";
    $("source-name").textContent = file.name;
    $("source-detail").textContent =
      `${data.width} × ${data.height} grayscale samples`;
    drawSource();
    regenerate();
  } catch (e) {
    if (task === uploadId) status(e.message, true);
  }
  $("file").value = "";
};
$("demo").onclick = () => {
  uploadId++;
  artwork = defaultArt;
  $("placement").value = "wall";
  $("source-name").textContent = "Contour study";
  $("source-detail").textContent = "Procedural grayscale";
  drawSource();
  regenerate();
};
function download(key) {
  if (!model) return;
  const mesh = key === "sleeve" ? model.sleeve.mesh : model[key];
  const url = URL.createObjectURL(
    new Blob([encodeSTL(mesh)], { type: "application/octet-stream" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "lumaforge-" + project.shape + "-" + key + ".stl";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
for (const [id, key] of [
  ["download", "sleeve"],
  ["carrier", "carrier"],
  ["mount", "mount"],
  ["cap", "cap"],
])
  $(id).onclick = () => download(key);
drawSource();
regenerate();
