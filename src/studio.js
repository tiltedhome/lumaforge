import { icon, icons } from "./icons.js";
import { PRESETS, supportsParameter, createPattern } from "./patterns.js";
import { geometryDimensions } from "./geometry.js";
import { lightColor } from "./render-materials.js";
import { createRenderer } from "./renderer.js";
import {
  freshProject,
  loadProject,
  saveProject,
  parseProject,
} from "./state.js";
import { drawPattern, thumbnail } from "./previews.js";
import {
  encodeSTL,
  encodeGLB,
  encode3MF,
  encodeKit,
  encodePatternSVG,
} from "./exports.js";
import { renderPatternEditor } from "./editors.js";
import { renderPathInspector } from "./path-inspector.js";
import { renderOpticalMap } from "./optical-map.js";
import {
  showReachPanel,
  reachSummary,
  materialActions,
  calibrationDialog,
  reliefLink,
} from "./planning-ui.js";

const $ = (s) => document.querySelector(s);
const el = (tag, cls, content) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (content !== undefined) n.textContent = content;
  return n;
};
function btn(label, fn, cls = "toolbtn") {
  const b = el("button", cls, label);
  b.onclick = fn;
  return b;
}
const entry = new URLSearchParams(location.search);
const exampleId = entry.get("example");
const example = ["radial-fan", "moon-phases", "flower"].includes(exampleId);
let inspectOnLoad = entry.get("inspect") === "path";
let project = example ? freshProject() : await loadProject(),
  view = "Projection",
  section = "Pattern",
  precision = false,
  cameraName = "Perspective";
if (example) {
  project.pattern.id = exampleId;
  if (exampleId === "flower") {
    project.apertureDetail = "refined";
    project.emitterZ = 40;
    project.depth = 52;
    project.edgeRelief = true;
  }
}
let revision = 0,
  timer,
  worker,
  result,
  dirty = false,
  toastTimer,
  viewOptions = { hardware: true },
  generationError = "",
  pendingSave = 0;
let comparing = false,
  comparisonRenderer,
  animating = false;
const reachSelection = { radius: null };
let refreshReach;
let refreshSidewall;
const currentGeometry = () =>
  result?.revision === revision ? result.geometry : null;
function openCoupon() {
  calibrationDialog(
    modal("Transmission calibration coupon"),
    project,
    download,
  );
}
const past = [],
  future = [];
const views = ["Projection", "Pattern", "Model", "Manufacturing"];
const featured = ["radial-fan", "moon-phases", "orbit", "harmonic-bloom"];
const preset = (id) => PRESETS.find((x) => x.id === id) || PRESETS[0];
const renderer = createRenderer($("#scene"), {
  onToggle: () => toggleLED(),
  onCameraChange: (name) => {
    cameraName = name;
    $("#caption").textContent = name.toUpperCase();
  },
});
try {
  document.documentElement.classList.toggle(
    "light",
    localStorage.getItem("lumaforge-theme") === "light",
  );
} catch {}
function notify(message) {
  $("#toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 4200);
}
function save() {
  if (example) return;
  const seq = ++pendingSave;
  $("#saved").innerHTML = "<i></i>Saving…";
  saveProject(project)
    .then(() => {
      if (seq === pendingSave) $("#saved").innerHTML = "<i></i>Saved locally";
    })
    .catch(() => {
      $("#saved").textContent = "Storage unavailable";
    });
}
function record() {
  past.push(JSON.stringify(project));
  if (past.length > 60) past.shift();
  future.length = 0;
}
function update(
  patch,
  { pattern = false, rebuild = true, ui = true, remember = true } = {},
) {
  const next = pattern
    ? { ...project, pattern: { ...project.pattern, ...patch } }
    : { ...project, ...patch };
  if (JSON.stringify(next) === JSON.stringify(project)) return;
  try {
    geometryDimensions(next);
    if (pattern || patch.pattern) createPattern(next.pattern);
  } catch (e) {
    notify(e.message);
    syncUI();
    return;
  }
  if (remember) record();
  project = next;
  save();
  if (ui) {
    const opened = [...$("#controls").querySelectorAll("details[open]")].map(
      (d) => d.querySelector("summary")?.textContent,
    );
    syncUI();
    for (const d of $("#controls").querySelectorAll("details"))
      if (opened.includes(d.querySelector("summary")?.textContent))
        d.open = true;
  } else updateHeader();
  if (rebuild) schedule();
  else refreshScene();
  refreshReach?.();
  refreshSidewall?.();
}
function schedule(immediate = false) {
  dirty = true;
  generationError = "";
  $("#light-path").disabled = true;
  $("#stage-error").hidden = true;
  $("#stage").classList.add("loading");
  revision++;
  clearTimeout(timer);
  if (worker?.busy) {
    worker.terminate();
    worker = null;
  }
  timer = setTimeout(
    () => {
      if (!worker) {
        worker = new Worker(
          new URL("./generation.worker.js", import.meta.url),
          { type: "module" },
        );
        worker.onmessage = ({ data }) => {
          if (data.revision !== revision) return;
          worker.busy = !!data.intermediate;
          $("#stage").classList.toggle("loading", !!data.intermediate);
          if (data.error) {
            generationError = data.error;
            showGenerationError(data.error);
            return;
          }
          result = data;
          dirty = !!data.intermediate;
          refreshScene();
          refreshReach?.();
          if (view === "Manufacturing") diagnostics();
          updateHeader();
          if (inspectOnLoad && !dirty) {
            inspectOnLoad = false;
            openLightPath();
          }
        };
        worker.onerror = (e) => {
          generationError = "Generation failed. Change a parameter to retry.";
          $("#stage").classList.remove("loading");
          showGenerationError(generationError);
          worker?.terminate();
          worker = null;
          console.error(e.message);
        };
      }
      worker.busy = true;
      const rect = $("#stage").getBoundingClientRect();
      const pixelDemand =
        Math.min(rect.width, rect.height) *
        Math.min(2, window.devicePixelRatio || 1);
      worker.postMessage({ project, precision, revision, pixelDemand });
    },
    immediate ? 0 : 90,
  );
}
function showGenerationError(message) {
  const alert = $("#stage-error");
  alert.textContent =
    (result ? "Showing the previous preview. " : "Preview unavailable. ") +
    message;
  alert.hidden = false;
}
function refreshScene() {
  if (result && ["Projection", "Model"].includes(view))
    renderer.update({
      geometry: result.geometry,
      illumination: result.illumination,
      project: { ...project, material: project.finish },
      view: view.toLowerCase(),
    });
  if (comparing && view === "Projection" && result)
    comparisonRenderer?.update({
      geometry: result.geometry,
      illumination: result.illumination,
      project: { ...project, material: project.finish },
      view: "model",
    });
  if (view === "Pattern") targetPreview();
}
let targetWorker,
  targetId = 0,
  targetKey = "",
  targetPending = false;
function targetPreview() {
  const canvas = $("#target"),
    box = $("#stage").getBoundingClientRect();
  const width = Math.min(900, Math.round(box.width));
  if (!width || !box.height) return;
  const height = Math.max(1, Math.round((width * box.height) / box.width));
  const key = JSON.stringify([width, height, project.pattern]);
  if (targetKey === key) return;
  targetKey = key;
  const id = ++targetId;
  const fallback = () =>
    drawPattern(canvas, project.pattern, { width, height, fit: 0.83 });
  if (typeof OffscreenCanvas === "undefined") {
    fallback();
    return;
  }
  if (targetPending) {
    targetWorker?.terminate();
    targetWorker = null;
  }
  if (!targetWorker)
    targetWorker = new Worker(new URL("./preview.worker.js", import.meta.url), {
      type: "module",
    });
  targetPending = true;
  canvas.setAttribute("aria-busy", "true");
  targetWorker.onmessage = ({ data }) => {
    if (data.id !== targetId) {
      data.bitmap?.close();
      return;
    }
    targetPending = false;
    canvas.setAttribute("aria-busy", "false");
    if (data.error) {
      fallback();
      return;
    }
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(data.bitmap, 0, 0);
    data.bitmap.close();
  };
  targetWorker.onerror = () => {
    targetPending = false;
    canvas.setAttribute("aria-busy", "false");
    targetWorker.terminate();
    targetWorker = null;
    fallback();
  };
  targetWorker.postMessage({ pattern: project.pattern, width, height, id });
}
function updateExitMode() {
  if (view !== "Projection") return;
  const side = project.lightExit === "side";
  $("#live").replaceChildren(
    el("i"),
    el("span", "", side ? "SIDEWALL EXIT" : "REAR EXIT"),
  );
  $("#live").lastChild.id = "exit-mode";
  $("#legacy-exit").hidden = side;
  $("#light-path").disabled = dirty || !currentGeometry() || !!generationError;
}
function openLightPath() {
  if (dirty || !currentGeometry() || generationError) return;
  const body = modal("Light path");
  renderPathInspector(body, result, project);
}
function updateHeader() {
  updateExitMode();
  $("#project-name").textContent = preset(project.pattern.id).name;
  $("#undo").disabled = !past.length;
  $("#redo").disabled = !future.length;
  $("#dimension").textContent =
    (project.shape === "round"
      ? "Ø " + project.diameter
      : project.width + " □") +
    " × " +
    project.depth +
    " mm";
  $("#light-info").textContent =
    project.temperature +
    " K" +
    (project.lightExit === "rear" ? " · Rear-face exit" : "");
  $("#led").classList.toggle("off", !project.led);
  $("#led").innerHTML = "<i></i>LED " + (project.led ? "on" : "off");
  $("#led").setAttribute("aria-pressed", String(project.led));
}
function toggleLED() {
  update({ led: !project.led }, { rebuild: false, ui: section === "Light" });
}
function chooseView(name) {
  view = name;
  if (view === "Projection" && cameraName === "Side")
    renderer.setCamera("perspective");
  $("#light-path").hidden = view !== "Projection";
  $("#legacy-exit").hidden =
    view !== "Projection" || project.lightExit !== "rear";
  $("#compare").hidden = view !== "Projection";
  $("#compare-scene").hidden = !comparing || view !== "Projection";
  $("#stage").classList.toggle("split", comparing && view === "Projection");
  $("#demo").hidden = view !== "Pattern";
  if (view !== "Pattern") stopDemo();
  $("#views")
    .querySelectorAll("button")
    .forEach((n) => {
      const selected = n.dataset.name === name;
      n.classList.toggle("active", selected);
      n.setAttribute("aria-pressed", String(selected));
    });
  $("#scene").hidden = !["Projection", "Model"].includes(view);
  $("#target").hidden = view !== "Pattern";
  $("#manufacturing").hidden = view !== "Manufacturing";
  $("#camera").hidden = $("#scene").hidden;
  $("#stage-legend").hidden = view === "Manufacturing";
  $("#stage-badges").hidden = view === "Manufacturing";
  $("#quality").hidden = view !== "Projection";
  $("#live").innerHTML =
    "<i></i>" +
    ({
      Projection: "LIVE PREVIEW",
      Pattern: "TARGET MASK",
      Model: "PRINTABLE MESH",
    }[view] || "");
  updateExitMode();
  $("#caption").textContent =
    view === "Pattern"
      ? "WALL COORDINATES"
      : cameraName === "Front"
        ? "FRONT VIEW"
        : cameraName.toUpperCase();
  if (view === "Pattern") selectSection("Pattern");
  else if (view === "Model") selectSection("Housing");
  else if (view === "Manufacturing") selectSection("Print");
  else selectSection(section === "Print" ? "Pattern" : section);
  refreshScene();
  if (view === "Manufacturing") diagnostics();
}
function selectSection(name) {
  section = name;
  const tabs = $("#controls-tabs");
  tabs.replaceChildren();
  for (const s of view === "Manufacturing"
    ? ["Print", "Housing", "Light"]
    : ["Pattern", "Housing", "Light"]) {
    const b = btn(s, () => selectSection(s), section === s ? "active" : "");
    b.setAttribute("aria-pressed", String(section === s));
    tabs.append(b);
  }
  renderControls();
}
function fieldset(parent, title) {
  const group = el("div", "fieldset"),
    h = el("div", "field-section", title.toUpperCase());
  group.append(h);
  parent.append(group);
  return group;
}
function range(
  parent,
  label,
  key,
  min,
  max,
  step,
  unit = "",
  isPattern = false,
  rebuild = true,
) {
  const field = el("div", "field"),
    line = el("div", "field-top"),
    caption = el("label", null, label),
    box = el("span", "number-box"),
    num = el("input"),
    slider = el("input");
  const val = (isPattern ? project.pattern : project)[key] ?? min;
  let dragging = false;
  slider.id = "range-" + key;
  caption.htmlFor = slider.id;
  num.setAttribute("aria-label", label + " value");
  for (const n of [num, slider]) {
    n.min = min;
    n.max = max;
    n.step = step;
    n.value = val;
  }
  num.type = "number";
  slider.type = "range";
  slider.value = val;
  const paint = (v) =>
    slider.style.setProperty(
      "--pct",
      Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100)) + "%",
    );
  paint(val);
  function apply(value, remember = true) {
    if (!Number.isFinite(value) || value < min || value > max) {
      notify(label + " must be between " + min + " and " + max);
      num.value = (isPattern ? project.pattern : project)[key];
      return;
    }
    slider.value = num.value = value;
    paint(value);
    update(
      { [key]: value },
      { pattern: isPattern, rebuild, ui: false, remember },
    );
  }
  slider.oninput = () => {
    apply(+slider.value, !dragging);
    dragging = true;
  };
  slider.onchange = () => {
    apply(+slider.value, !dragging);
    dragging = false;
  };
  num.onchange = () => apply(num.valueAsNumber);
  box.append(num, document.createTextNode(unit));
  line.append(caption, box);
  field.append(line, slider);
  parent.append(field);
}
function select(parent, label, key, values, isPattern = false, rebuild = true) {
  const wrap = el("label", "inline-control", label),
    s = el("select");
  s.setAttribute("aria-label", label);
  for (const item of values) {
    const [v, name] = Array.isArray(item) ? item : [item, item];
    const option = el("option", null, name);
    option.value = v;
    s.append(option);
  }
  s.value = (isPattern ? project.pattern : project)[key];
  s.onchange = () =>
    update({ [key]: s.value }, { pattern: isPattern, rebuild });
  wrap.append(s);
  parent.append(wrap);
}
function toggle(parent, label, checked, fn) {
  const l = el("label", "inline-control", label),
    input = el("input", "toggle");
  input.type = "checkbox";
  input.checked = checked;
  input.onchange = () => fn(input.checked);
  l.append(input);
  parent.append(l);
}
function advanced(parent, title = "Advanced parameters") {
  const d = el("details"),
    s = el("summary", null, title);
  d.append(s);
  parent.append(d);
  return d;
}
function renderControls() {
  refreshReach = null;
  refreshSidewall = null;
  const c = $("#controls");
  c.replaceChildren();
  if (section === "Pattern") {
    const g = fieldset(c, "Active preset"),
      r = el("div", "select-row"),
      p = preset(project.pattern.id),
      name = btn("", gallery, "select-item"),
      img = el("img");
    img.src = thumbnail(p.id, Math.max(0, featured.indexOf(p.id)));
    img.alt = "";
    name.append(img, el("span", null, p.name));
    name.insertAdjacentHTML("beforeend", icon("down"));
    r.append(name);
    const shuffle = btn("", randomize);
    shuffle.innerHTML = icon("shuffle");
    shuffle.title = "Randomize variation";
    shuffle.setAttribute("aria-label", "Randomize variation");
    r.append(shuffle);
    g.append(r);
    const edit = el("div");
    g.append(edit);
    renderPatternEditor(
      edit,
      project,
      (patch) => update(patch, { pattern: true }),
      notify,
    );
    const f = fieldset(c, "Pattern parameters");
    function patternRange(parent, label, key, min, max, step, unit = "") {
      if (supportsParameter(project.pattern, key))
        range(parent, label, key, min, max, step, unit, true);
    }
    const lunar = project.pattern.id === "moon-phases";
    if (lunar) {
      f.append(
        el(
          "p",
          "note",
          "At zero offset and rotation, the cycle starts with a dark new moon at the top and waxes clockwise.",
        ),
      );
      patternRange(f, "Lunar phase offset", "phase", -180, 180, 1, "°");
      patternRange(f, "Moon size", "density", 0.1, 1, 0.01);
    }
    patternRange(f, "Symmetry", "symmetry", 2, 24, 1);
    patternRange(f, "Complexity", "complexity", 1, 8, 1);
    patternRange(f, "Rotation", "rotation", -180, 180, 1, "°");
    patternRange(f, "Aperture width", "apertureWidth", 0.015, 0.18, 0.001);
    const a = advanced(f);
    for (const spec of [
      ["Density", "density", 0.1, 1, 0.01],
      ["Scale", "scale", 0.5, 1.5, 0.01],
      ["Phase", "phase", -180, 180, 1, "°"],
      ["Harmonics", "harmonics", 1, 6, 1],
      ["Curvature", "curvature", 0.4, 2, 0.05],
      ["Randomness", "randomness", 0, 1, 0.01],
      ["Recursion depth", "recursionDepth", 1, 5, 1],
      ["Negative space", "negativeSpace", 0.1, 0.9, 0.01],
      ["Seed", "seed", 1, 99999, 1],
    ])
      if (!lunar || !["phase", "density"].includes(spec[1]))
        patternRange(a, ...spec);
    const l = fieldset(c, "Light source");
    lightSummary(l);
    lightExitControl(l);
  } else if (section === "Housing") {
    const g = fieldset(c, "Enclosure");
    select(g, "Housing shape", "shape", [
      ["round", "Round"],
      ["square", "Square"],
    ]);
    range(
      g,
      project.shape === "round" ? "Diameter" : "Width",
      project.shape === "round" ? "diameter" : "width",
      60,
      160,
      1,
      "mm",
    );
    if (project.shape === "square")
      range(g, "Corner radius", "cornerRadius", 0, 30, 0.5, "mm");
    range(g, "Depth", "depth", 36, 75, 1, "mm");
    range(g, "Wall thickness", "thickness", 1, 4, 0.1, "mm");
    if (project.lightExit === "side") {
      const detail = fieldset(c, "Sidewall pattern");
      select(detail, "Aperture detail", "apertureDetail", [
        ["standard", "Standard"],
        ["refined", "Refined"],
      ]);
      toggle(detail, "Relieve aperture edges", project.edgeRelief, (value) =>
        update({ edgeRelief: value }),
      );
      detail.append(
        el(
          "p",
          "note",
          "Refined samples the actual cuts more closely. Edge relief widens the inside of each cut where space allows, while keeping a printable lip at the outside.",
        ),
      );
      const grow = btn("Make pattern band taller", () =>
        update({ depth: project.depth + 8, emitterZ: project.emitterZ + 8 }),
      );
      const actions = el("div", "aux-actions");
      const hint = el("p", "note");
      actions.append(grow);
      detail.append(actions, hint);
      refreshSidewall = () => {
        const d = geometryDimensions(project);
        grow.disabled = project.depth > 67 || project.emitterZ > 52;
        hint.textContent = `The cut band is ${(d.zOuterMax - d.zOuterMin).toFixed(1)} mm tall. Adding depth and raising the LED together gives the cuts more room at the same outer wall reach. For more room around the perimeter, increase the diameter or width.`;
      };
      refreshSidewall();
    }
    select(
      g,
      "Housing finish",
      "finish",
      ["Graphite", "Chalk", "Brass", "Slate"],
      false,
      false,
    );
    const a = advanced(g, "Hardware and clearances");
    for (const spec of [
      ["Printer clearance", "clearance", 0, 1, 0.05],
      ["Button diameter", "buttonDiameter", 6, 24, 0.5],
      ["Mount diameter", "mountDiameter", 20, 36, 0.5],
      ["Screw bore", "screwDiameter", 2, 6, 0.1],
      ["Cable exit", "cableWidth", 3, 10, 0.1],
      ["Package width", "ledWidth", 1.5, 7, 0.1],
      ["Package height", "ledHeight", 0.2, 2, 0.1],
      ["Substrate diameter", "substrateDiameter", 8, 26, 0.5],
      ["Substrate thickness", "substrateThickness", 0.6, 4, 0.1],
      ["Heatsink diameter", "heatsinkDiameter", 14, 42, 0.5],
      ["Heatsink height", "heatsinkHeight", 2, 12, 0.5],
      ["PCB width", "pcbWidth", 6, 22, 0.5],
      ["PCB length", "pcbLength", 6, 30, 0.5],
      ["PCB thickness", "pcbThickness", 0.6, 3, 0.1],
    ])
      range(a, ...spec, "mm");
    if ("cableAngle" in project)
      range(a, "Cable exit direction", "cableAngle", 0, 359, 1, "°");
    if (view === "Model") {
      const f = fieldset(c, "Model inspection");
      for (const [label, key] of [
        ["Wireframe", "wireframe"],
        ["Transparent shell", "transparent"],
        ["Cross-section", "section"],
        ["Exploded assembly", "exploded"],
        ["Hardware", "hardware"],
      ])
        toggle(f, label, !!viewOptions[key], (v) => {
          viewOptions = { ...viewOptions, [key]: v };
          renderer.options(viewOptions);
        });
      if (result) {
        const a = advanced(f, "Component visibility");
        for (const m of result.geometry.components)
          toggle(a, m.name, viewOptions.visible?.[m.name] !== false, (v) => {
            viewOptions.visible = { ...viewOptions.visible, [m.name]: v };
            renderer.options(viewOptions);
          });
      }
    }
  } else if (section === "Light") {
    const g = fieldset(c, "Single LED");
    lightExitControl(g);
    if (project.lightExit === "side") {
      const row = el("div", "aux-actions");
      row.append(
        btn("Inspect sidewall", () => {
          if (mobileSheet.open) mobileSheet.close();
          chooseView("Model");
          renderer.setCamera("side");
          $("#scene").focus({ preventScroll: true });
          if (matchMedia("(max-width:760px)").matches)
            $("#stage").scrollIntoView({ block: "center" });
        }),
      );
      g.append(row);
    }
    toggle(g, "Emitter enabled", project.led, toggleLED);
    range(g, "Brightness", "brightness", 0.1, 2, 0.05, "×");
    range(
      g,
      "Color temperature",
      "temperature",
      2200,
      6500,
      50,
      "K",
      false,
      false,
    );
    range(g, "Emitting area width", "emitterSize", 0, 3.5, 0.1, "mm");
    range(g, "Emitter height", "emitterZ", 22, 60, 0.5, "mm");
    range(g, "Beam angle (FWHM)", "beamAngle", 60, 175, 1, "°");
    const reach = fieldset(c, "Projection reach & detail");
    if (project.lightExit === "side")
      range(
        reach,
        "Wall radius / housing radius",
        "throwRatio",
        2,
        6,
        0.25,
        "×",
      );
    refreshReach = showReachPanel(
      reach,
      () => project,
      currentGeometry,
      reachSelection,
    );
    const material = fieldset(c, "Filament transmission");
    materialActions(material, openCoupon);
    const w = fieldset(c, "Wall and exposure");
    range(w, "Exposure", "exposure", 0.1, 5, 0.1, "×", false, false);
    range(w, "Ambient light", "ambient", 0.02, 1, 0.01, "", false, false);
    const l = el("label", "inline-control", "Wall color"),
      i = el("input");
    i.type = "color";
    i.value = project.wallColor;
    i.onchange = () => update({ wallColor: i.value }, { rebuild: false });
    l.append(i);
    w.append(l);
  } else {
    const g = fieldset(c, "Print settings");
    select(g, "Material", "material", ["PETG", "PLA", "ASA", "ABS"]);
    select(g, "Print orientation", "printOrientation", [
      ["back", "Wall side down"],
      ["front", "Front side down"],
      ["side", "Side down"],
    ]);
    for (const spec of [
      ["Nozzle diameter", "nozzle", 0.2, 1, 0.05],
      ["Layer height", "layerHeight", 0.08, 0.4, 0.01],
      ["Minimum feature", "minFeature", 0.4, 3, 0.1],
      ["Stencil bridge", "bridgeWidth", 0.8, 3, 0.1],
      ["Build volume per axis", "buildVolume", 80, 350, 5],
    ])
      range(g, ...spec, "mm");
  }
}
function lightExitControl(parent) {
  select(parent, "Light exits", "lightExit", [
    ["side", "Sidewall"],
    ["rear", "Rear face (original)"],
  ]);
  if (project.lightExit === "rear")
    parent.append(
      el(
        "p",
        "note rear-mode-note",
        "This design cuts the rear face. Choose Sidewall to generate openings around the perimeter. Undo restores the rear mask.",
      ),
    );
}
function lightSummary(g) {
  const item = el("div", "source-summary");
  item.innerHTML =
    '<span class="emitter-symbol">' +
    icon("projection") +
    "</span><div><strong>Single LED</strong><small>3535 footprint · 3 W class</small></div>";
  const b = btn("", () => selectSection("Light"), "iconbtn");
  b.innerHTML = icon("chevron");
  b.setAttribute("aria-label", "Edit light source");
  item.append(b);
  g.append(item);
}
function randomize() {
  const buf = new Uint32Array(3);
  crypto.getRandomValues(buf);
  update(
    {
      seed: 1 + (buf[0] % 99999),
      symmetry: 4 + (buf[1] % 15),
      phase: buf[2] % 180,
      rotation: (buf[0] % 181) - 90,
    },
    { pattern: true },
  );
}
function card(id, index) {
  const p = preset(id),
    b = btn(
      "",
      () => {
        update({ id }, { pattern: true });
        if ($("#dialog").open) $("#dialog").close();
      },
      "card" + (project.pattern.id === id ? " selected" : ""),
    );
  const img = el("img", "thumb");
  img.src = thumbnail(id, index);
  img.alt = "";
  b.append(img, el("strong", null, p.name), el("small", null, p.family));
  return b;
}
function cards() {
  const area = $("#cards");
  area.replaceChildren(...featured.map((id, i) => card(id, i)));
}
function modal(title) {
  const d = $("#dialog");
  $("#dialog-title").textContent = title;
  const body = $("#dialog-body");
  body.replaceChildren();
  if (!d.open) d.showModal();
  return body;
}
function gallery() {
  const container = modal("Pattern library"),
    search = el("input", "search"),
    grid = el("div", "gallery");
  search.type = "search";
  search.placeholder = "Search patterns or families";
  search.setAttribute("aria-label", search.placeholder);
  container.append(search, grid);
  const filter = () =>
    grid.replaceChildren(
      ...PRESETS.filter((p) =>
        (p.name + " " + p.family)
          .toLowerCase()
          .includes(search.value.toLowerCase()),
      ).map((p, i) => card(p.id, i)),
    );
  search.oninput = filter;
  filter();
  const actions = el("div", "aux-actions");
  container.insertBefore(actions, grid);
  actions.append(
    btn("Explore variations", variations),
    btn("Saved presets", savedPresets),
  );
}
function variations() {
  const container = modal("Pattern variations"),
    grid = el("div", "gallery");
  container.append(btn("Generate variations", variations), grid);
  for (let i = 0; i < 6; i++) {
    const v = crypto.getRandomValues(new Uint32Array(4)),
      patch = {
        ...project.pattern,
        seed: v[0] % 99999,
        symmetry: 4 + (v[1] % 13),
        phase: v[2] % 180,
        rotation: (v[3] % 120) - 60,
      };
    const c = el("canvas", "thumb");
    drawPattern(c, patch, { width: 240, height: 128 });
    const b = btn(
      "",
      () => {
        update(patch, { pattern: true });
        $("#dialog").close();
      },
      "card",
    );
    b.append(
      c,
      el("strong", null, "Variation " + (i + 1)),
      el("small", null, "Seed " + patch.seed),
    );
    grid.append(b);
  }
}
function savedPresets() {
  const container = modal("Saved presets"),
    store = "lumaforge-presets";
  let saved = [];
  try {
    saved = JSON.parse(localStorage.getItem(store) || "[]");
    if (!Array.isArray(saved)) saved = [];
  } catch {}
  const row = el("div", "preset-save"),
    name = el("input");
  name.type = "text";
  name.placeholder = "Preset name";
  name.maxLength = 64;
  name.setAttribute("aria-label", "Preset name");
  row.append(
    name,
    btn("Save current", () => {
      if (!name.value.trim()) {
        name.focus();
        return;
      }
      try {
        localStorage.setItem(
          store,
          JSON.stringify([
            ...saved.slice(-19),
            { name: name.value.trim(), pattern: project.pattern },
          ]),
        );
        savedPresets();
      } catch {
        notify("Preset storage is full. Export the project as JSON.");
      }
    }),
  );
  container.append(row);
  if (!saved.length)
    container.append(
      el(
        "p",
        "note",
        "Save the current pattern and its layers for use in another project.",
      ),
    );
  for (const [index, item] of saved.entries()) {
    const r = el("div", "preset-save");
    r.append(
      btn(item.name, () => {
        update({ pattern: structuredClone(item.pattern) });
        $("#dialog").close();
      }),
      btn("Remove", () => {
        saved.splice(index, 1);
        localStorage.setItem(store, JSON.stringify(saved));
        savedPresets();
      }),
    );
    container.append(r);
  }
}
function stopDemo() {
  animating = false;
  $("#target").classList.remove("animated-target");
  $("#demo").textContent = "Animate";
  $("#demo").setAttribute("aria-pressed", "false");
}
$("#demo").onclick = () => {
  if (animating) {
    stopDemo();
    return;
  }
  animating = true;
  $("#target").classList.add("animated-target");
  $("#demo").textContent = "Pause";
  $("#demo").setAttribute("aria-pressed", "true");
};
$("#compare").onclick = () => {
  comparing = !comparing;
  if (comparing && !comparisonRenderer) {
    comparisonRenderer = createRenderer($("#compare-scene"));
    comparisonRenderer.options({ exploded: true });
  }
  $("#compare").setAttribute("aria-pressed", String(comparing));
  $("#compare-scene").hidden = !comparing;
  $("#stage").classList.toggle("split", comparing);
  refreshScene();
};
function diagnostics() {
  const box = $("#manufacturing");
  box.replaceChildren();
  box.append(el("h2", null, "Manufacturing review"));
  if (!result) {
    box.append(el("p", "note", "Generating print geometry…"));
    materialActions(box, openCoupon);
    return;
  }
  const r = result.report,
    metrics = el("div", "metrics");
  for (const [label, value] of [
    ["Solid volume", r.volumeCm3.toFixed(1) + " cm³"],
    ["Solid mass", r.massG.toFixed(1) + " g"],
    ["Extrusion time", Math.round(r.minutes) + " min"],
  ]) {
    const b = el("div", "metric");
    b.append(el("small", null, label), el("strong", null, value));
    metrics.append(b);
  }
  box.append(
    metrics,
    el(
      "p",
      "note",
      `Estimates use solid ${project.material} at ${r.assumptions.densityGcm3} g/cm³ and 45 mm/s. Slicer travel, supports and infill change the result.`,
    ),
  );
  if (result.revision === revision) reachSummary(box, project, result.geometry);
  materialActions(box, openCoupon);
  const map = el("div");
  box.append(map);
  renderOpticalMap(map, result);
  for (const check of r.checks) {
    const row = el("div", "check " + check.status);
    row.append(
      el("b", null, check.status.toUpperCase()),
      document.createTextNode(check.label),
      el("p", null, check.detail),
    );
    box.append(row);
  }
}
function download(bytes, name, type) {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type }),
    url = URL.createObjectURL(blob),
    a = el("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function action(body, label, detail, fn) {
  const b = btn(
    "",
    async () => {
      try {
        await fn();
      } catch (e) {
        notify(e.message);
      }
    },
    "dialog-action",
  );
  b.append(el("strong", null, label), el("small", null, detail));
  body.append(b);
}
function slug() {
  return "lumaforge-" + project.pattern.id;
}
function jsonExport() {
  download(
    JSON.stringify(project, null, 2),
    slug() + ".json",
    "application/json",
  );
}
function exportDialog() {
  const body = modal("Export design");
  const make = (label, ext, fn, type = "application/octet-stream") =>
    action(body, label, ext.toUpperCase(), () => {
      if (dirty || !result)
        throw Error(
          generationError ||
            "Geometry is updating. Try again when the preview is ready.",
        );
      download(
        fn(),
        slug() + "-" + label.toLowerCase().split(" ").join("-") + "." + ext,
        type,
      );
    });
  make("Housing STL", "stl", () => encodeSTL(result.geometry.housing));
  make("Wall mount STL", "stl", () => encodeSTL(result.geometry.mount));
  make("Front cap STL", "stl", () => encodeSTL(result.geometry.cap));
  make("Assembly STL", "stl", () => encodeSTL(result.geometry.components));
  make("Assembly 3MF", "3mf", () => encode3MF(result.geometry.components));
  make("Visualization GLB", "glb", () => encodeGLB(result.geometry.components));
  make("Print kit ZIP", "zip", () => encodeKit(result.geometry, project));
  action(body, "Target mask SVG", "SVG", () =>
    download(
      encodePatternSVG(createPattern(project.pattern)),
      slug() + "-target.svg",
      "image/svg+xml",
    ),
  );
  action(body, "Target mask PNG", "PNG", async () => {
    const c = el("canvas");
    drawPattern(c, project.pattern, {
      grid: false,
      width: 768,
      height: 768,
      fit: 1,
      background: "#ffffff",
      color: "#000000",
    });
    download(
      await new Promise((r) => c.toBlob(r)),
      slug() + "-target.png",
      "image/png",
    );
  });
  function projectionImage() {
    if (dirty || !result) throw Error("Wait for the current projection.");
    const { width, height, irradiance, peak } = result.illumination,
      c = el("canvas");
    c.width = width;
    c.height = height;
    const ctx = c.getContext("2d"),
      im = ctx.createImageData(width, height);
    const rgb = lightColor(project.temperature);
    irradiance.forEach((v, i) => {
      const n = project.led ? Math.sqrt(v / (peak || 1)) : 0;
      for (let channel = 0; channel < 3; channel++)
        im.data[i * 4 + channel] = 255 * rgb[channel] * n;
      im.data[i * 4 + 3] = 255;
    });
    ctx.putImageData(im, 0, 0);
    return c;
  }
  action(body, "Projection PNG", "PNG", () =>
    projectionImage().toBlob((blob) =>
      download(blob, slug() + "-irradiance.png", "image/png"),
    ),
  );
  action(body, "Projection SVG", "SVG", () => {
    const image = projectionImage(),
      size = 2 * result.illumination.extent;
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      size +
      'mm" height="' +
      size +
      'mm" viewBox="0 0 ' +
      image.width +
      " " +
      image.height +
      '"><title>Normalized projected irradiance</title><image width="' +
      image.width +
      '" height="' +
      image.height +
      '" href="' +
      image.toDataURL("image/png") +
      '"/></svg>';
    download(svg, slug() + "-irradiance.svg", "image/svg+xml");
  });
  action(body, "Project JSON", "JSON", jsonExport);
}
function filePick(accept, fn) {
  const file = $("#file");
  file.accept = accept;
  file.value = "";
  file.onchange = async () => {
    try {
      if (file.files[0]) await fn(file.files[0]);
    } catch (e) {
      notify(e.message);
    }
  };
  file.click();
}
function replaceProject(next) {
  record();
  project = next;
  save();
  syncUI();
  schedule(true);
}
function resetProject() {
  const defaults = freshProject();
  if (JSON.stringify(project) === JSON.stringify(defaults)) {
    notify("This design already uses the defaults.");
    return;
  }
  replaceProject(defaults);
  notify("Design reset to defaults. Undo restores your changes.");
}
function projectDialog() {
  const b = modal("Project");
  const build = document.querySelector('meta[name="lumaforge-build"]')?.content;
  const release =
    document.querySelector('meta[name="application-version"]')?.content ||
    "Sidewall & grayscale";
  b.append(
    el(
      "p",
      "release-info",
      release + (build ? " · Build " + build.slice(0, 10) : ""),
    ),
  );
  b.append(reliefLink("dialog-action release-link"));
  if (example) {
    b.append(
      el(
        "p",
        "note",
        "This example is temporary. Download its project file to keep your changes.",
      ),
    );
    const back = el(
      "a",
      "dialog-action release-link",
      "Return to saved studio",
    );
    back.href = "./";
    b.append(back);
  }
  action(b, "Download project", "JSON", jsonExport);
  action(b, "Open project", "JSON", () =>
    filePick(".json", async (f) => {
      if (f.size > 2000000) throw Error("Project exceeds 2 MB.");
      const next = parseProject(await f.text());
      replaceProject(next);
      $("#dialog").close();
    }),
  );
  action(b, "New design", "Default settings", () => {
    resetProject();
    $("#dialog").close();
  });
  action(b, "Find a setting", "Search inspector", settingsSearch);
}
function settingsSearch() {
  const b = modal("Find a setting"),
    i = el("input", "search"),
    list = el("div");
  i.type = "search";
  i.placeholder = "Search parameter names";
  i.setAttribute("aria-label", "Search settings");
  b.append(i, list);
  const old = section,
    items = [];
  for (const sec of ["Pattern", "Housing", "Light", "Print"]) {
    section = sec;
    renderControls();
    for (const l of $("#controls").querySelectorAll("label")) {
      const label = l.childNodes[0]?.textContent;
      if (label) items.push([label, sec]);
    }
  }
  section = old;
  renderControls();
  function draw() {
    list.replaceChildren();
    for (const [label, sec] of items
      .filter(([l]) => l.toLowerCase().includes(i.value.toLowerCase()))
      .slice(0, 35))
      action(list, label, sec, () => {
        $("#dialog").close();
        chooseView(sec === "Print" ? "Manufacturing" : "Projection");
        selectSection(sec);
        $("#inspector").classList.remove("collapsed");
        const l = [...$("#controls").querySelectorAll("label")].find(
          (n) => n.childNodes[0]?.textContent === label,
        );
        if (l) {
          const d = l.closest("details");
          if (d) d.open = true;
          l.scrollIntoView({ block: "center" });
          (l.control || l.querySelector("input,select"))?.focus();
        }
      });
  }
  i.oninput = draw;
  draw();
}
function historyMove(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(project));
  project = parseProject(from.pop());
  save();
  syncUI();
  schedule(true);
}
function syncUI() {
  updateHeader();
  cards();
  selectSection(section);
  refreshScene();
}
for (const v of views) {
  const b = btn(v, () => chooseView(v), "viewtab");
  b.dataset.name = v;
  b.insertAdjacentHTML("afterbegin", icon(v.toLowerCase()));
  $("#views").append(b);
}
$("#light-path").onclick = openLightPath;
$("#convert-rear").onclick = () => {
  update({ lightExit: "side" });
  if (project.lightExit === "side") {
    $("#scene").focus({ preventScroll: true });
    notify("Sidewall openings selected. Undo restores the rear design.");
  }
};
$("#led").onclick = toggleLED;
$("#reset-project").onclick = resetProject;
$("#undo").onclick = () => historyMove(past, future);
$("#redo").onclick = () => historyMove(future, past);
$("#export").onclick = exportDialog;
$("#projects").onclick = projectDialog;
$("#browse").onclick = gallery;
$("#close").onclick = () => $("#dialog").close();
$("#dialog").onclick = (e) => {
  if (e.target === $("#dialog") && e.offsetX < 0) $("#dialog").close();
};
$("#theme").onclick = () => {
  const light = document.documentElement.classList.toggle("light");
  try {
    localStorage.setItem("lumaforge-theme", light ? "light" : "dark");
  } catch {}
};
$("#sheet").onclick = () => {
  const closed = $("#inspector").classList.toggle("collapsed");
  $("#sheet").setAttribute("aria-expanded", String(!closed));
};
$("#sheet").setAttribute("aria-expanded", "true");
$("#quality").onclick = () => {
  precision = !precision;
  $("#quality").innerHTML =
    (precision ? "Precision · 16 rays" : "Real-time") + icon("down");
  schedule(true);
};
$("#zin").onclick = () => renderer.zoom(1.2);
$("#zout").onclick = () => renderer.zoom(1 / 1.2);
$("#orbit").onclick = () => {
  renderer.setCamera(cameraName === "Perspective" ? "front" : "perspective");
};
$("#reset").onclick = () => {
  renderer.reset();
};
$("#fullscreen").onclick = async () => {
  const stage = $("#stage");
  if (document.fullscreenElement) await document.exitFullscreen();
  else if (stage.requestFullscreen)
    try {
      await stage.requestFullscreen();
    } catch {
      stage.classList.toggle("fake-full");
    }
  else stage.classList.toggle("fake-full");
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") $("#stage").classList.remove("fake-full");
  if (
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === "z" &&
    !e.target.closest("input,textarea")
  ) {
    e.preventDefault();
    if (e.shiftKey) historyMove(future, past);
    else historyMove(past, future);
  }
});
new ResizeObserver(() => {
  if (view === "Pattern") targetPreview();
}).observe($("#stage"));
const inspectorHome = $("#inspector").parentElement;
const mobileSheet = $("#mobile-sheet");
$("#adjust").onclick = () => {
  $("#inspector").classList.remove("collapsed");
  $("#sheet").setAttribute("aria-expanded", "true");
  mobileSheet.append($("#inspector"));
  mobileSheet.showModal();
};
$("#dismiss-sheet").onclick = () => mobileSheet.close();
mobileSheet.onclose = () => inspectorHome.append($("#inspector"));
mobileSheet.addEventListener("click", (e) => {
  if (
    e.target === mobileSheet &&
    e.clientY < mobileSheet.getBoundingClientRect().top
  )
    mobileSheet.close();
});
icons();
if (example) {
  $("#saved").textContent = "Temporary example";
  $("#workspace-kind").textContent = "TEMPORARY EXAMPLE";
}
cards();
updateHeader();
chooseView("Projection");
if (exampleId === "moon-phases" || exampleId === "flower")
  renderer.setCamera("front");
schedule(true);
