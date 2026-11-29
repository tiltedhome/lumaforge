# Viewport geometry and photometry

Both the interactive GPU path and the software fallback use one right-handed, millimetre-based coordinate system with positive Y upward and the wall on z = 0. The indexed arrays supplied by the geometry engine drive the housing, cap, mount and physical hardware preview. The wall samples the forward solver's linear irradiance raster. Row zero corresponds to positive Y. Camera orbit and pan preserve this world-space registration. LED switching and exposure affect the display without changing the export.

The display maps linear irradiance through a fixed exposure and compressive tone curve. This produces an inspection image with relative intensity. Absolute lux and material spectral reflectance require hardware measurements. Wall grain, ambient contact shading and surface highlights describe the rendered material. They are excluded from optical mask comparisons.

The GPU path requires WebGL 2. A canvas software renderer uses the same triangles, camera projection and solver raster on browsers without WebGL 2. Pointer, wheel and keyboard changes request a frame on demand. The scene remains idle between changes. Geometry and the irradiance texture upload only when their identities change.

## Controls

Drag to orbit, Shift-drag or right-drag to pan, and use the wheel to zoom. Two fingers pan and zoom together. Arrow keys orbit the focused viewer. Plus and minus zoom, and Home restores the initial camera. Click the centre button in Projection to switch the light.
