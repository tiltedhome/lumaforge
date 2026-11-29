// All dimensions are in millimetres. See docs/optics.md for units and model limits.
const CLIP_EPSILON = 1e-6;

function clipAtZ(polygon, z, keepBelow) {
  const result = [];
  let previous = polygon[polygon.length - 1];
  for (const current of polygon) {
    const inside = keepBelow ? current[2] <= z : current[2] >= z;
    const previousInside = keepBelow ? previous[2] <= z : previous[2] >= z;
    if (inside !== previousInside) {
      const t = (z - previous[2]) / (current[2] - previous[2]);
      result.push([
        previous[0] + t * (current[0] - previous[0]),
        previous[1] + t * (current[1] - previous[1]),
        z,
      ]);
    }
    if (inside) result.push(current);
    previous = current;
  }
  return result;
}

// Coordinates use integer pixel centers. Closed edges ensure that the
// diagonal shared by two adjacent opaque triangles cannot leak a ray.
function shadeTriangle(blocked, width, ax, ay, bx, by, cx, cy, height = width) {
  if (ay > by) {
    [ay, by] = [by, ay];
    [ax, bx] = [bx, ax];
  }
  if (by > cy) {
    [by, cy] = [cy, by];
    [bx, cx] = [cx, bx];
  }
  if (ay > by) {
    [ay, by] = [by, ay];
    [ax, bx] = [bx, ax];
  }
  const first = Math.max(0, Math.ceil(ay));
  const last = Math.min(height - 1, Math.floor(cy));
  if (first > last || ay === cy) return;
  const longSlope = (cx - ax) / (cy - ay);
  const upperSlope = by === ay ? 0 : (bx - ax) / (by - ay);
  const lowerSlope = cy === by ? 0 : (cx - bx) / (cy - by);
  for (let y = first; y <= last; y++) {
    const longX = ax + (y - ay) * longSlope;
    const shortX =
      y < by || by === cy
        ? ax + (y - ay) * upperSlope
        : bx + (y - by) * lowerSlope;
    const start = Math.max(0, Math.ceil(Math.min(longX, shortX) - 1e-8));
    const end = Math.min(width - 1, Math.floor(Math.max(longX, shortX) + 1e-8));
    if (end >= start) blocked.fill(1, y * width + start, y * width + end + 1);
  }
}

function castMesh(mesh, source, blocked, width, extent) {
  const { positions, indices } = mesh;
  const [sx, sy, sz] = source;
  const scale = width / (2 * extent),
    origin = (width - 1) / 2;
  const vertexCount = positions.length / 3;
  const px = new Float64Array(vertexCount),
    py = new Float64Array(vertexCount);
  const side = new Int8Array(vertexCount);
  let insideCount = 0,
    belowCount = 0;
  for (let i = 0; i < vertexCount; i++) {
    const z = positions[3 * i + 2];
    if (z > sz - CLIP_EPSILON) {
      side[i] = 1;
      continue;
    }
    if (z < 0) {
      side[i] = -1;
      belowCount++;
      continue;
    }
    insideCount++;
    const magnification = sz / (sz - z);
    px[i] = origin + scale * (sx + magnification * (positions[3 * i] - sx));
    py[i] = origin - scale * (sy + magnification * (positions[3 * i + 1] - sy));
  }
  if (insideCount === 0 && (!belowCount || belowCount === vertexCount)) return;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2];
    if (side[a] === side[b] && side[b] === side[c]) {
      if (!side[a])
        shadeTriangle(blocked, width, px[a], py[a], px[b], py[b], px[c], py[c]);
      continue;
    }
    let polygon = [a, b, c].map((v) => [
      positions[3 * v],
      positions[3 * v + 1],
      positions[3 * v + 2],
    ]);
    if (side[a] < 0 || side[b] < 0 || side[c] < 0)
      polygon = clipAtZ(polygon, 0, false);
    if (side[a] > 0 || side[b] > 0 || side[c] > 0)
      polygon = clipAtZ(polygon, sz - CLIP_EPSILON, true);
    const screen = polygon.map(([x, y, z]) => [
      origin + scale * (sx + ((x - sx) * sz) / (sz - z)),
      origin - scale * (sy + ((y - sy) * sz) / (sz - z)),
    ]);
    for (let j = 1; j < screen.length - 1; j++) {
      shadeTriangle(
        blocked,
        width,
        ...screen[0],
        ...screen[j],
        ...screen[j + 1],
      );
    }
  }
}

function finite(value, fallback, min, max) {
  return Number.isFinite(value)
    ? Math.max(min, Math.min(value, max))
    : fallback;
}

export function renderProjection(model, options = {}) {
  const source = options.source ?? model.source;
  if (
    !source ||
    source.length !== 3 ||
    !source.every(Number.isFinite) ||
    source[2] <= CLIP_EPSILON
  ) {
    throw new RangeError(
      "The emitter must lie above the wall at a finite position.",
    );
  }
  const width = Math.round(finite(options.resolution, 256, 8, 1024));
  const extent = finite(
    options.extent,
    model.mask?.wallRadius || 160,
    1,
    10000,
  );
  const emitter = finite(options.emitterSize, 1.6, 0, 12);
  const grid = emitter
    ? Math.round(Math.sqrt(finite(options.samples, 1, 1, 64)))
    : 1;
  const samples = grid * grid;
  const brightness = finite(options.brightness, 1, 0, 100);
  const beam = (finite(options.beamAngle, 120, 1, 179) * Math.PI) / 360;
  const exponent = Math.log(0.5) / Math.log(Math.cos(beam));
  const data = new Float32Array(width * width),
    visibility = new Float32Array(data.length);
  const components = [...model.components, ...(model.hardware ?? [])];
  const blocked = new Uint8Array(data.length);
  const dz2 = source[2] * source[2],
    pitch = (2 * extent) / width;
  const weightsX = new Float64Array(width);
  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const sx = source[0] + ((col + 0.5) / grid - 0.5) * emitter;
      const sy = source[1] + ((row + 0.5) / grid - 0.5) * emitter;
      blocked.fill(0);
      for (const component of components)
        castMesh(component, [sx, sy, source[2]], blocked, width, extent);
      for (let x = 0; x < width; x++)
        weightsX[x] = ((x + 0.5) * pitch - extent - sx) ** 2;
      for (let y = 0; y < width; y++) {
        const heightTerm = dz2 + (extent - (y + 0.5) * pitch - sy) ** 2;
        for (let x = 0; x < width; x++) {
          const i = y * width + x;
          if (blocked[i]) continue;
          const cosSquared = dz2 / (heightTerm + weightsX[x]);
          data[i] +=
            (brightness * cosSquared ** ((exponent + 3) / 2)) / samples;
          visibility[i] += 1 / samples;
        }
      }
    }
  }
  let peak = 0;
  for (const intensity of data) peak = Math.max(peak, intensity);
  return {
    width,
    height: width,
    extent,
    data,
    irradiance: data,
    visibility,
    samples,
    peak,
  };
}

// Classify wall-space transmission. Lost pixels may have several causes;
// identifying a particular obstacle requires a separate ablation render.
// map values: 0 unrequested/unlit, 1 achieved, 2 lost, 3 stray,
// 4 desired behind the lamp, 5 other wall hidden behind the lamp,
// 6 missed target within the nominal point-source footprint of a repair cell.
export function analyzeProjection(image, targetInWallMm, options = {}) {
  const map = new Uint8Array(image.visibility.length);
  const bridgeMask = new Uint8Array(map.length);
  const scaleX = image.width / (2 * image.extent),
    scaleY = image.height / (2 * image.extent);
  for (const quad of options.bridgeWallQuads ?? []) {
    const [ax, ay, bx, by, cx, cy, dx, dy] = quad.map((v, i) =>
      i % 2
        ? (image.extent - v) * scaleY - 0.5
        : (image.extent + v) * scaleX - 0.5,
    );
    shadeTriangle(
      bridgeMask,
      image.width,
      ax,
      ay,
      bx,
      by,
      cx,
      cy,
      image.height,
    );
    shadeTriangle(
      bridgeMask,
      image.width,
      ax,
      ay,
      cx,
      cy,
      dx,
      dy,
      image.height,
    );
  }
  let bridgeLoss = 0;
  const footprint = options.footprint ?? (() => false);
  const threshold = finite(options.threshold, 0.5, 0.001, 1);
  let desired = 0,
    achieved = 0,
    lost = 0,
    stray = 0,
    occluded = 0;
  for (let row = 0; row < image.height; row++) {
    const y = image.extent * (1 - (2 * (row + 0.5)) / image.height);
    for (let col = 0; col < image.width; col++) {
      const x = image.extent * ((2 * (col + 0.5)) / image.width - 1);
      const i = row * image.width + col;
      const requested = targetInWallMm(x, y);
      if (requested) desired++;
      if (footprint(x, y)) {
        map[i] = requested ? 4 : 5;
        if (requested) occluded++;
      } else if (image.visibility[i] >= threshold) {
        map[i] = requested ? 1 : 3;
        if (requested) achieved++;
        else stray++;
      } else if (requested) {
        map[i] = bridgeMask[i] ? 6 : 2;
        if (bridgeMask[i]) bridgeLoss++;
        lost++;
      }
    }
  }
  const union = achieved + lost + stray;
  return {
    map,
    desired,
    achieved,
    lost,
    stray,
    occluded,
    bridgeLoss,
    visibleIoU: union ? achieved / union : null,
  };
}
