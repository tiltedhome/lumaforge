const categories = [
  { label: "Unlit", color: [29, 32, 31] },
  { label: "Transmitted", color: [128, 217, 183] },
  { label: "Missed", color: [244, 181, 94] },
  { label: "Stray", color: [180, 162, 239] },
  { label: "Obscured target", color: [236, 126, 123] },
  { label: "Housing footprint", color: [64, 69, 69] },
  { label: "Stencil bridge", color: [111, 179, 242] },
];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function renderOpticalMap(container, result) {
  if (!document.getElementById("optical-map-style")) {
    const stylesheet = document.createElement("link");
    stylesheet.id = "optical-map-style";
    stylesheet.rel = "stylesheet";
    stylesheet.href = new URL("./optical-map.css", import.meta.url).href;
    document.head.append(stylesheet);
  }
  container.replaceChildren();
  if (!result?.illumination || !result?.analysis) return;
  const { illumination, analysis } = result;
  const { width, height, extent } = illumination;
  const section = element("section", "optical-map");
  section.setAttribute("aria-label", "Optical fidelity");
  section.append(element("h3", "", "Optical fidelity"));
  const layout = element("div", "om-layout");
  const plot = element("div", "om-plot");
  const image = element("img", "om-image");
  image.alt =
    "Wall-space map of achieved, missed, stray, and obscured projection pixels.";
  image.draggable = false;
  plot.append(image);
  const controls = element("div", "om-details");
  const stat = element("div", "om-metric");
  stat.append(
    element(
      "strong",
      "",
      analysis.visibleIoU === null
        ? "—"
        : (100 * analysis.visibleIoU).toFixed(1) + "%",
    ),
    element("span", "", "Visible silhouette IoU"),
  );
  stat.title =
    "Overlap of requested and transmitted pixels on the wall outside the housing footprint.";
  const counts = [
    0,
    analysis.achieved,
    analysis.lost - analysis.bridgeLoss,
    analysis.stray,
    analysis.occluded,
    0,
    analysis.bridgeLoss,
  ];
  const filters = element("div", "om-legend");
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "Isolate map regions");
  const buttons = new Map();
  let filter = 0;
  const surface = document.createElement("canvas");
  surface.width = width;
  surface.height = height;
  const context = surface.getContext("2d");
  const raster = context?.createImageData(width, height);
  function update() {
    if (raster) {
      for (let i = 0; i < analysis.map.length; i++) {
        const kind = analysis.map[i];
        const color =
          categories[filter && kind !== filter && kind !== 5 ? 0 : kind].color;
        const offset = 4 * i;
        raster.data[offset] = color[0];
        raster.data[offset + 1] = color[1];
        raster.data[offset + 2] = color[2];
        raster.data[offset + 3] = 255;
      }
      context.putImageData(raster, 0, 0);
      image.src = surface.toDataURL();
    }
    buttons.forEach((button, i) =>
      button.setAttribute("aria-pressed", String(filter === i)),
    );
  }
  for (const i of [1, 2, 6, 3, 4]) {
    const button = element("button", "om-filter");
    button.type = "button";
    button.title =
      "Isolate " +
      categories[i].label.toLowerCase() +
      " pixels. Press again for all regions.";
    const dot = element("i", "");
    dot.style.backgroundColor = "rgb(" + categories[i].color.join(",") + ")";
    const label = element("span", "", categories[i].label);
    const count = element("strong", "", counts[i].toLocaleString());
    count.setAttribute("aria-label", counts[i] + " pixels");
    button.append(dot, label, count);
    button.onclick = () => {
      filter = filter === i ? 0 : i;
      update();
    };
    buttons.set(i, button);
    filters.append(button);
  }
  controls.append(
    stat,
    filters,
    element(
      "p",
      "om-footnote",
      width +
        " × " +
        height +
        " wall samples · " +
        (extent * 2).toFixed(0) +
        " mm field",
    ),
  );
  layout.append(plot, controls);
  section.append(layout);
  container.append(section);
  update();
}
