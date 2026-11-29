# Direct-emission optical model

The wall is z = 0 mm. Positive z points out of the wall. A single planar emitter at S faces toward negative z. The heat spreader and electronics occupy explicitly modeled positions. One direct optical path avoids reflector losses and unknown commercial reflector profiles. Light reflected or scattered by plastic is outside this model.

A wall point P corresponds to R(t) = S + t(P − S). For a horizontal aperture plane at height z, t = (S.z − z)/S.z. A taper with the same t-dependent scale on both faces preserves a ray bundle through its entire thickness. At S.z = 32 mm and z = 24 mm, a point on the mask projects with 4× linear magnification.

For verification the solver projects every triangle of each printable and hardware mesh from an emitter sample onto the wall. A triangle overlapping the pixel center obstructs that ray. Triangles crossing the source or wall plane are clipped before perspective division. This equivalence to segment–triangle intersection assumes opaque, two-sided facets, no refraction, and a planar wall. An independent segment–triangle implementation in the tests verifies shadows when facets cross the source plane.

The specified beam angle is the full width at half maximum. Emission follows cos(theta)^m, where m = log(0.5)/log(cos(beamAngle/2)). Irradiance includes a wall incidence cosine and inverse-square distance attenuation. Values are relative to an unobstructed on-axis pixel at the nominal emitter height, with a dimensionless brightness multiplier. Rendering exposure and wall color are display transforms. No calibrated lumen output, absolute lux, or thermal conclusion follows from this model.

Precision uses equal-area samples of a uniformly emitting square die. A preview uses the die center. Geometry remains identical between modes. Pixel-center sampling and finite quadrature introduce spatial aliasing and banding near small apertures. The finite-source regression compares visibility to an independently integrated rectangular source across a straight edge.
