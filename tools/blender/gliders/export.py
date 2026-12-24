"""Baut eine Form in einer Stufe und schreibt ihre rechte Hälfte: blender --background --python export.py -- <form> <stufe> <ziel.json>
Verdeckte Flächen fallen weg, der Rest wird abgewickelt. Lack, Zeichnung und Packung kommen danach in build.ts dazu."""
import sys, os, json, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import kit
from forms import FORMS

form, level, target = sys.argv[sys.argv.index('--') + 1:][:3]; level = int(level)
kit.reset(level); meta = FORMS[form](); bodies = kit.finish()

# Alles in eine Liste: Ecken mit Normalen, je Dreieck Material und Körper
tris = []; names = []
for name, me in bodies:
    if name not in names: names.append(name)
    me.calc_loop_triangles(); normals = [tuple(c.vector) for c in me.corner_normals]
    mats = [m.name if m else 'body' for m in me.materials]
    for t in me.loop_triangles:
        tris.append(([(tuple(me.vertices[v].co), normals[l]) for v, l in zip(t.vertices, t.loops)], kit.NAMES.index(mats[t.material_index]), names.index(name)))

# Verdecktes: kein Strahl kommt von dort ins Freie
lid = {i for i, n in enumerate(names) if n.startswith('klappe')}  # Klappen verdecken nichts, sie gehen ja auf
flat = [c for t in tris if t[2] not in lid for c, _ in t[0]]; tree = BVHTree.FromPolygons(flat, [(i, i + 1, i + 2) for i in range(0, len(flat), 3)], all_triangles=True)
golden = math.pi * (3 - math.sqrt(5)); sphere = [Vector((math.cos(golden * i) * math.sqrt(1 - (1 - 2 * (i + .5) / 90) ** 2), math.sin(golden * i) * math.sqrt(1 - (1 - 2 * (i + .5) / 90) ** 2), 1 - 2 * (i + .5) / 90)) for i in range(90)]
def seen(t):
    a, b, c = (Vector(p) for p, _ in t[0]); n = (b - a).cross(c - a)
    if n.length < 1e-9: return False
    n.normalize()
    for w in ((1 / 3, 1 / 3, 1 / 3), (.9, .05, .05), (.05, .9, .05), (.05, .05, .9), (.48, .48, .04), (.04, .48, .48), (.48, .04, .48)):
        o = a * w[0] + b * w[1] + c * w[2] + n * 5e-4
        if any(d.dot(n) > .02 and tree.ray_cast(o, d)[0] is None for d in sphere): return True
    return False
before = len(tris); tris = [t for t in tris if t[2] in lid or seen(t)]

# Rechte Hälfte: an der Mitte sauber abschneiden
def clip(corners):
    out = []
    for i in range(3):
        (p, n), (q, m) = corners[i], corners[(i + 1) % 3]
        if p[0] >= -1e-6: out.append((p, n))
        if (p[0] > 1e-6 and q[0] < -1e-6) or (p[0] < -1e-6 and q[0] > 1e-6):
            f = p[0] / (p[0] - q[0]); out.append(((0.0, *(p[k] + (q[k] - p[k]) * f for k in (1, 2))), tuple(n[k] + (m[k] - n[k]) * f for k in range(3))))
    return [(out[0], out[i], out[i + 1]) for i in range(1, len(out) - 1)] if len(out) > 2 else []
half = [(list(c), m, b) for t, m, b in tris for c in clip(t) if (Vector(c[1][0]) - Vector(c[0][0])).cross(Vector(c[2][0]) - Vector(c[0][0])).length > 1e-8 and max(p[0] for p, _ in c) > 1e-4]

# Abwickeln: Vom größten Dreieck aus wächst ein Stück, solange die Fläche ihm noch zugewandt ist, dann wird es eben projiziert.
# Jedes Stück behält seine Größe in Metern und wird so gedreht, dass es wenig Platz braucht. Gepackt wird im Spielcode
ids = {}; edges = {}; faces = []; normal = []; area = []
for i, (c, m, b) in enumerate(half):
    face = []
    for p, _ in c:
        k = (b, *(round(x * 1e4) for x in p)); face.append(ids.setdefault(k, len(ids)))
    faces.append(face); p, q, r = (Vector(p) for p, _ in c); n = (q - p).cross(r - p); area.append(n.length / 2); normal.append(n.normalized())
    for j in range(3): edges.setdefault(tuple(sorted((face[j], face[(j + 1) % 3]))), []).append(i)
chart = [-1] * len(half); flat2 = [None] * (len(half) * 3); count = 0
for seed in sorted(range(len(half)), key=lambda i: -area[i]):
    if chart[seed] >= 0: continue
    chart[seed] = count; piece = [seed]; look = normal[seed]
    for i in piece:
        for j in range(3):
            for k in edges[tuple(sorted((faces[i][j], faces[i][(j + 1) % 3])))]:
                if chart[k] < 0 and normal[k].dot(look) > .64 and normal[k].dot(normal[i]) > .5: chart[k] = count; piece.append(k)
    look = sum((normal[i] * area[i] for i in piece), Vector()).normalized(); u = look.orthogonal().normalized(); v = look.cross(u)
    pts = {(i, j): (Vector(half[i][0][j][0]).dot(u), Vector(half[i][0][j][0]).dot(v)) for i in piece for j in range(3)}; best = None
    for deg in range(0, 180, 3):
        c, d = math.cos(math.radians(deg)), math.sin(math.radians(deg)); xs = [p[0] * c - p[1] * d for p in pts.values()]; ys = [p[0] * d + p[1] * c for p in pts.values()]; w, h = max(xs) - min(xs), max(ys) - min(ys)
        if w >= h - 1e-9 and (best is None or w * h < best[0] - 1e-9): best = (w * h, c, d, min(xs), min(ys))
    _, c, d, x0, y0 = best or (0, 1, 0, 0, 0)
    for (i, j), p in pts.items(): flat2[i * 3 + j] = [round(p[0] * c - p[1] * d - x0, 5), round(p[0] * d + p[1] * c - y0, 5)]
    count += 1
verts = [p for c, _, _ in half for p, _ in c]

# Die fernste Stufe kommt ohne gebackene Schatten aus: Er steht dort je Ecke
def open_sky(p, n):
    p, n = Vector(p), Vector(n); o = p + n * .012; way = [d for d in sphere if d.dot(n) > .15]
    return round(sum(tree.ray_cast(o, d, .85)[0] is None for d in way) / max(1, len(way)), 3)

g = lambda p: [round(p[0], 5), round(p[2], 5), round(-p[1], 5)]
data = {'form': form, 'level': level, **meta, 'names': names, 'materials': kit.NAMES, 'seams': kit.seams, 'joints': kit.joints,
        'tris': [{'p': [g(p) for p, _ in c], 'n': [[round(x, 4) for x in (n[0], n[2], -n[1])] for _, n in c], 't': flat2[i * 3:i * 3 + 3], 'c': chart[i], 'm': m, 'b': b, **({'a': [open_sky(p, n) for p, n in c]} if level == 3 else {})} for i, (c, m, b) in enumerate(half)]}
json.dump(data, open(target, 'w'), separators=(',', ':'))
ex = [(min(v[k] for v in verts), max(v[k] for v in verts)) for k in range(3)]
print(f'FERTIG {form} {level}: {len(half) * 2} Dreiecke ganz, {count} Stücke, {before} vor dem Aussieben, Breite {2 * ex[0][1]:.2f}, Höhe {ex[2][0]:.2f} bis {ex[2][1]:.2f}, Länge {-ex[1][1]:.2f} bis {-ex[1][0]:.2f}', flush=True)
