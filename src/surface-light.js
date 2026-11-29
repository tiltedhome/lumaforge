// Direct-source visibility on the printed and hardware vertices. The optical
// wall solver independently integrates the finite emitter over wall pixels.
export function prepareSurfaceLighting(model) {
  const meshes = [...model.components, ...(model.hardware || [])];
  const source = model.source;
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
        v = [],
        s = [];
      for (let j = 0; j < 3; j++) {
        min[j] = Math.min(p[a + j], p[b + j], p[c + j]);
        max[j] = Math.max(p[a + j], p[b + j], p[c + j]);
        u[j] = p[b + j] - p[a + j];
        v[j] = p[c + j] - p[a + j];
        s[j] = source[j] - p[a + j];
      }
      const cross = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];
      const q = cross(s, u),
        h = cross(v, s),
        n = cross(v, u);
      // Möller–Trumbore numerators for one fixed emitter origin.
      triangles.push({
        min,
        max,
        q,
        h,
        n,
        d: v[0] * q[0] + v[1] * q[1] + v[2] * q[2],
      });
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
  function obstructed(node, d) {
    let lo = 1e-6,
      hi = 1 - 1e-6;
    for (let j = 0; j < 3; j++) {
      if (Math.abs(d[j]) < 1e-10) {
        if (source[j] < node.min[j] - 1e-7 || source[j] > node.max[j] + 1e-7)
          return false;
      } else {
        const a = (node.min[j] - source[j]) / d[j],
          b = (node.max[j] - source[j]) / d[j];
        lo = Math.max(lo, Math.min(a, b) - 1e-8);
        hi = Math.min(hi, Math.max(a, b) + 1e-8);
        if (lo > hi) return false;
      }
    }
    if (!node.faces)
      return obstructed(node.left, d) || obstructed(node.right, d);
    for (const t of node.faces) {
      const det = t.n[0] * d[0] + t.n[1] * d[1] + t.n[2] * d[2];
      if (Math.abs(det) < 1e-10) continue;
      const hit = t.d / det;
      if (hit < 1e-6 || hit > 1 - 1e-6) continue;
      const a = (t.h[0] * d[0] + t.h[1] * d[1] + t.h[2] * d[2]) / det;
      const b = (t.q[0] * d[0] + t.q[1] * d[1] + t.q[2] * d[2]) / det;
      if (a >= -1e-8 && b >= -1e-8 && a + b <= 1 + 1e-8) return true;
    }
    return false;
  }
  for (const mesh of meshes) {
    const p = mesh.positions,
      visibility = new Uint8Array(p.length / 3);
    for (let i = 0; i < p.length; i += 3) {
      if (p[i + 2] >= source[2] - 1e-6) continue;
      const d = [p[i] - source[0], p[i + 1] - source[1], p[i + 2] - source[2]];
      visibility[i / 3] = obstructed(root, d) ? 0 : 255;
    }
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
