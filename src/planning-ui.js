import { projectionDetail } from "./detail.js";
import { buildCalibrationCoupon } from "./coupon.js";
import { encodeSTL } from "./exports.js";

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
const fmt = (value, digits = 1) =>
  Number(value.toFixed(digits)).toLocaleString("en-US", {
    maximumFractionDigits: digits,
  });
const mm = (value) => fmt(value) + " mm";

function readouts(entries) {
  const list = node("dl", "planning-values");
  for (const [label, value] of entries) {
    const row = node("div");
    row.append(node("dt", "", label), node("dd", "", value));
    list.append(row);
  }
  return list;
}

export function reliefLink(className = "toolbtn") {
  const link = node("a", className, "Grayscale sleeve editor");
  link.setAttribute("href", "./relief.html");
  return link;
}

export function showReachPanel(container, getProject, getGeometry, selection) {
  const band = node("div", "reach-band"),
    axis = node("div", "reach-axis"),
    readout = node("div");
  const label = node("label", "planning-number", "Target radius on wall");
  const unit = node("span", "number-box"),
    input = node("input");
  input.type = "number";
  input.min = "0";
  input.max = "10000";
  input.step = "any";
  input.setAttribute("aria-label", "Target radius on wall (mm)");
  unit.append(input, document.createTextNode("mm"));
  label.append(unit);
  const edge = node("button", "reach-edge", "Use far edge");
  edge.type = "button";
  const row = node("div", "reach-number-row");
  row.append(label, edge);
  container.append(band, axis, row, readout);
  function update() {
    const project = getProject(),
      geometry = getGeometry();
    const guide = projectionDetail(project, geometry);
    if (selection.radius === null && document.activeElement !== input)
      input.value = String(+guide.outerReachMm.toFixed(4));
    const radius =
      selection.radius === null ? guide.outerReachMm : selection.radius;
    const at = projectionDetail(project, geometry, radius).atRadius;
    const housingRadius =
      (project.shape === "square" ? project.width : project.diameter) / 2;
    const reach = node(
      "strong",
      "reach-primary",
      mm(guide.innerReachMm) + " – " + mm(guide.outerReachMm),
    );
    band.replaceChildren(
      reach,
      node("span", "reach-subtitle", "Axial wall radius from lamp center"),
    );
    const limit = guide.outerReachMm;
    axis.replaceChildren();
    const solid = node("i", "reach-housing"),
      working = node("i", "reach-field");
    solid.style.width = (100 * housingRadius) / limit + "%";
    working.style.left = (100 * guide.innerReachMm) / limit + "%";
    axis.append(solid, working);
    if (at) {
      const marker = node("i", "reach-marker");
      marker.style.left = (100 * radius) / limit + "%";
      axis.append(marker);
    }
    axis.setAttribute("aria-hidden", "true");
    readout.replaceChildren();
    if (!Number.isFinite(radius) || radius < 0 || radius > 10000) {
      readout.append(
        node("p", "error", "Enter a wall radius from 0 to 10,000 mm."),
      );
      return;
    }
    if (!at) {
      readout.append(
        node(
          "p",
          "reach-status",
          "Outside axial reach. Choose a point between " +
            mm(guide.innerReachMm) +
            " and " +
            mm(guide.outerReachMm) +
            ".",
        ),
      );
      return;
    }
    const entries = [
      ["Radial stroke guide", mm(at.radialDetailMm)],
      ["Tangential stroke guide", mm(at.tangentialDetailMm)],
      ["Finite-source edge spread", mm(at.penumbraMm)],
      [
        "Unobstructed wall intensity",
        fmt(100 * at.relativeIrradiance, 3) + "% of on-axis",
      ],
    ];
    readout.append(readouts(entries));
    const notes = node("details", "reach-assumptions"),
      summary = node("summary", "", "How to read these estimates");
    notes.append(
      summary,
      node(
        "p",
        "note",
        "Radius is measured along a housing axis on the mounting wall. The far edge extends " +
          mm(guide.outerReachMm - housingRadius) +
          " beyond the housing rim." +
          (project.shape === "square"
            ? " Diagonal corner reach is " +
              mm(guide.cornerReachMm) +
              " from center."
            : ""),
      ),
      node(
        "p",
        "note",
        "Radial width is measured outward from the lamp center. Tangential width is measured around it. The guides combine print allowance and emitter blur" +
          (guide.gridIncluded ? " with the generated grid spacing." : ".") +
          " Wall intensity is relative to an unobstructed on-axis point. Apertures, housing and hardware determine which rays reach the wall.",
      ),
    );
    readout.append(notes);
  }
  input.oninput = () => {
    selection.radius = input.value === "" ? NaN : input.valueAsNumber;
    update();
  };
  edge.onclick = () => {
    selection.radius = null;
    input.blur();
    update();
  };
  if (selection.radius !== null)
    input.value = Number.isFinite(selection.radius)
      ? String(selection.radius)
      : "";
  update();
  return update;
}

export function reachSummary(container, project, geometry) {
  const d = projectionDetail(project, geometry);
  const section = node("section", "manufacture-planning");
  section.append(
    node("h3", "", "Projection reach & detail"),
    node(
      "p",
      "note",
      "Axial wall radii from lamp center. Stroke estimates include print limits and finite-emitter spread.",
    ),
  );
  const table = node("table", "planning-table");
  const top = table.createTHead().insertRow();
  for (const label of [
    "Wall position",
    "Radius",
    "Radial stroke",
    "Tangential stroke",
    "Edge spread",
  ]) {
    const th = node("th", "", label);
    th.scope = "col";
    top.append(th);
  }
  const body = table.createTBody();
  for (const [name, sample] of [
    ["Near edge", d.near],
    ["Far edge", d.far],
  ]) {
    const r = body.insertRow(),
      th = node("th", "", name);
    th.scope = "row";
    r.append(th);
    for (const key of [
      "radiusMm",
      "radialDetailMm",
      "tangentialDetailMm",
      "penumbraMm",
    ]) {
      r.insertCell().textContent = mm(sample[key]);
    }
  }
  section.append(table);
  if (project.shape === "square")
    section.append(
      node(
        "p",
        "note",
        "Maximum diagonal reach is " + mm(d.cornerReachMm) + " from center.",
      ),
    );
  container.append(section);
}

export function materialActions(container, openCoupon) {
  const row = node("div", "planning-actions");
  const coupon = node("button", "toolbtn", "Calibration coupon");
  coupon.type = "button";
  coupon.onclick = openCoupon;
  row.append(coupon, reliefLink());
  container.append(row);
}

export function calibrationDialog(container, project, download) {
  const intro = node(
    "p",
    "note",
    "Print this eight-bay coupon in the sleeve filament to measure how much light passes through one to six extrusion widths.",
  );
  const label = node("label", "planning-number", "Slicer extrusion line width");
  const box = node("span", "number-box"),
    input = node("input");
  input.type = "number";
  input.min = "0.1";
  input.max = "2";
  input.step = "any";
  input.value = String(project.nozzle);
  input.setAttribute("aria-label", "Slicer extrusion line width (mm)");
  box.append(input, document.createTextNode("mm"));
  label.append(box);
  const info = node("div"),
    save = node("button", "primary coupon-download", "Download coupon STL");
  save.type = "button";
  container.append(intro, label, info, save);
  let coupon;
  function refresh() {
    const width = input.valueAsNumber;
    info.replaceChildren();
    coupon = null;
    save.disabled = true;
    if (!Number.isFinite(width) || width < 0.1 || width > 2) {
      info.append(
        node("p", "error", "Enter an extrusion line width from 0.1 to 2 mm."),
      );
      return;
    }
    coupon = buildCalibrationCoupon({ lineWidth: width });
    const samples = coupon.bands.filter((b) => b.kind === "sample");
    info.append(
      readouts([
        [
          "Coupon size",
          coupon.dimensionsMm.map((v) => fmt(v, 2)).join(" × ") + " mm",
        ],
        [
          "Sample thicknesses",
          samples.map((b) => fmt(b.thicknessMm, 3)).join(" / ") + " mm",
        ],
      ]),
    );
    const steps = node("ol", "coupon-protocol");
    for (const step of coupon.protocol) steps.append(node("li", "", step));
    const insert = coupon.blockedInsert;
    info.append(
      steps,
      node(
        "p",
        "note",
        "Use an opaque insert measuring " +
          mm(insert.widthMm) +
          " × " +
          mm(insert.heightMm) +
          ", at most " +
          mm(insert.maxThicknessMm) +
          " thick. The notched end marks the clear reference.",
      ),
    );
    save.disabled = false;
  }
  input.oninput = refresh;
  save.onclick = () => {
    if (coupon)
      download(
        encodeSTL(coupon.mesh),
        "lumaforge-transmission-coupon-" + fmt(coupon.lineWidth, 3) + "mm.stl",
        "model/stl",
      );
  };
  refresh();
}
