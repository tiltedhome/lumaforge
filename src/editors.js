import { PRESETS, DEFAULT_PATTERN, createPattern } from "./patterns.js";
import { readArtwork } from "./artwork.js";

function element(tag, text, className) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}
function button(text, click) {
  const b = element("button", text, "toolbtn");
  b.type = "button";
  b.onclick = click;
  return b;
}
function select(options, value) {
  const s = element("select");
  for (const item of options) {
    const [v, label] = Array.isArray(item) ? item : [item, item];
    const option = element("option", label);
    option.value = v;
    s.append(option);
  }
  s.value = value;
  return s;
}
function labeled(parent, text, input, inline = false) {
  const label = element(
    "label",
    undefined,
    inline ? "inline-control" : "field select-label",
  );
  const name = element("span", text);
  input.setAttribute("aria-label", text);
  label.append(name, input);
  parent.append(label);
  return input;
}
function group(parent, title) {
  const d = element("details");
  d.append(element("summary", title));
  parent.append(d);
  return d;
}
function numberField(parent, title, value, min, max, step) {
  const field = element("input");
  field.type = "number";
  field.min = min;
  field.max = max;
  field.step = step;
  field.value = value;
  field.className = "toolbtn";
  field.style.width = "6.5em";
  labeled(parent, title, field, true);
  return () => {
    if (
      !field.value ||
      !field.validity.valid ||
      !Number.isFinite(field.valueAsNumber)
    )
      throw Error("Enter a valid " + title.toLowerCase() + ".");
    return field.valueAsNumber;
  };
}
function slider(parent, title, value, min, max, step) {
  const label = element("label", undefined, "field");
  const top = element("span", undefined, "field-top");
  const output = element("output", String(value));
  const field = element("input");
  field.type = "range";
  field.min = min;
  field.max = max;
  field.step = step;
  field.value = value;
  field.setAttribute("aria-label", title);
  function update() {
    output.value = field.value;
    field.style.setProperty(
      "--pct",
      ((field.value - min) / (max - min)) * 100 + "%",
    );
  }
  top.append(element("span", title), output);
  field.oninput = update;
  update();
  label.append(top, field);
  parent.append(label);
  return () => field.valueAsNumber;
}
function checkbox(parent, title, value) {
  const field = element("input");
  field.type = "checkbox";
  field.className = "toggle";
  field.checked = value;
  labeled(parent, title, field, true);
  return () => field.checked;
}
function textField(parent, title, value, rows = 2) {
  const field = element("textarea");
  field.rows = rows;
  field.spellcheck = false;
  field.value = value;
  labeled(parent, title, field);
  return field;
}
function typeControls(parent, p, onError) {
  if (p.id === "text") {
    const text = textField(
      parent,
      "Lamp text",
      p.text ?? DEFAULT_PATTERN.text,
      3,
    );
    text.maxLength = 128;
    const layout = labeled(
      parent,
      "Text layout",
      select(
        [
          ["lines", "Straight lines"],
          ["radial", "Curved lines"],
        ],
        p.textLayout || "lines",
      ),
      true,
    );
    return () => ({ text: text.value, textLayout: layout.value });
  }
  if (p.id === "equation") {
    const mode = labeled(
      parent,
      "Equation mode",
      select(
        [
          ["polar", "Polar"],
          ["cartesian", "Cartesian"],
          ["parametric", "Parametric"],
          ["implicit", "Implicit"],
        ],
        p.mode || "polar",
      ),
      true,
    );
    const expr = textField(
      parent,
      "Expression",
      p.expression ?? DEFAULT_PATTERN.expression,
    );
    expr.maxLength = 256;
    const y = textField(parent, "Y expression", p.expressionY || "B*sin(3*t)");
    y.maxLength = 256;
    const suggestions = {
      polar: "0.62 + a*cos(k*theta)",
      cartesian: "a*sin(k*x) + b",
      parametric: "A*cos(2*t + delta)",
      implicit: "x*x + y*y - 0.42",
    };
    const example = element("p", "", "note");
    function updateMode() {
      y.parentElement.hidden = mode.value !== "parametric";
      example.textContent = "Example · " + suggestions[mode.value];
    }
    mode.onchange = updateMode;
    updateMode();
    parent.append(example);
    const params = group(parent, "Equation parameters");
    const values = {
      a: 0.3,
      b: 0.2,
      c: 0,
      k: p.symmetry ?? 12,
      m: p.harmonics ?? 2,
      A: 0.8,
      B: 0.7,
      delta: ((p.phase ?? 0) * Math.PI) / 180,
      ...p.parameters,
    };
    const readers = Object.entries(values)
      .filter(([key]) =>
        ["a", "b", "c", "k", "m", "A", "B", "delta"].includes(key),
      )
      .map(([key, value]) => [
        key,
        numberField(params, key, value, -100, 100, "any"),
      ]);
    return () => ({
      mode: mode.value,
      expression: expr.value,
      expressionY: y.value,
      parameters: Object.fromEntries(
        readers.map(([key, read]) => [key, read()]),
      ),
    });
  }
  if (p.id === "artwork") {
    const file = element("input");
    file.type = "file";
    file.accept = ".svg,.png,.jpg,.jpeg,image/svg+xml,image/png,image/jpeg";
    file.style.maxWidth = "100%";
    labeled(parent, "Import artwork", file);
    let asset = p.artwork,
      busy = false,
      revision = 0;
    const caption = element(
      "p",
      asset
        ? asset.width + " × " + asset.height + " px mask"
        : "Choose SVG, PNG, or JPEG up to 2 MiB. Dark pixels open the mask.",
      "note",
    );
    file.onchange = async () => {
      const current = ++revision,
        chosen = file.files[0];
      if (!chosen) {
        busy = false;
        return;
      }
      busy = true;
      try {
        const next = await readArtwork(chosen);
        if (current === revision) {
          asset = next;
          caption.textContent =
            chosen.name + " · " + next.width + " × " + next.height + " px";
          onError("");
        }
      } catch (e) {
        if (current === revision) {
          file.value = "";
          onError(e.message);
        }
      } finally {
        if (current === revision) busy = false;
      }
    };
    parent.append(caption);
    const threshold = slider(
      parent,
      "Threshold",
      p.threshold ?? 0.5,
      0,
      1,
      0.01,
    );
    const refine = group(parent, "Refine artwork");
    const smoothing = slider(
      refine,
      "Smoothing radius (px)",
      p.smoothing ?? 0,
      0,
      4,
      1,
    );
    const minArea = slider(
      refine,
      "Minimum island area (px²)",
      p.minIslandArea ?? 0,
      0,
      64,
      1,
    );
    return () => {
      if (busy) throw Error("The artwork is still decoding.");
      return {
        artwork: asset,
        threshold: threshold(),
        smoothing: smoothing(),
        minIslandArea: minArea(),
      };
    };
  }
  return () => ({});
}

function layerEditor(parent, layers, onError, depth = 1) {
  const open = group(parent, depth === 1 ? "Layer stack" : "Nested layers");
  const list = element("div");
  open.append(list);
  const entries = [];
  function add(data) {
    const item = element("div", undefined, "fieldset");
    const preset = labeled(
      item,
      "Layer pattern",
      select(
        PRESETS.map((p) => [p.id, p.name]),
        data.id || "rosette",
      ),
      true,
    );
    const operation = labeled(
      item,
      "Combine",
      select(
        [
          ["union", "Union"],
          ["intersect", "Intersection"],
          ["subtract", "Subtract"],
          ["xor", "Exclusive or"],
        ],
        data.operation || "union",
      ),
      true,
    );
    const controls = element("div");
    item.append(controls);
    let readType;
    const changeType = () => {
      controls.replaceChildren();
      readType = typeControls(controls, { ...data, id: preset.value }, onError);
    };
    preset.onchange = changeType;
    changeType();
    const transform = group(item, "Transform layer");
    const x = numberField(
      transform,
      "Horizontal offset",
      data.offsetX ?? 0,
      -2,
      2,
      "any",
    );
    const y = numberField(
      transform,
      "Vertical offset",
      data.offsetY ?? 0,
      -2,
      2,
      "any",
    );
    const scale = numberField(
      transform,
      "Layer scale",
      data.scale ?? 1,
      0.1,
      4,
      "any",
    );
    const rotation = numberField(
      transform,
      "Layer rotation (°)",
      data.rotation ?? 0,
      -3600,
      3600,
      "any",
    );
    const symmetry = numberField(
      transform,
      "Layer symmetry",
      data.symmetry ?? 12,
      2,
      32,
      1,
    );
    const invert = checkbox(transform, "Invert layer", !!data.invert);
    // Mount deeper editors on demand so empty layers do not expand into an infinite tree.
    let children;
    if (depth < 3) {
      if (data.layers?.length)
        children = layerEditor(item, data.layers, onError, depth + 1);
      else {
        const nest = button("Nest layers", () => {
          nest.remove();
          children = layerEditor(item, [], onError, depth + 1);
        });
        item.append(nest);
      }
    }
    const read = () => ({
      ...data,
      id: preset.value,
      operation: operation.value,
      offsetX: x(),
      offsetY: y(),
      scale: scale(),
      rotation: rotation(),
      symmetry: symmetry(),
      invert: invert(),
      layers: children ? children() : data.layers || [],
      ...readType(),
    });
    entries.push(read);
    const remove = button("Remove layer", () => {
      entries.splice(entries.indexOf(read), 1);
      item.remove();
    });
    item.append(remove);
    list.append(item);
  }
  for (const layer of layers) add(layer);
  const addButton = button("Add layer", () => {
    if (entries.length >= 11) {
      onError("Use up to 11 additional layers.");
      return;
    }
    add({ id: "rosette" });
    onError("");
  });
  open.append(addButton);
  return () => entries.map((read) => read());
}

/** Edits remain local until an Apply action validates and commits a partial pattern. */
export function renderPatternEditor(
  container,
  project,
  onPatternChange,
  notify = () => {},
) {
  const p = project.pattern || project;
  const panel = element("div");
  const error = element("p", "", "error");
  error.setAttribute("role", "alert");
  const commit = (read) => {
    try {
      const partial = read();
      createPattern({ ...p, ...partial });
      error.textContent = "";
      onPatternChange(partial);
    } catch (e) {
      error.textContent = e.message;
      notify(e.message);
    }
  };
  const onError = (message) => {
    error.textContent = message;
  };
  if (["text", "equation", "artwork"].includes(p.id)) {
    const content = element("div", undefined, "fieldset");
    panel.append(content);
    const read = typeControls(content, p, onError);
    const apply = button("Apply " + p.id, () => commit(read));
    content.append(apply);
    for (const field of content.querySelectorAll("textarea"))
      field.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          apply.click();
        }
      });
  }
  const layers = layerEditor(panel, p.layers || [], onError);
  const stack = panel.lastElementChild;
  const invert = checkbox(stack, "Invert combined pattern", p.invert ?? false);
  stack.append(
    button("Apply layers", () =>
      commit(() => ({ layers: layers(), invert: invert() })),
    ),
  );
  panel.append(error);
  container.append(panel);
}
