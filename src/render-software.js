import { irradianceLevels, sampleIrradiance } from "./wall-sampling.js";
import {
  beamExponent,
  sourceSamples,
  surfaceIrradiance,
} from "./surface-light.js";
import { coat, lightColor, meshesForScene } from "./render-materials.js";

function clampByte(x) {
  return Math.max(0, Math.min(255, x * 255));
}

function shadeWall(pixels, camera, state, levels) {
  const { width, height, right, up, normal, origin, perspectiveFactor, scale } =
    camera;
  const { illumination, project, view } = state;
  const data = illumination?.data || illumination?.irradiance;
  const palette = coat(project),
    radius = (project.diameter || 96) / 2;
  if (view === "model" && Math.abs(normal[2]) < 1e-6) {
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = 26;
      pixels[i + 1] = 27;
      pixels[i + 2] = 25;
      pixels[i + 3] = 255;
    }
    return;
  }
  const light = palette.light,
    highlight = light.map(Math.sqrt),
    wall = palette.wall.map(
      (v) => v * (0.34 + 0.52 * Math.sqrt(palette.ambient)),
    );
  const extent = illumination?.extent || 160,
    texWidth = illumination?.width || 0;
  const model = view === "model",
    led = project.led !== false && !model && !!data;
  for (let y = 0; y < height; y++) {
    const v = (height / 2 - y - 0.5) / scale;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5 - width / 2) / scale;
      const tz = right[2] * u + up[2] * v;
      const depth = -(origin[2] + tz) / (normal[2] - tz * perspectiveFactor),
        w = 1 - depth * perspectiveFactor;
      const px = origin[0] + (right[0] * u + up[0] * v) * w + depth * normal[0];
      const py = origin[1] + (right[1] * u + up[1] * v) * w + depth * normal[1];
      let intensity = 0;
      if (led) {
        const uf = 0.5 + px / (2 * extent),
          vf = 0.5 - py / (2 * extent);
        // Area of one screen pixel on the wall from the ray-plane Jacobian.
        // sqrt(area) gives a rotation-independent isotropic sample footprint.
        const incidence = Math.abs(normal[2] - tz * perspectiveFactor);
        const footprint =
          (Math.abs(w) * texWidth) /
          (2 * extent * scale * Math.sqrt(Math.max(1e-8, incidence)));
        const lod = footprint > 1 ? Math.log2(footprint) : 0;
        const e = sampleIrradiance(levels, uf, vf, lod);
        intensity =
          1 - Math.exp(-29 * Math.sqrt(Math.max(0, e) * palette.exposure));
      }
      const radial = Math.hypot(px - 0.17 * radius, py + 0.3 * radius) / radius;
      const shade =
        0.9 + 0.22 * Math.min(1, Math.max(0, (radial - 0.55) / 1.12));
      const noise =
        (Math.imul(Math.floor(px * 3.2), 2654435761) ^
          Math.imul(Math.floor(py * 3.2), 1597334677)) >>>
        24;
      const grit = (noise / 255) * 0.018;
      const dot =
        model &&
        Math.hypot(
          px - Math.round(px / 10) * 10,
          py - Math.round(py / 10) * 10,
        ) < 0.45;
      const i = 4 * (y * width + x),
        k = intensity * intensity * 0.85;
      for (let c = 0; c < 3; c++) {
        const base = model
          ? (dot ? 0.25 : 0.117) + grit
          : wall[c] * shade + grit;
        const tint = light[c] * (1 - k) + highlight[c] * k;
        pixels[i + c] = clampByte(base * (1 - intensity) + tint * intensity);
      }
      pixels[i + 3] = 255;
    }
  }
}

function rasterMesh(item, camera, state, pixels, zBuffer) {
  const { mesh, color, offset, transparent } = item,
    { positions, indices } = mesh;
  const { right, up, normal, origin, width, height, scale, perspectiveFactor } =
    camera;
  const projected = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] - origin[0],
      y = positions[i + 1] - origin[1],
      z = positions[i + 2] + offset - origin[2];
    const depth = x * normal[0] + y * normal[1] + z * normal[2],
      w = 1 - depth * perspectiveFactor;
    projected[i] = width / 2 + ((x * right[0] + z * right[2]) * scale) / w;
    projected[i + 1] =
      height / 2 - ((x * up[0] + y * up[1] + z * up[2]) * scale) / w;
    projected[i + 2] = depth / w;
  }
  const lit =
    state.view === "projection" &&
    state.project.led !== false &&
    !!mesh.sourceSamples;
  const samples = lit
      ? sourceSamples(state.geometry.source, state.geometry.surfaceEmitterSize)
      : [],
    exponent = beamExponent(state.project.beamAngle);
  const gain = (state.project.brightness ?? 1) * (state.project.exposure ?? 1);
  const emitted = lightColor(state.project.temperature);
  const wire = state.view === "model" && state.settings.wireframe;
  const section = state.view === "model" && state.settings.section;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3,
      b = indices[t + 1] * 3,
      c = indices[t + 2] * 3;
    const ax = projected[a],
      ay = projected[a + 1],
      bx = projected[b],
      by = projected[b + 1],
      cx = projected[c],
      cy = projected[c + 1];
    const determinant = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(determinant) < 0.001) continue;
    const xMin = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)),
      xMax = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const yMin = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)),
      yMax = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    if (xMin > xMax || yMin > yMax) continue;
    const ux = positions[b] - positions[a],
      uy = positions[b + 1] - positions[a + 1],
      uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a],
      vy = positions[c + 1] - positions[a + 1],
      vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
    const radius =
      ((state.project.shape === "square"
        ? state.project.width
        : state.project.diameter) || 96) / 2;
    const centerX = (positions[a] + positions[b] + positions[c]) / 3,
      centerY = (positions[a + 1] + positions[b + 1] + positions[c + 1]) / 3;
    const keyX = 0.98 * radius - centerX,
      keyY = -1.32 * radius - centerY,
      keyZ = 1.46 * radius;
    const keyLength = Math.hypot(keyX, keyY, keyZ);
    const blend =
      mesh.name === "Front cap" && nz * inv > 0.64
        ? Math.min(0.94, 0.4 / camera.scale)
        : 0;
    const normalX = nx * inv * (1 - blend),
      normalY = ny * inv * (1 - blend),
      normalZ = nz * inv * (1 - blend) + blend;
    const diffuse = Math.max(
      0,
      (keyX * normalX + keyY * normalY + keyZ * normalZ) / keyLength,
    );
    const halfX = keyX / keyLength + normal[0],
      halfY = keyY / keyLength + normal[1],
      halfZ = keyZ / keyLength + normal[2];
    const specular =
      Math.pow(
        Math.max(
          0,
          (halfX * normalX + halfY * normalY + halfZ * normalZ) /
            Math.hypot(halfX, halfY, halfZ),
        ),
        12,
      ) * 0.11;
    const studio = Math.max(
      0,
      Math.min(1, 0.55 + (0.38 * (centerY - centerX)) / radius),
    );
    const shade =
      0.24 +
      0.78 * diffuse +
      0.15 * Math.sqrt(state.project.ambient ?? 0.25) +
      studio * 0.18;
    let incident = 0;
    if (lit) {
      const center = [
        centerX,
        centerY,
        (positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3,
      ];
      const normal = [nx * inv, ny * inv, nz * inv];
      for (let k = 0; k < 4; k++) {
        const values = mesh.sourceSamples;
        const visibility =
          (values[indices[t] * 4 + k] +
            values[indices[t + 1] * 4 + k] +
            values[indices[t + 2] * 4 + k]) /
          765;
        if (visibility > 0)
          incident +=
            (gain *
              visibility *
              surfaceIrradiance(center, normal, samples[k], exponent)) /
            4;
      }
    }
    const albedo = Math.max(...color);
    const intensity =
      incident > 0
        ? 1 - Math.exp(-29 * Math.sqrt((incident * albedo) / 0.255))
        : 0;
    const faceColor = color.map((v, i) => {
      const base = v * shade + specular;
      if (!intensity) return clampByte(base);
      const tint = emitted[i] * Math.sqrt(v / Math.max(0.0001, albedo));
      const high = intensity * intensity * 0.85;
      const lit = tint * (1 - high) + Math.sqrt(tint) * high;
      return clampByte(base * (1 - intensity) + lit * intensity);
    });
    const edgeLimit = wire
      ? (Math.max(Math.hypot(bx - ax, by - ay), Math.hypot(cx - ax, cy - ay)) *
          0.5) /
        Math.abs(determinant)
      : 0;
    for (let y = yMin; y <= yMax; y++)
      for (let x = xMin; x <= xMax; x++) {
        const vx = x + 0.5 - ax,
          vy = y + 0.5 - ay;
        const wb = (vx * (cy - ay) - vy * (cx - ax)) / determinant,
          wc = ((bx - ax) * vy - (by - ay) * vx) / determinant,
          wa = 1 - wb - wc;
        if (Math.min(wa, wb, wc) < -1e-7) continue;
        if (
          section &&
          wa * positions[a] + wb * positions[b] + wc * positions[c] > 0
        )
          continue;
        const depth =
            wa * projected[a + 2] +
            wb * projected[b + 2] +
            wc * projected[c + 2],
          p = y * width + x;
        if (depth < zBuffer[p]) continue;
        let rgb =
          wire && Math.min(wa, wb, wc) < edgeLimit
            ? [171, 194, 183]
            : faceColor;
        if (item.button && normalZ > 0.9) {
          const buttonRadius = (state.project.buttonDiameter || 14) * 0.5;
          const qx =
            (wa * positions[a] + wb * positions[b] + wc * positions[c]) /
            buttonRadius;
          const qy =
            (wa * positions[a + 1] +
              wb * positions[b + 1] +
              wc * positions[c + 1]) /
            buttonRadius;
          const arc =
            qy > 0 && Math.abs(qx) < 0.11
              ? 1
              : Math.abs(Math.hypot(qx, qy) - 0.3) - 0.035;
          const bar =
            Math.hypot(qx, qy - Math.max(0.05, Math.min(0.39, qy))) - 0.04;
          const ink = Math.max(
            0,
            Math.min(1, 0.5 - Math.min(arc, bar) * camera.scale * buttonRadius),
          );
          rgb = rgb.map((v, k) => v * 0.68 + ink * [133, 125, 107][k]);
        }
        for (let k = 0; k < 3; k++)
          pixels[p * 4 + k] = transparent
            ? 0.32 * rgb[k] + 0.68 * pixels[p * 4 + k]
            : rgb[k];
        if (!transparent) zBuffer[p] = depth;
      }
  }
}

export function softwareBackend(context) {
  let frame, zBuffer, field, levels;
  return {
    paint(state, camera) {
      if (frame?.width !== camera.width || frame?.height !== camera.height) {
        frame = context.createImageData(camera.width, camera.height);
        zBuffer = new Float32Array(camera.width * camera.height);
      }
      if (!levels || field !== state.illumination) {
        field = state.illumination;
        levels = irradianceLevels(field);
      }
      shadeWall(frame.data, camera, state, levels);
      zBuffer.fill(-Infinity);
      for (const item of meshesForScene(state).sort(
        (a, b) => Number(a.transparent) - Number(b.transparent),
      ))
        rasterMesh(item, camera, state, frame.data, zBuffer);
      context.putImageData(frame, 0, 0);
    },
    dispose() {
      field = levels = null;
      frame = null;
      zBuffer = null;
    },
  };
}
