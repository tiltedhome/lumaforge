// Reconstruct a bounded, flat-colour SVG from allowlisted elements and attributes.
// Raster decoding always follows header dimension checks.
const SVG = "http://www.w3.org/2000/svg";
const elements = new Set([
  "svg",
  "g",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
]);
const attributes = new Set([
  "viewBox",
  "width",
  "height",
  "x",
  "y",
  "x1",
  "x2",
  "y1",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "d",
  "points",
  "fill",
  "stroke",
  "stroke-width",
  "fill-rule",
  "stroke-linecap",
  "stroke-linejoin",
  "transform",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
]);
const maxInputBytes = 2 * 1024 * 1024;
function dimensions(w, h) {
  if (
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    w < 1 ||
    h < 1 ||
    w > 4096 ||
    h > 4096 ||
    w * h > 4194304
  )
    throw Error("Artwork must fit 4096 px per side and 4 megapixels.");
  return [w, h];
}
export function rasterDimensions(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.length >= 24 &&
    v.getUint32(0) === 0x89504e47 &&
    v.getUint32(4) === 0x0d0a1a0a &&
    v.getUint32(12) === 0x49484452
  )
    return {
      mime: "image/png",
      size: dimensions(v.getUint32(16), v.getUint32(20)),
    };
  if (bytes[0] === 255 && bytes[1] === 216) {
    let i = 2;
    while (i + 4 < bytes.length) {
      if (bytes[i++] !== 255) break;
      while (bytes[i] === 255) i++;
      const marker = bytes[i++];
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (i + 2 > bytes.length) break;
      const length = v.getUint16(i);
      if (length < 2 || i + length > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 8)
        return {
          mime: "image/jpeg",
          size: dimensions(v.getUint16(i + 5), v.getUint16(i + 3)),
        };
      i += length;
    }
  }
  throw Error("Choose a PNG, JPEG, or plain SVG drawing.");
}
export function sanitizeSVG(source) {
  if (
    source.length > 160000 ||
    /<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source)
  )
    throw Error("Unsupported or oversized SVG document.");
  const root = new DOMParser().parseFromString(
    source,
    "image/svg+xml",
  ).documentElement;
  if (root.localName !== "svg" || root.namespaceURI !== SVG)
    throw Error("Invalid SVG root.");
  const doc = document.implementation.createDocument(SVG, "svg", null);
  let count = 0;
  function copy(node, target, depth) {
    if (++count > 800 || depth > 18)
      throw Error("SVG exceeds the drawing complexity limit.");
    if (node.namespaceURI !== SVG || !elements.has(node.localName))
      throw Error("Only geometric SVG elements are accepted.");
    for (const a of node.attributes) {
      if (a.name === "xmlns" && a.value === SVG) continue;
      if (a.name === "id") continue;
      if (!attributes.has(a.name))
        throw Error("Unsupported SVG attribute: " + a.name);
      const val = a.value.trim();
      const safe =
        a.name === "d"
          ? /^[MmZzLlHhVvCcSsQqTtAaEe+.,\s\d-]*$/.test(val)
          : a.name === "points" || a.name === "viewBox"
            ? /^[Ee+.,\s\d-]+$/.test(val)
            : /^(fill|stroke)$/.test(a.name)
              ? /^(?:none|#[\da-f]{3,8}|[a-z]{1,24}|rgb\([\d.% ,]+\))$/i.test(
                  val,
                )
              : a.name === "transform"
                ? /^(?:(?:matrix|translate|scale|rotate|skew[XY])\s*\([\d.eE+,\s-]+\)[,\s]*)+$/.test(
                    val,
                  )
                : ["fill-rule", "stroke-linecap", "stroke-linejoin"].includes(
                      a.name,
                    )
                  ? /^[a-z]+$/.test(val)
                  : /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?:px)?$/i.test(
                      val,
                    );
      if (!safe || val.length > 48000)
        throw Error("Unsupported SVG attribute value.");
      target.setAttribute(a.name, val);
    }
    for (const child of node.children) {
      if (["title", "desc", "metadata"].includes(child.localName)) continue;
      const next = doc.createElementNS(SVG, child.localName);
      copy(child, next, depth + 1);
      target.append(next);
    }
  }
  copy(root, doc.documentElement, 0);
  const cleaned = doc.documentElement,
    vb = cleaned
      .getAttribute("viewBox")
      ?.trim()
      .split(/[\s,]+/)
      .map(Number);
  const w = parseFloat(cleaned.getAttribute("width") ?? String(vb?.[2] ?? 256)),
    h = parseFloat(cleaned.getAttribute("height") ?? String(vb?.[3] ?? 256));
  if (
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    w <= 0 ||
    h <= 0 ||
    (vb &&
      (vb.length !== 4 ||
        !vb.every(Number.isFinite) ||
        vb[2] <= 0 ||
        vb[3] <= 0))
  )
    throw Error("Invalid SVG dimensions.");
  if (!vb) cleaned.setAttribute("viewBox", [0, 0, w, h].join(" "));
  const ratio = 256 / Math.max(w, h),
    size = [
      Math.max(1, Math.round(w * ratio)),
      Math.max(1, Math.round(h * ratio)),
    ];
  cleaned.setAttribute("width", String(size[0]));
  cleaned.setAttribute("height", String(size[1]));
  return { source: new XMLSerializer().serializeToString(cleaned), size };
}
export async function readArtwork(file, maxDimension = 256) {
  if (!Number.isInteger(maxDimension) || maxDimension < 1 || maxDimension > 512)
    throw new RangeError("Artwork sampling must be between 1 and 512 pixels.");
  if (!file || file.size > maxInputBytes)
    throw Error("Choose an artwork file under 2 MiB.");
  let blob, size;
  if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name || "")) {
    const svg = sanitizeSVG(await file.text());
    size = svg.size;
    blob = new Blob([svg.source], { type: "image/svg+xml" });
  } else {
    const bytes = new Uint8Array(await file.arrayBuffer()),
      info = rasterDimensions(bytes);
    size = info.size;
    blob = new Blob([bytes], { type: info.mime });
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const ratio = Math.min(1, maxDimension / Math.max(...size));
    const width = Math.max(1, Math.round(size[0] * ratio)),
      height = Math.max(1, Math.round(size[1] * ratio));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;
    let gray = "";
    for (let i = 0; i < data.length; i += 4)
      gray += String.fromCharCode(
        Math.round(
          0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2],
        ),
      );
    return { width, height, pixels: btoa(gray) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
