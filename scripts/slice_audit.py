"""Independent horizontal section audit of a binary STL in millimeters.

At the midpoint of every requested print layer, intersect the exported triangles
with the slicing plane. Match section endpoints by the two original vertices of
the crossed edge. This avoids using a rounding grid to close a broken contour.
"""
import bisect
import collections
import json
import math
from pathlib import Path
import struct
import sys


def audit(path, layer_height):
    data = Path(path).read_bytes()
    count, = struct.unpack_from('<I', data, 80)
    if len(data) != 84 + 50 * count or not 0 < layer_height <= 1:
        raise ValueError('Expected binary STL and layer height in (0, 1] mm.')
    triangles = []
    heights = set()
    for rec in struct.iter_unpack('<12fH', data[84:]):
        points = [rec[3:6], rec[6:9], rec[9:12]]
        triangles.append((points, rec[:3]))
        heights.update(p[2] for p in points)
    bottom, top = min(heights), max(heights)
    layers = math.ceil((top - bottom) / layer_height)
    if not 1 <= layers <= 4000:
        raise ValueError('Layer count outside audit range.')
    planes, thicknesses = [], []
    for i in range(layers):
        z0 = bottom + i * layer_height
        thickness = min(layer_height, top - z0)
        z = z0 + thickness / 2
        # Choose a regular cross-section if the midpoint lies on a vertex.
        while z in heights:
            z = math.nextafter(z, math.inf)
        planes.append(z)
        thicknesses.append(thickness)
    twice_area = [0.] * layers
    degrees = [collections.Counter() for _ in planes]
    for pts, normal in triangles:
        zvals = [p[2] for p in pts]
        first = bisect.bisect_right(planes, min(zvals))
        stop = bisect.bisect_left(planes, max(zvals))
        for i in range(first, stop):
            z = planes[i]
            segment = []
            for a, b in zip(pts, pts[1:] + pts[:1]):
                if (a[2] < z) == (b[2] < z):
                    continue
                start, end = sorted((a, b))
                t = (z - start[2]) / (end[2] - start[2])
                segment.append((start[0] + t * (end[0] - start[0]),
                                start[1] + t * (end[1] - start[1])))
                degrees[i][(start, end)] += 1
            a, b = segment
            # Up cross outward normal follows the CCW outer contour.
            sign = (b[1] - a[1]) * normal[0] - (b[0] - a[0]) * normal[1]
            cross = a[0] * b[1] - a[1] * b[0]
            twice_area[i] += cross if sign > 0 else -cross
    bad = sum(any(count != 2 for count in counter.values()) for counter in degrees)
    empty = sum(not counter for counter in degrees)
    volume = sum(a / 2 * t for a, t in zip(twice_area, thicknesses))
    return dict(layers=layers, emptyLayers=empty, layersWithBrokenLoops=bad,
                midpointVolumeMm3=volume, layerHeightMm=layer_height)


if __name__ == '__main__':
    print(json.dumps([audit(path, float(sys.argv[1])) for path in sys.argv[2:]]))
