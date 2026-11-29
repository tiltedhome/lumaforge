// Offline, independent narrow-phase triangle audit (coordinates in millimeters).
const tolerance = 1e-5;
const difference = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const vertices = [0, 1, 2];

function bounds(points) {
  return {
    lo: vertices.map((k) => Math.min(...points.map((p) => p[k]))),
    hi: vertices.map((k) => Math.max(...points.map((p) => p[k]))),
  };
}

function tree(items) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const t of items)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(t.lo[k], lo[k]);
      hi[k] = Math.max(t.hi[k], hi[k]);
    }
  const n = { lo, hi, size: items.length };
  if (items.length <= 8) return { ...n, items };
  const width = difference(hi, lo),
    axis = width.indexOf(Math.max(...width));
  items.sort((a, b) => a.lo[axis] + a.hi[axis] - b.lo[axis] - b.hi[axis]);
  const mid = Math.floor(items.length / 2);
  return {
    ...n,
    left: tree(items.slice(0, mid)),
    right: tree(items.slice(mid)),
  };
}

function disjoint(a, b) {
  return vertices.some(
    (k) => a.lo[k] > b.hi[k] + tolerance || b.lo[k] > a.hi[k] + tolerance,
  );
}
function sameSide(ds) {
  return Math.min(...ds) > tolerance || Math.max(...ds) < -tolerance;
}

// Two coplanar faces overlap in area only when no in-plane edge normal separates them.
function coplanarOverlap(a, b) {
  for (const face of [a, b]) {
    for (let k = 0; k < 3; k++) {
      const axis = cross(face.n, difference(face.p[(k + 1) % 3], face.p[k]));
      const norm = Math.hypot(...axis);
      const x = a.p.map((p) => dot(p, axis)),
        y = b.p.map((p) => dot(p, axis));
      if (
        Math.min(Math.max(...x), Math.max(...y)) -
          Math.max(Math.min(...x), Math.min(...y)) <=
        tolerance * norm
      )
        return false;
    }
  }
  return true;
}

function cutInterval(face, ds, axis) {
  const points = [];
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3,
      a = ds[i],
      b = ds[j];
    const u = dot(face.p[i], axis),
      v = dot(face.p[j], axis);
    if (Math.abs(a) < 1e-12) points.push(u);
    if ((a > 0 && b < 0) || (a < 0 && b > 0))
      points.push(u + ((v - u) * a) / (a - b));
  }
  return [Math.min(...points), Math.max(...points)];
}

function crosses(a, b) {
  if (disjoint(a, b)) return false;
  const da = a.p.map((p) => dot(difference(p, b.p[0]), b.n));
  if (sameSide(da)) return false;
  const db = b.p.map((p) => dot(difference(p, a.p[0]), a.n));
  if (sameSide(db)) return false;
  const line = cross(a.n, b.n),
    length = Math.hypot(...line);
  if (Math.max(...da.map(Math.abs), ...db.map(Math.abs)) <= tolerance)
    return coplanarOverlap(a, b);
  if (length < 1e-9) return false;
  // A shared indexed edge is the expected intersection of adjacent non-coplanar faces.
  if (a.ids.filter((i) => b.ids.includes(i)).length === 2) return false;
  const axis = line.map((v) => v / length);
  const x = cutInterval(a, da, axis),
    y = cutInterval(b, db, axis);
  return Math.min(x[1], y[1]) - Math.max(x[0], y[0]) > tolerance;
}

export function auditSurface(mesh, limit = 10) {
  const faces = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ids = Array.from(mesh.indices.slice(i, i + 3));
    const p = ids.map((id) =>
      Array.from(mesh.positions.slice(id * 3, id * 3 + 3)),
    );
    const normal = cross(difference(p[1], p[0]), difference(p[2], p[0]));
    const length = Math.hypot(...normal);
    if (!length) continue;
    faces.push({
      ...bounds(p),
      p,
      ids,
      index: i / 3,
      n: normal.map((x) => x / length),
    });
  }
  const collisions = [];
  function visit(a, b) {
    if (collisions.length >= limit || disjoint(a, b)) return;
    if (a.items && b.items) {
      for (const x of a.items)
        for (const y of b.items) {
          if (collisions.length >= limit) return;
          if ((a !== b || x.index < y.index) && crosses(x, y))
            collisions.push([x.index, y.index]);
        }
    } else if (a === b) {
      visit(a.left, a.left);
      visit(a.left, a.right);
      visit(a.right, a.right);
    } else if (a.left && (a.size >= b.size || !b.left)) {
      visit(a.left, b);
      visit(a.right, b);
    } else {
      visit(a, b.left);
      visit(a, b.right);
    }
  }
  const root = tree(faces);
  visit(root, root);
  return collisions;
}
