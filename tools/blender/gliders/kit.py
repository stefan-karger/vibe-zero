"""Baukasten für die Gleiterformen. Maße wie im Spiel: x rechts, y hoch, z nach hinten, in Metern. Vorn ist -z.
Jede Form entsteht in vier Stufen (0 Spieler, 1 bis 3 Flotte), LEVEL gibt vor, wie fein. """
import bpy, bmesh, math
from mathutils import Vector

P = lambda x, y, z: Vector((x, -z, y))
NAMES = ['body', 'second', 'dark', 'metal', 'glass', 'heat', 'brake', 'lamp', 'void']
LEVEL = 0
CREASE = 13  # ab diesem Knick, in Grad, ist eine Kante hart
parts, seams, joints = [], [], []
MATS = {}

def reset(level):
    global LEVEL
    LEVEL = level
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for l in (parts, seams, joints): l.clear()
    MATS.clear()
    for n in NAMES: MATS[n] = bpy.data.materials.new(n)

def pick(*of): return of[min(LEVEL, len(of) - 1)]
def steps(n): return max(1, round(n * pick(0.8, 0.5, 0.2, 0.09)))
def round_(n): return max(6, round(n * pick(1.0, 0.7, 0.34, 0.2)))

def curve(keys):
    """Monotone kubische Kurve durch Stützstellen, keine Überschwinger."""
    keys = sorted(keys); xs = [k[0] for k in keys]; ys = [k[1] for k in keys]; n = len(xs)
    if n == 1: return lambda x: ys[0]
    d = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(n - 1)]; m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) for i in range(1, n - 1)] + [d[-1]]
    def f(x):
        x = max(xs[0], min(xs[-1], x)); i = max(0, min(n - 2, next((k for k in range(n - 1) if x <= xs[k + 1]), n - 2))); h = xs[i + 1] - xs[i]; t = (x - xs[i]) / h
        return (2 * t**3 - 3 * t**2 + 1) * ys[i] + (t**3 - 2 * t**2 + t) * h * m[i] + (-2 * t**3 + 3 * t**2) * ys[i + 1] + (t**3 - t**2) * h * m[i + 1]
    return f

def make(name, verts, faces, mat, bevel=0.012, angle=30):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.materials.append(MATS[mat])
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-4); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o['bevel'] = bevel if LEVEL < 2 else 0; o['angle'] = angle; o['part'] = name
    parts.append(o)
    return o

def loft(name, rings, mat='body', caps=True, closed=True, **k):
    """Haut über Umrisse mit gleich vielen Punkten."""
    m = len(rings[0]); v = [P(*p) for r in rings for p in r]; f = []
    for i in range(len(rings) - 1):
        for j in range(m if closed else m - 1): a = i * m + j; b = i * m + (j + 1) % m; f.append((a, b, b + m, a + m))
    if caps: f.append(tuple(range(m))[::-1]); f.append(tuple(range((len(rings) - 1) * m, len(rings) * m)))
    return make(name, v, f, mat, **k)

def rows(keyrows, n=26):
    """Zeilen (z, [(x, y), ...]) glatt über z verbinden. Ferne Stufen behalten nur die Stützstellen."""
    zs = [r[0] for r in keyrows]; m = len(keyrows[0][1]); fx = [curve([(r[0], r[1][j][0]) for r in keyrows]) for j in range(m)]; fy = [curve([(r[0], r[1][j][1]) for r in keyrows]) for j in range(m)]
    N = steps(n); a, b = zs[0], zs[-1]; near = (b - a) / N * 0.35
    fill = [a + (b - a) * i / N for i in range(1, N)]
    at = sorted(zs + [z for z in fill if min(abs(z - k) for k in zs) > near])
    return [(z, [(fx[j](z), fy[j](z)) for j in range(m)]) for z in at]

def hull(name, keyrows, mat='body', n=26, **k):
    """Symmetrischer Körper aus rechten Hälften, von unten nach oben."""
    rs = rows(keyrows, n); m = len(rs[0][1]); keep = [any(r[1][j][0] > 1e-4 for r in rs) for j in range(m)]
    return loft(name, [[(x, y, z) for x, y in half] + [(-half[j][0], half[j][1], z) for j in reversed(range(m)) if keep[j]] for z, half in rs], mat, **k)

def pod(name, keyrows, mat='body', n=22, at=(0, 0), **k):
    """Körper mit ganzem Umriss, rechts und gespiegelt links."""
    rs = rows(keyrows, n)
    return [loft(name, [[(s * (x + at[0]), y + at[1], z) for x, y in r] for z, r in rs], mat, **k) for s in (1, -1)]

def wing(name, secs, mat='body', n=10, both=True, blunt=0.3, front=0.3, back=0.72, **k):
    """Flügel oder Flosse aus Schnitten (x, y, z vorn, z hinten, Dicke), Profil sechseckig."""
    ts = [i / (len(secs) - 1) for i in range(len(secs))]; f = [curve([(t, s[a]) for t, s in zip(ts, secs)]) for a in range(5)]; N = max(len(secs) - 1 if LEVEL < 3 else 1, steps(n)) if len(secs) > 2 else 1; ss = [[g(i / N) for g in f] for i in range(N + 1)]; out = []
    if not both and N % 2 and len(secs) % 2 and secs[0][0] == -secs[-1][0] != 0: N += 1; ss = [[g(i / N) for g in f] for i in range(N + 1)]
    for s in ((1, -1) if both else (1,)):
        rings = []
        for i, (x, y, z0, z1, t) in enumerate(ss):
            a = ss[max(0, i - 1)]; b = ss[min(N, i + 1)]; dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy) or 1; nx, ny = -dy / l * t / 2, dx / l * t / 2; c = z1 - z0
            ring = [(x, y, z0), (x + nx, y + ny, z0 + c * front), (x + nx, y + ny, z0 + c * back), (x + nx * blunt, y + ny * blunt, z1), (x - nx * blunt, y - ny * blunt, z1), (x - nx, y - ny, z0 + c * back), (x - nx, y - ny, z0 + c * front)]
            if LEVEL >= 2: c = [ring[0], ring[1], ((ring[3][0] + ring[4][0]) / 2, (ring[3][1] + ring[4][1]) / 2, z1), ring[6]]; ring = c
            rings.append([(s * p[0], p[1], p[2]) for p in ring])
        out.append(loft(name, rings, mat, **k))
    return out

def lathe(name, prof, at, mat='metal', sides=40, both=False, closed=False, **k):
    """Drehkörper um die Längsachse aus (Radius, z)."""
    out = []; sides = round_(sides)
    for s in ((1, -1) if both else (1,)):
        rings = [[(s * at[0] + math.cos(a) * r, at[1] + math.sin(a) * r, at[2] + z) for a in (2 * math.pi * (j + 0.5) / sides for j in range(sides))] for r, z in prof]
        if closed: rings.append(rings[0])
        out.append(loft(name, rings, mat, caps=not closed, **k))
    return out

def box(name, x0, x1, y0, y1, z0, z1, mat='body', both=False, slope=0.0, **k):
    """Quader. `slope` schiebt die Oberkante nach hinten."""
    return [loft(name, [[(s * x0, y0, z), (s * x1, y0, z), (s * x1, y1, z + slope), (s * x0, y1, z + slope)] for z in (z0, z1)], mat, **k) for s in ((1, -1) if both else (1,))]

def cut(targets, cutters):
    """Schneidet aus. Die Schnittflächen behalten das Material des Schneiders."""
    for t in targets if isinstance(targets, (list, tuple)) else [targets]:
        for c in cutters:
            m = t.modifiers.new('schnitt', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; m.object = c; m.material_mode = 'TRANSFER'
    for c in cutters: c.hide_viewport = True; c['schneider'] = True; (parts.remove(c) if c in parts else None)

def seam(names, z, lean=0.0, sweep=0.0, x=None):
    """Fuge quer durch Körper, als Linie für die Zeichnung: z + lean * y + sweep * |x|. `x` begrenzt sie seitlich."""
    seams.append({'parts': names.split(), 'z': z, 'lean': lean, 'sweep': sweep, 'x': x or [0, 9]})

def port(targets, x0, x1, y0, y1, z, depth=0.4, slats=3, both=True, upright=False):
    """Eckige Düse als Ausschnitt in der Rückwand: Schacht, Glut, Lamellen. In der Ferne nur noch ein Feld."""
    for i, s in enumerate((1, -1) if both else (1,)):
        t = targets[i] if isinstance(targets, (list, tuple)) and both else targets
        q = lambda zz, g: [(s * (x0 - g), y0 - g, zz), (s * (x1 + g), y0 - g, zz), (s * (x1 + g), y1 + g, zz), (s * (x0 - g), y1 + g, zz)]
        if LEVEL >= 2:
            loft('rahmen', [q(z - 0.05, 0.01), q(z + 0.008, 0.01)], 'dark', bevel=0); loft('glut', [q(z - 0.04, -0.045), q(z + 0.016, -0.045)], 'heat', bevel=0); continue
        cut(t, [loft('schacht', [q(z - depth, -0.02), q(z, 0), q(z + 0.6, 0.03)], 'dark', bevel=0)])
        loft('glut', [q(z - depth + 0.02, -0.03), q(z - depth + 0.04, -0.03)], 'heat', bevel=0)
        for j in range(slats):
            f = (j + 0.5) / slats
            if upright: x = x0 + (x1 - x0) * f; box('lamelle', s * (x - 0.02), s * (x + 0.02), y0 - 0.02, y1 + 0.02, z - depth * 0.75, z - 0.05, 'metal', bevel=0)
            else: y = y0 + (y1 - y0) * f; box('lamelle', s * (x0 - 0.02), s * (x1 + 0.02), y - 0.017, y + 0.017, z - depth * 0.75, z - 0.05, 'metal', bevel=0)

def nozzle(name, at, r, long, sides=40, core=True):
    """Runde Düse mit Lippe, dunklem Schacht, Glut und Kegel."""
    lathe(name, pick([(r * 0.90, 0), (r * 1.0, long * 0.35), (r * 0.94, long), (r * 0.80, long), (r * 0.78, long * 0.5), (r * 0.70, -0.02)], [(r * 0.90, 0), (r * 1.0, long * 0.35), (r * 0.94, long), (r * 0.80, long), (r * 0.70, 0)]), at, 'metal', sides, bevel=0.010)
    lathe('glut', [(r * 0.60, long * 0.44), (r * 0.52, long * 0.46), (0.01, long * 0.46)], at, 'heat', sides, bevel=0)
    if LEVEL < 2:
        lathe('schacht', [(r * 0.79, long * 0.42), (r * 0.74, long * 0.10)], at, 'dark', sides, bevel=0)
        if core: lathe('kegel', [(r * 0.34, long * 0.40), (r * 0.30, long * 0.62), (0.01, long * 0.98)], at, 'dark', sides * 0.6, bevel=0)

def plate(target, poly, joint_angle, up=0.014):
    """Bremsklappe: ein Stück der Haut, von oben gesehen begrenzt durch `poly` (x, z), das dicht darauf liegt. Am ersten Stück, `poly[0]` bis `poly[1]`, sitzt das Scharnier. Nur rechts angegeben, links gespiegelt. Nur beim Spieler."""
    if LEVEL: return
    bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(target.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < 0.35], context='FACES')
    area = sum(a[0] * b[1] - a[1] * b[0] for a, b in zip(poly, poly[1:] + poly[:1]))
    for a, b in zip(poly, poly[1:] + poly[:1]):
        dx, dz = b[0] - a[0], b[1] - a[1]; no = P(dz, 0, -dx) * (1 if area > 0 else -1)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=P(a[0], 0, a[1]), plane_no=no, clear_outer=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    ext = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:]); moved = [v for v in ext['geom'] if isinstance(v, bmesh.types.BMVert)]; bm.normal_update()
    for v in moved: v.co.z += up
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    lo, hi = (min((v.co for v in bm.verts), key=lambda c: (c.x - x) ** 2 + (c.y + z) ** 2 - c.z * 1e-4) for x, z in poly[:2]); mid = (lo + hi) / 2; ax = (hi - lo).normalized()
    joints.append({'hinge': [mid.x, mid.z, -mid.y], 'axis': [ax.x, ax.z, -ax.y], 'angle': joint_angle})
    for s in (1, -1):
        vs = [Vector((s * v.co.x, v.co.y, v.co.z)) for v in bm.verts]; bm.verts.index_update()
        make(f'klappe{len(joints)}', vs, [tuple(v.index for v in f.verts) for f in bm.faces], 'body', bevel=0)
    bm.free()

def warp(before, f):
    """Verbiegt alles, was seit `before` entstanden ist, samt den Schneidern: f(x, y, z) in Spielmaßen."""
    for o in bpy.data.objects:
        if o.name in before: continue
        for v in o.data.vertices: v.co = P(*f(v.co.x, v.co.z, -v.co.y))

def bake(o):
    bpy.context.view_layer.update(); return bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))

def crease(me, low, high=180):
    """Harte Kanten: jeder Knick zwischen `low` und `high` Grad. Wo die Linie flacher weiterläuft, bleibt sie hart, statt mitten in der Fläche aufzuhören."""
    bm = bmesh.new(); bm.from_mesh(me); low, high = math.radians(low), math.radians(high)
    for f in bm.faces: f.smooth = True
    hard = [e for e in bm.edges if len(e.link_faces) != 2 or low < e.calc_face_angle(0) < high]
    for e in hard: e.smooth = False
    for e in hard:
        for v in e.verts:
            way = v.co - e.other_vert(v).co
            for n in v.link_edges:
                if n.smooth and len(n.link_faces) == 2 and low * .72 < n.calc_face_angle(0) < high and (n.other_vert(v).co - v.co).angle(way, math.pi) < .45: n.smooth = False; hard.append(n)
    bm.to_mesh(me); bm.free()

def finish():
    """Rechnet Schnitte und Fasen aus. Läuft eine Fase davon, wird sie kleiner. Gibt je Körper Name und Netz zurück.
    Alle Gleiter sollen gleich gebaut aussehen: große Flächen bleiben eben, scharfe Knicke bekommen eine Fase, flache eine harte Kante."""
    span = lambda me: [(min(c), max(c)) for c in zip(*(v.co for v in me.vertices))]
    done = []
    for o in parts:
        me = bake(o); room = span(me); crease(me, CREASE, o['angle'] if o['bevel'] > 0 else 180); o.modifiers.clear(); o.data = me
        for miter, f in (('MITER_ARC', 1), ('MITER_SHARP', 1), ('MITER_SHARP', .6), ('MITER_SHARP', .3)) if o['bevel'] > 0 else ():
            m = o.modifiers.new('fase', 'BEVEL'); m.width = o['bevel'] * f; m.segments = 1; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(o['angle']); m.use_clamp_overlap = True; m.miter_outer = miter; m.harden_normals = False
            t = bake(o); o.modifiers.remove(m)
            if all(a - .015 <= c and d <= b + .015 for (a, b), (c, d) in zip(room, span(t))): crease(t, 50); o.data = t; break
        w = o.modifiers.new('normalen', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 75
        done.append((o['part'], bake(o)))
    return done
