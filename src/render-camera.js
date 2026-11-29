const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function initialCamera(name = "perspective") {
  const front = name === "front",
    side = name === "side";
  return {
    yaw: front || side ? 0 : 0.98,
    pitch: front ? 0 : side ? -Math.PI / 2 : -0.22,
    zoom: front || side ? 1 : 1.1,
    pan: [0, 0, 0],
    perspective: !front && !side,
    assemblyFraming: !front && !side,
    label: front ? "Front" : side ? "Side" : "Perspective",
  };
}

export function cameraTransform(state, width, height, radius) {
  const { yaw, pitch, pan, zoom, perspective } = state;
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const normal = [
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  ];
  const up = [
    -Math.sin(yaw) * Math.sin(pitch),
    Math.cos(pitch),
    -Math.cos(yaw) * Math.sin(pitch),
  ];
  const origin = [pan[0], pan[1], (state.centerZ || 0) + (pan[2] || 0)];
  const scale = (Math.min(width, height) * zoom) / (2 * radius);
  const perspectiveFactor = perspective ? 1 / (radius * 5) : 0;
  const rows = [
    [...right, -dot(origin, right)].map((v) => (v * 2 * scale) / width),
    [...up, -dot(origin, up)].map((v) => (v * 2 * scale) / height),
    [...normal, -dot(origin, normal)].map((v) => -v / (radius * 20)),
    [
      ...normal.map((v) => -v * perspectiveFactor),
      1 + dot(origin, normal) * perspectiveFactor,
    ],
  ];
  const matrix = new Float32Array(16);
  for (let i = 0; i < 16; i++) matrix[i] = rows[i % 4][Math.floor(i / 4)];
  return {
    width,
    height,
    right,
    up,
    normal,
    origin,
    scale,
    perspectiveFactor,
    matrix,
  };
}

export function toScreen(camera, point) {
  const delta = point.map((v, i) => v - camera.origin[i]);
  const depth = dot(delta, camera.normal);
  const scale = camera.scale / (1 - depth * camera.perspectiveFactor);
  return [
    camera.width / 2 + dot(delta, camera.right) * scale,
    camera.height / 2 - dot(delta, camera.up) * scale,
    depth,
  ];
}

// Intersect a picking ray with the mounting wall, including perspective.
export function wallAtScreen(camera, x, y) {
  const u = (x - camera.width / 2) / camera.scale,
    v = (camera.height / 2 - y) / camera.scale;
  const tangent = camera.right.map((r, i) => r * u + camera.up[i] * v);
  const depth =
    -(camera.origin[2] + tangent[2]) /
    (camera.normal[2] - tangent[2] * camera.perspectiveFactor);
  return [0, 1].map(
    (i) =>
      camera.origin[i] +
      tangent[i] * (1 - depth * camera.perspectiveFactor) +
      depth * camera.normal[i],
  );
}
