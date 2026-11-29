import { geometryDimensions } from "./geometry.js";

// Wall-plane distances along the +X principal axis, all lengths in mm.
// A stroke guide budgets one printable, sampled feature plus the full spread
// of the effective square emitter. See docs/optics.md for interpretation.
export function projectionDetail(
  project = {},
  geometry = null,
  targetRadiusMm = null,
) {
  const dims = geometryDimensions(project);
  const innerReachMm = dims.innerWallRadius;
  const outerReachMm = dims.wallRadius;
  const nozzleMm = project.nozzle ?? 0.4;
  const layerHeightMm = project.layerHeight ?? 0.2;
  const sourceWidthMm = project.emitterSize ?? 1.6;
  const beamAngle = project.beamAngle ?? 120;
  const cosineExponent =
    Math.log(0.5) / Math.log(Math.cos((beamAngle * Math.PI) / 360));
  const sideDown = project.printOrientation === "side";
  // On the X principal axis a sleeve's tangent runs along Y. For an X-down
  // print the axial Z and tangent Y dimensions both lie in the print bed.
  const radialProcessMm =
    dims.sidewall && !sideDown
      ? 2 * layerHeightMm
      : !dims.sidewall && sideDown
        ? 2 * layerHeightMm
        : 2 * nozzleMm;
  const radialFeatureMm = Math.max(dims.minFeature, radialProcessMm);
  const tangentFeatureMm = Math.max(dims.minFeature, 2 * nozzleMm);
  const rows = geometry?.mask?.rows;
  const sectors = geometry?.mask?.sectors;
  const gridRadialMm =
    rows > 0 ? (2 * (outerReachMm - innerReachMm)) / rows : 0;
  const corner = Math.max(0, Math.min(dims.radius, dims.cornerRadius));
  const cornerReachMm =
    dims.shape === "square"
      ? (outerReachMm * ((dims.radius - corner) * Math.SQRT2 + corner)) /
        dims.radius
      : outerReachMm;

  function at(radiusMm) {
    const innerSkinRadius = dims.radius - dims.thickness;
    // The skin nearer the die gives the greatest magnification and penumbra.
    const magnification = dims.sidewall
      ? radiusMm / innerSkinRadius
      : dims.emitterZ / (dims.emitterZ - dims.zNear);
    const radialMagnification = dims.sidewall
      ? (radiusMm * radiusMm) / (dims.emitterZ * innerSkinRadius)
      : magnification;
    const penumbraMm = sourceWidthMm * (magnification - 1);
    const gridTangentialMm =
      sectors > 0 ? 2 * radiusMm * ((2 * Math.PI) / sectors) : 0;
    const offAxis = Math.atan2(radiusMm, dims.emitterZ);
    return {
      radiusMm,
      insideReach: true,
      penumbraMm,
      radialDetailMm:
        Math.max(radialFeatureMm * radialMagnification, gridRadialMm) +
        penumbraMm,
      tangentialDetailMm:
        Math.max(tangentFeatureMm * magnification, gridTangentialMm) +
        penumbraMm,
      radialMagnification,
      tangentialMagnification: magnification,
      radialPrintMm: radialFeatureMm * radialMagnification,
      tangentialPrintMm: tangentFeatureMm * magnification,
      gridRadialMm,
      gridTangentialMm,
      offAxisDeg: (offAxis * 180) / Math.PI,
      relativeIrradiance: Math.cos(offAxis) ** (cosineExponent + 3),
    };
  }

  return {
    innerReachMm,
    outerReachMm,
    cornerReachMm,
    sourceWidthMm,
    nozzleMm,
    layerHeightMm,
    minFeatureMm: dims.minFeature,
    gridIncluded: rows > 0 && sectors > 0,
    near: at(innerReachMm),
    far: at(outerReachMm),
    atRadius:
      Number.isFinite(targetRadiusMm) &&
      targetRadiusMm >= innerReachMm &&
      targetRadiusMm <= outerReachMm
        ? at(targetRadiusMm)
        : null,
  };
}
