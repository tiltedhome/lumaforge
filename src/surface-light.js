// Positions are Float32 in the exported mesh. Include the precision of a
// shared edge when classifying rays tangent to that edge.
const edgeTolerance = 1e-7;
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
// The same square-die quadrature used by the four-sample wall solver.
export function sourceSamples(source, size = 1.6) {
  const offset = Math.max(0, Math.min(12, size)) / 4;
  return [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].map(([x, y]) => [
    source[0] + x * offset,
    source[1] + y * offset,
    source[2],
  ]);
}

export function prepareSurfaceLighting(model, emitterSize = 1.6) {
  const meshes = [...model.components, ...(model.hardware || [])];
  const source = model.source;
  const samples = sourceSamples(source, emitterSize);
  model.surfaceEmitterSize = emitterSize;
  const triangles = [];
  for (const mesh of meshes) {
    const { indices, positions: p } = mesh;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3,
        b = indices[i + 1] * 3,
        c = indices[i + 2] * 3;
      if (Math.min(p[a + 2], p[b + 2], p[c + 2]) >= source[2] - 1e-7) continue;
      const min = [],
        max = [],
        u = [],
        v = [];
      for (let j = 0; j < 3; j++) {
        min[j] = Math.min(p[a + j], p[b + j], p[c + j]);
        max[j] = Math.max(p[a + j], p[b + j], p[c + j]);
        u[j] = p[b + j] - p[a + j];
        v[j] = p[c + j] - p[a + j];
      }
      // Only the ray origins change across the square die. Share the tree and
      // precompute the four sets of Möller–Trumbore coefficients per face.
      const coeff = [];
      for (const origin of samples) {
        const delta = [
          origin[0] - p[a],
          origin[1] - p[a + 1],
          origin[2] - p[a + 2],
        ];
        const q = cross(delta, u),
          h = cross(v, delta);
        coeff.push(...q, ...h, v[0] * q[0] + v[1] * q[1] + v[2] * q[2]);
      }
      triangles.push({ min, max, n: cross(v, u), coeff });
    }
  }
  function tree(faces) {
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (const f of faces)
      for (let j = 0; j < 3; j++) {
        min[j] = Math.min(min[j], f.min[j]);
        max[j] = Math.max(max[j], f.max[j]);
      }
    if (faces.length <= 12) return { min, max, faces };
    const widths = max.map((v, i) => v - min[i]);
    const axis = widths.indexOf(Math.max(...widths));
    faces.sort((a, b) => a.min[axis] + a.max[axis] - b.min[axis] - b.max[axis]);
    const middle = faces.length >> 1;
    return {
      min,
      max,
      left: tree(faces.slice(0, middle)),
      right: tree(faces.slice(middle)),
    };
  }
  const root = tree(triangles);
  function obstructed(node, d, inverse, k) {
    const source = samples[k];
    let lo = 1e-6,
      hi = 1 - 1e-6;
    for (let j = 0; j < 3; j++) {
      if (inverse[j] === 0) {
        if (source[j] < node.min[j] - 1e-7 || source[j] > node.max[j] + 1e-7)
          return false;
      } else {
        const a = (node.min[j] - source[j]) * inverse[j],
          b = (node.max[j] - source[j]) * inverse[j];
        lo = Math.max(lo, Math.min(a, b) - edgeTolerance);
        hi = Math.min(hi, Math.max(a, b) + edgeTolerance);
        if (lo > hi) return false;
      }
    }
    if (!node.faces)
      return (
        obstructed(node.left, d, inverse, k) ||
        obstructed(node.right, d, inverse, k)
      );
    for (const t of node.faces) {
      const det = t.n[0] * d[0] + t.n[1] * d[1] + t.n[2] * d[2];
      if (Math.abs(det) < 1e-10) continue;
      const coeff = t.coeff,
        i = k * 7;
      const hit = coeff[i + 6] / det;
      if (hit < 1e-6 || hit > 1 - 1e-6) continue;
      const a =
        (coeff[i + 3] * d[0] + coeff[i + 4] * d[1] + coeff[i + 5] * d[2]) / det;
      const b =
        (coeff[i] * d[0] + coeff[i + 1] * d[1] + coeff[i + 2] * d[2]) / det;
      if (
        a >= -edgeTolerance &&
        b >= -edgeTolerance &&
        a + b <= 1 + edgeTolerance
      )
        return true;
    }
    return false;
  }
  for (const mesh of meshes) {
    const p = mesh.positions,
      visibility = new Uint8Array(p.length / 3);
    const channels = new Uint8Array(visibility.length * 4);
    for (let i = 0; i < p.length; i += 3) {
      if (p[i + 2] >= source[2] - 1e-6) continue;
      const vertex = i / 3;
      let sum = 0;
      for (let k = 0; k < (emitterSize > 0 ? 4 : 1); k++) {
        const origin = samples[k];
        const d = [
          p[i] - origin[0],
          p[i + 1] - origin[1],
          p[i + 2] - origin[2],
        ];
        const inverse = d.map((v) => (Math.abs(v) < 1e-10 ? 0 : 1 / v));
        const weight = obstructed(root, d, inverse, k) ? 0 : 255;
        channels[vertex * 4 + k] = weight;
        sum += weight;
      }
      if (emitterSize > 0) visibility[vertex] = Math.round(sum / 4);
      else {
        visibility[vertex] = sum;
        channels.fill(sum, vertex * 4, vertex * 4 + 4);
      }
    }
    mesh.sourceSamples = channels;
    mesh.sourceVisibility = visibility;
  }
}

export function beamExponent(beamAngle = 120) {
  return (
    Math.log(0.5) /
    Math.log(Math.cos((Math.min(179, Math.max(1, beamAngle)) * Math.PI) / 360))
  );
}

// Relative to axial irradiance on the mounting wall at the same LED setting.
export function surfaceIrradiance(position, normal, source, exponent) {
  const x = source[0] - position[0],
    y = source[1] - position[1],
    z = source[2] - position[2];
  const d2 = x * x + y * y + z * z;
  if (z <= 0 || d2 < 1e-8) return 0;
  const inv = 1 / Math.sqrt(d2);
  const incidence = Math.max(
    0,
    (x * normal[0] + y * normal[1] + z * normal[2]) * inv,
  );
  return (incidence * Math.pow(z * inv, exponent) * source[2] ** 2) / d2;
}
