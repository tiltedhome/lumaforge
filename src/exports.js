// All encoders accept the same indexed world-space triangles used for optical verification.
const utf8 = new TextEncoder();

function parts(input) {
  const meshes = Array.isArray(input) ? input : [input];
  if (!meshes.length) throw new Error("Select at least one printable part.");
  for (const mesh of meshes) {
    if (
      !mesh?.positions?.length ||
      mesh.positions.length % 3 ||
      !mesh.indices?.length ||
      mesh.indices.length % 3
    )
      throw new Error("Incomplete triangle mesh.");
    const vertexCount = mesh.positions.length / 3;
    if (
      !mesh.positions.every(Number.isFinite) ||
      !mesh.indices.every(
        (i) => Number.isInteger(i) && i >= 0 && i < vertexCount,
      )
    ) {
      throw new Error("Invalid mesh coordinates or indices.");
    }
  }
  return meshes;
}

export function encodeSTL(input) {
  const meshes = parts(input);
  const count = meshes.reduce((n, m) => n + m.indices.length / 3, 0);
  const bytes = new Uint8Array(84 + 50 * count);
  bytes.set(
    utf8.encode("LumaForge | indexed assembly geometry | coordinates in mm"),
  );
  const view = new DataView(bytes.buffer);
  view.setUint32(80, count, true);
  let offset = 84;
  for (const { positions: p, indices } of meshes) {
    for (let i = 0; i < indices.length; i += 3) {
      const a = 3 * indices[i],
        b = 3 * indices[i + 1],
        c = 3 * indices[i + 2];
      const ux = p[b] - p[a],
        uy = p[b + 1] - p[a + 1],
        uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a],
        vy = p[c + 1] - p[a + 1],
        vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const length = Math.hypot(nx, ny, nz);
      if (!length) throw new Error("STL contains a zero-area triangle.");
      for (const n of [nx / length, ny / length, nz / length]) {
        view.setFloat32(offset, n, true);
        offset += 4;
      }
      for (const index of [a, b, c]) {
        for (let axis = 0; axis < 3; axis++) {
          view.setFloat32(offset, p[index + axis], true);
          offset += 4;
        }
      }
      offset += 2;
    }
  }
  return bytes;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n >>> 0;
});

// ZIP STORE keeps generation synchronous and reproducible across browsers.
function archive(files) {
  const records = files.map(([path, content]) => {
    const name = utf8.encode(path);
    const data = typeof content === "string" ? utf8.encode(content) : content;
    let crc = 0xffffffff;
    for (const b of data) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
    return { name, data, crc: (crc ^ 0xffffffff) >>> 0 };
  });
  const payloadSize = records.reduce(
    (n, r) => n + 30 + r.name.length + r.data.length,
    0,
  );
  const directorySize = records.reduce((n, r) => n + 46 + r.name.length, 0);
  const bytes = new Uint8Array(payloadSize + directorySize + 22);
  const dv = new DataView(bytes.buffer);
  const word = (p, n) => dv.setUint16(p, n, true);
  const dword = (p, n) => dv.setUint32(p, n, true);
  let head = 0,
    directory = payloadSize;
  for (const { name, data, crc } of records) {
    dword(head, 0x04034b50);
    word(head + 4, 20);
    word(head + 6, 0x800);
    word(head + 12, 33);
    dword(head + 14, crc);
    dword(head + 18, data.length);
    dword(head + 22, data.length);
    word(head + 26, name.length);
    bytes.set(name, head + 30);
    bytes.set(data, head + 30 + name.length);
    dword(directory, 0x02014b50);
    word(directory + 4, 20);
    word(directory + 6, 20);
    word(directory + 8, 0x800);
    word(directory + 14, 33);
    dword(directory + 16, crc);
    dword(directory + 20, data.length);
    dword(directory + 24, data.length);
    word(directory + 28, name.length);
    dword(directory + 42, head);
    bytes.set(name, directory + 46);
    head += 30 + name.length + data.length;
    directory += 46 + name.length;
  }
  dword(directory, 0x06054b50);
  word(directory + 8, records.length);
  word(directory + 10, records.length);
  dword(directory + 12, directorySize);
  dword(directory + 16, payloadSize);
  return bytes;
}

const xml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[char],
  );
const modelPath = "3D/3dmodel.model";

export function encode3MF(input) {
  const meshes = parts(input);
  const objects = meshes.map(({ name, positions, indices }, i) => {
    const vertices = [],
      triangles = [];
    for (let j = 0; j < positions.length; j += 3) {
      vertices.push(
        `<vertex x="${positions[j]}" y="${positions[j + 1]}" z="${positions[j + 2]}"/>`,
      );
    }
    for (let j = 0; j < indices.length; j += 3) {
      triangles.push(
        `<triangle v1="${indices[j]}" v2="${indices[j + 1]}" v3="${indices[j + 2]}"/>`,
      );
    }
    return `<object id="${i + 1}" type="model" name="${xml(name ?? "Part")}"><mesh><vertices>${vertices.join("")}</vertices><triangles>${triangles.join("")}</triangles></mesh></object>`;
  });
  const build = meshes.map((_, i) => `<item objectid="${i + 1}"/>`).join("");
  return archive([
    [
      "[Content_Types].xml",
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    ],
    [
      "_rels/.rels",
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/${modelPath}" Id="model" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`,
    ],
    [
      modelPath,
      `<model xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" unit="millimeter" xml:lang="en-US"><resources>${objects.join("")}</resources><build>${build}</build></model>`,
    ],
  ]);
}

export function encodeGLB(input) {
  const meshes = parts(input);
  const binary = new Uint8Array(
    meshes.reduce((n, m) => n + 4 * (m.positions.length + m.indices.length), 0),
  );
  const dv = new DataView(binary.buffer);
  const model = {
    asset: { version: "2.0", generator: "LumaForge" },
    scene: 0,
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes: [],
    buffers: [{ byteLength: binary.length }],
    bufferViews: [],
    accessors: [],
  };
  let offset = 0;
  for (const mesh of meshes) {
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    const positionStart = offset;
    // Transform positions to meters and to glTF's right-handed, Y-up world frame.
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const v = [
        mesh.positions[i],
        mesh.positions[i + 2],
        -mesh.positions[i + 1],
      ];
      for (let axis = 0; axis < 3; axis++) {
        const m = Math.fround(v[axis] / 1000);
        min[axis] = Math.min(m, min[axis]);
        max[axis] = Math.max(m, max[axis]);
        dv.setFloat32(offset, m, true);
        offset += 4;
      }
    }
    const posView =
      model.bufferViews.push({
        buffer: 0,
        byteOffset: positionStart,
        byteLength: offset - positionStart,
        target: 34962,
      }) - 1;
    const position =
      model.accessors.push({
        bufferView: posView,
        componentType: 5126,
        count: mesh.positions.length / 3,
        type: "VEC3",
        min,
        max,
      }) - 1;
    const indexStart = offset;
    for (const id of mesh.indices) {
      dv.setUint32(offset, id, true);
      offset += 4;
    }
    const indexView =
      model.bufferViews.push({
        buffer: 0,
        byteOffset: indexStart,
        byteLength: offset - indexStart,
        target: 34963,
      }) - 1;
    const indices =
      model.accessors.push({
        bufferView: indexView,
        componentType: 5125,
        count: mesh.indices.length,
        type: "SCALAR",
      }) - 1;
    const id =
      model.meshes.push({
        name: mesh.name,
        primitives: [{ attributes: { POSITION: position }, indices }],
      }) - 1;
    model.scenes[0].nodes.push(
      model.nodes.push({ name: mesh.name, mesh: id }) - 1,
    );
  }
  const json = utf8.encode(JSON.stringify(model));
  const paddedLength = Math.ceil(json.length / 4) * 4;
  const bytes = new Uint8Array(28 + paddedLength + binary.length);
  const header = new DataView(bytes.buffer);
  [0x46546c67, 2, bytes.length, paddedLength, 0x4e4f534a].forEach((n, i) =>
    header.setUint32(4 * i, n, true),
  );
  bytes.fill(32, 20, 20 + paddedLength);
  bytes.set(json, 20);
  header.setUint32(20 + paddedLength, binary.length, true);
  header.setUint32(24 + paddedLength, 0x004e4942, true);
  bytes.set(binary, 28 + paddedLength);
  return bytes;
}

export function encodePatternSVG(predicate, { resolution = 256 } = {}) {
  if (!Number.isInteger(resolution) || resolution < 8 || resolution > 1024)
    throw new RangeError("SVG resolution must be 8–1024.");
  const runs = [];
  for (let y = 0; y < resolution; y++) {
    let start = -1;
    for (let x = 0; x <= resolution; x++) {
      const open =
        x < resolution &&
        predicate(
          (2 * (x + 0.5)) / resolution - 1,
          1 - (2 * (y + 0.5)) / resolution,
        );
      if (open && start < 0) start = x;
      if (!open && start >= 0) {
        runs.push(`M${start} ${y}h${x - start}v1H${start}Z`);
        start = -1;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${resolution} ${resolution}"><title>LumaForge target mask</title><path fill="#000" d="${runs.join("")}"/></svg>`;
}

export function encodeKit(geometry, project) {
  const files = geometry.components.map((mesh, i) => {
    const slug = String(mesh.name || "part")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    return [`parts/${i + 1}-${slug}.stl`, encodeSTL(mesh)];
  });
  const printPath =
    (project.lightExit ?? (project.version === 1 ? "rear" : "side")) === "rear"
      ? "Rear exit: inspect the annular apertures in the rear mask and keep their light paths clear."
      : "Side exit: the solid rear baffle and slotted outer sleeve form one housing. Keep wires clear of the inside of the sleeve and inspect every lateral aperture for support debris.";
  const instructions = [
    "LumaForge / prototype assembly",
    "",
    "All STL coordinates are millimeters. The 3MF preserves the assembly and units.",
    "Place each part on its print bed separately. Choose print orientation, supports, perimeters and infill in your slicer.",
    printPath,
    "Mount the rear flange with anchors matched to the wall. Seat the center bore over the post shoulder and check engagement of its split fingers before adding the cap. Measure actual screw clearance and holding force.",
    "Attach the heatsink to the cap with the sized carrier spacers and four M2 fasteners. Verify stack dimensions, insulation, screw lengths and switch travel with your real components.",
    "Check the cap tabs in the housing rim. Prototype their pull-off force and repeated flex with the intended material and layer direction.",
    "Aim one 3535-class LED toward the mounting wall. Fit its metal-core board to a separately rated metal heatsink with the required thermal interface.",
    "Provide a current-regulated LED driver with compatible PWM dimming, USB-C sink power protection and an insulated ESP32-S3/button circuit.",
    "Secure wiring with strain relief. Route leads through the center post and configured cable exit. Use a current-limited test supply and thermally qualify the fully assembled lamp at continuous maximum output.",
    "The printed parts need hardware-specific attachment, wiring and thermal qualification. See docs/ASSEMBLY.md in the source for commissioning details.",
    "",
  ].join("\n");
  return archive([
    ...files,
    ["assembly.3mf", encode3MF(geometry.components)],
    ["project.json", JSON.stringify(project, null, 2)],
    ["ASSEMBLY.txt", instructions],
  ]);
}
