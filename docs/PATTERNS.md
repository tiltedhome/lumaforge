# Pattern authoring

A target mask is a function of wall x and y divided by the outer design radius. Positive x points right and positive y points up. An open sample requests transmitted light at that location. The Pattern view shows this request. Projection verifies the sampled, bridged solid and reports coverage lost to the housing, mechanical stack, or stencil repair.

| Preset | Construction |
| --- | --- |
| Radial fan | Eight widening sectors with adjustable opening, flare, sweep and rotation |
| Harmonic bloom | Curved polar petals with a tangential sweep and secondary harmonic |
| Aurora rosette | A single closed, rotationally symmetric polar curve |
| Spirograph | Hypotrochoid with symmetry-dependent inner frequency |
| Moon phases | Eight equally spaced lunar phases with right-lit waxing and left-lit waning silhouettes |
| Orbital resonance | Rotated eccentric orbital ellipses |
| Sunflower | Equal-area points separated by the golden angle |
| Voronoi cells | Boundaries between seeded planar sites |
| Flower of life | Intersecting circles on a triangular lattice |
| Winter branches | Bounded recursive branching with seeded angular variation |
| Noise labyrinth | Contours of warped, smooth periodic scalar fields |
| Wave interference | Superposition from two separated radial wave sources |
| Stencil lettering | Embedded 5 × 7 glyphs in straight or curved lines |
| Vector emblem | Built-in symbol or thresholded local artwork |
| Polar equation | User-authored polar, Cartesian, parametric, or implicit expression |

## Moon phases

At zero offset and rotation, the new moon occupies the dark position at twelve o’clock. The waxing crescent, first quarter, waxing gibbous, full moon, waning gibbous, last quarter and waning crescent follow clockwise. **Lunar phase offset** advances the lighting of all eight discs together. **Moon size** changes the disc diameter, and **Rotation** turns the arrangement on the wall. The setting represents a chosen design phase rather than the current astronomical date.

The exported default round and square sidewalls were independently decoded and simulated on a 288 × 288 wall grid against analytic phase silhouettes. At sixteen samples across the 1.6 mm emitter, silhouette IoU measured 0.98761 for round and 0.98703 for square. The new-moon position stayed dark in both shapes.

## Opening design

A fresh studio opens **Radial fan** in a 96 mm round side-exit housing. Saved projects keep their generator and settings. The Harmonic bloom example and the optical benchmark fixtures retain their original parameters.

The initial eight fan axes are at 5.625° plus multiples of 45°. Each window subtends 9° at its inner end and flares to 23.4° at its outer end. Its wall target spans radii 64.8 to 138.96 mm. At intermediate radii the angular width grows linearly. **Aperture width** and **Negative space** adjust the root span, **Density** adjusts the added flare, **Curvature** redistributes flare along the radius, and **Complexity** adds angular sweep. Symmetry sets the number of fans. Narrower apertures, larger emitters and off-axis mechanical obstructions can reduce contrast.

| Verification of the initial round design | Measured target/simulated silhouette IoU |
| --- | --- |
| Ideal point, 384 × 384 wall samples | 0.98997 |
| 1.6 mm emitter, four source samples, 384 × 384 wall | 0.97249 |
| 1.6 mm emitter, sixteen source samples, 512 × 512 wall | 0.98493 |

The comparisons include missed and stray light, using the 50% visibility threshold with a 167.04 mm wall half-extent. No requested pixels were hidden behind the housing in these fixtures. The physical sidewall has 2,872 open grid cells and needed no filled stencil cells for connectivity. Covering the entire perimeter extinguished the modeled projection; covering the rear changed zero light samples. These are numerical results from the generated mesh. Physical print tolerances, aperture transmission, wall reflectance and source calibration still require a prototype.

## Writing equations

Use explicit multiplication, radians, and parentheses for function arguments. The parser supports numeric constants, named variables, arithmetic, comparisons, and elementary functions including sin, cos, exp, sqrt, abs, pow, min, max and atan2. Scientific notation and the constants pi, e and tau are available. Variables θ, δ and π also have spelling aliases. Each expression accepts up to 256 characters, 96 tokens and 20 levels of nesting. Nonfinite samples produce a gap. Each curve has bounded angular resolution.

| Mode | Enter | Result |
| --- | --- | --- |
| Polar | `0.65 + 0.24*cos(k*theta)` | Radial waveform |
| Cartesian | `a*sin(k*x)+b` | Wall-space graph over x in [−1,1] |
| Parametric | `A*cos(2*t + delta)` and `B*sin(3*t)` | Lissajous curve traced over one turn |
| Implicit band | `x*x+y*y-0.42` | Samples near a zero level set |
| Implicit predicate | `sin(k*x)+cos(m*y)>c` | Filled region satisfying the inequality |

Expressions and imported artwork update after **Apply**. For equations, Ctrl+Enter or Command+Enter also applies changes. The equation parameters include a, b, c, k, m, A, B and delta. In implicit mode, a bare field, a definition such as `f(x,y) = x*x+y*y-0.42`, or an equality such as `x*x+y*y = 0.42` all describe the same zero contour. The width of an implicit band is a scalar-value tolerance, so scaling the entire expression changes its line width.

## Combining patterns

Open **Layer stack**, add a generator, and choose union, intersection, subtraction or exclusive or. Layers combine in list order. Each accepts rotation, scale, translation, symmetry and inversion. **Nest layers** applies a group of operations in the enclosing layer's coordinate frame. Apply layers to validate the stack and rebuild the lamp. The limit is twelve generator nodes including the root, with three nested levels. The JSON project preserves these operations and the seeded random state.

## Artwork and text

SVG imports retain flat geometric primitives, path data, fill/stroke and geometric transforms. Export text as paths and flatten styles in a vector editor. Embedded raster images, external references, scripts, filters and CSS are rejected. The decoder also accepts PNG and baseline/progressive JPEG, up to 2 MiB, four megapixels, and 4096 pixels per side. Artwork is composited on white, reduced to a grayscale mask up to 256 pixels per side, and embedded in the project. Threshold controls how dark a sample must be to open the stencil. Under **Refine artwork**, smoothing applies a box blur before thresholding, and minimum island area removes small four-connected groups of open pixels. These operations use pixels in the embedded mask. Pixel sampling also limits vector detail.

The embedded text alphabet supports Latin A–Z, digits, spaces and common punctuation. Text uses up to four lines of 32 characters. Lay out one or two short lines for large, legible strokes around the hardware silhouette. For other scripts and typefaces, import outlined glyphs as SVG artwork. Inspect the realized projection before printing.
