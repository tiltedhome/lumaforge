"""Independent standard-library decoder used by the JavaScript export tests."""
import hashlib
import json
import math
import struct
import sys
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile


def inspect(triangles):
    digest = hashlib.sha256()
    edges = Counter()
    vertices = set()
    links = defaultdict(dict)
    repeated_link = False
    signed_volume = 0.0
    for a, b, c in triangles:
        assert all(math.isfinite(s) for p in (a, b, c) for s in p)
        digest.update(struct.pack('<9f', *a, *b, *c))
        vertices.update((a, b, c))
        for vertex, start, end in ((a,b,c), (b,c,a), (c,a,b)):
            if start in links[vertex]:
                repeated_link = True
            links[vertex][start] = end
        for start, end in ((a, b), (b, c), (c, a)):
            edges[start, end] += 1
        signed_volume += (a[0] * (b[1] * c[2] - b[2] * c[1])
                          + a[1] * (b[2] * c[0] - b[0] * c[2])
                          + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
    def single_cycle(successors):
        start = next(iter(successors))
        seen = set()
        p = start
        while p in successors and p not in seen:
            seen.add(p)
            p = successors[p]
        return p == start and len(seen) == len(successors)

    vertex_manifold = not repeated_link and all(single_cycle(link) for link in links.values())
    return dict(vertex_manifold=vertex_manifold, digest=digest.hexdigest(), watertight=all(s != e and count == 1 and edges[e, s] == 1
                               for (s, e), count in edges.items()),
                vertices=len(vertices), triangles=sum(edges.values()) // 3,
                signed_volume=signed_volume)


def read_stl(path):
    data = path.read_bytes()
    count, = struct.unpack_from('<I', data, 80)
    assert len(data) == 84 + 50 * count
    vertices = memoryview(data)[84:]
    triangles = []
    for rec in struct.iter_unpack('<12fH', vertices):
        normal, a, b, c = rec[:3], rec[3:6], rec[6:9], rec[9:12]
        assert abs(sum(s * s for s in normal) - 1) < 1e-5
        ab, ac = [b[i]-a[i] for i in range(3)], [c[i]-a[i] for i in range(3)]
        assert sum(normal[i] * (ab[(i+1)%3]*ac[(i+2)%3] - ab[(i+2)%3]*ac[(i+1)%3])
                   for i in range(3)) > 0
        triangles.append((a, b, c))
    return inspect(triangles)


def read_3mf(path):
    with ZipFile(path) as archive:
        assert archive.testzip() is None
        rel = ET.fromstring(archive.read('_rels/.rels'))
        model = ET.fromstring(archive.read(rel[0].attrib['Target'].lstrip('/')))
        assert model.attrib['unit'] == 'millimeter'
        base = '{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}'
        objects = {}
        for obj in model.find(base+'resources'):
            mesh = obj.find(base+'mesh')
            verts = [tuple(float(v.attrib[a]) for a in 'xyz') for v in mesh.find(base+'vertices')]
            faces = [tuple(verts[int(t.attrib[a])] for a in ('v1','v2','v3')) for t in mesh.find(base+'triangles')]
            objects[obj.attrib['id']] = inspect(faces)
        return [objects[item.attrib['objectid']] for item in model.find(base+'build')]


def read_glb(path):
    data = path.read_bytes()
    magic, version, total = struct.unpack_from('<4sII', data)
    assert magic == b'glTF' and version == 2 and total == len(data)
    json_size, kind = struct.unpack_from('<I4s', data, 12)
    assert kind == b'JSON'
    model = json.loads(data[20:20+json_size])
    pos = 20 + json_size
    bin_size, kind = struct.unpack_from('<I4s', data, pos)
    assert kind == b'BIN\0' and pos + 8 + bin_size == len(data)
    buffer = memoryview(data)[pos+8:]
    def read(accessor):
        src = model['accessors'][accessor]
        view = model['bufferViews'][src['bufferView']]
        start = view.get('byteOffset',0) + src.get('byteOffset',0)
        fmt = {'SCALAR':'<I','VEC3':'<3f'}[src['type']]
        return list(struct.iter_unpack(fmt, buffer[start:start + struct.calcsize(fmt)*src['count']]))
    meshes = []
    for mesh in model['meshes']:
        p = mesh['primitives'][0]
        pts = read(p['attributes']['POSITION'])
        ids = [value[0] for value in read(p['indices'])]
        meshes.append(inspect([tuple(pts[j] for j in ids[i:i+3]) for i in range(0,len(ids),3)]))
    return meshes


if __name__ == '__main__':
    readers = {'.stl':read_stl, '.3mf':read_3mf, '.glb':read_glb}
    print(json.dumps([readers[Path(p).suffix](Path(p)) for p in sys.argv[1:]]))
