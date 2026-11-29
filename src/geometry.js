// Right-handed millimetres. The wall is z=0 and the emitter faces -z.
export function rayAtPlane(source, target, planeZ) {
  const t = (planeZ - source[2]) / (target[2] - source[2]);
  if (!Number.isFinite(t) || t < 0 || t > 1) return null;
  return [source[0] + t * (target[0] - source[0]), source[1] + t * (target[1] - source[1]), planeZ];
}
