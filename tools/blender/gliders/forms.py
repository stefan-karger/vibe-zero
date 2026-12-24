"""Die Formen der drei Gleiter aus Blender. Jede gibt zurück, was das Spiel sonst noch wissen muss: Düsen, Sitz und Umkreis."""
import math
import bpy
from mathutils import Vector
import kit
from kit import P, box, curve, cut, hull, lathe, loft, make, nozzle, pick, plate, pod, port, rows, seam, warp, wing

def slots(target, angles, at, z0, z1, r0, r1, wide=.022):
    """Schlitze zwischen Düsenblättern, wie am Limelight."""
    cut(target, [loft('schlitz', [[(at[0] + math.cos(a) * q - math.sin(a) * d, at[1] + math.sin(a) * q + math.cos(a) * d, z) for q, d in ((r0, -wide / 2), (r1, -wide / 2), (r1, wide / 2), (r0, wide / 2))] for z in (z0, z1)], 'dark', bevel=0) for a in angles])

def longshot():
    """Nadel mit einer großen Ringturbine, durch die der Rumpf hindurchläuft. Das Heck steht auf zwei geschwungenen Klingen."""
    H = lambda z, w, y0, ym, y1, t=.45: (z, [(0, y0), (w * .55, y0 + .02), (w, ym), (w * t, y1), (0, y1 + .015)])
    hull('rumpf', [H(-4.80, .03, -.42, -.405, -.39, .6), H(-3.6, .16, -.47, -.36, -.20), H(-2.2, .29, -.50, -.26, .00), H(-.8, .44, -.50, -.14, .20), H(.4, .56, -.48, -.02, .40, .55), H(1.3, .56, -.40, .06, .56, .6), H(2.0, .42, -.24, .10, .50, .6), H(2.9, .26, -.08, .12, .34, .6)], n=34)
    seam('rumpf', -2.95, -.6); seam('rumpf', -.95, -.6, .4)
    # Bugflügel dicht über der Bahn, wie an einem Dragster
    bow = [(0, -.405, -4.66, -3.90, .075), (.50, -.425, -4.48, -3.84, .06), (.95, -.40, -4.16, -3.70, .045), (1.16, -.31, -3.92, -3.56, .03)]
    wing('bugflügel', [(-x, *r) for x, *r in reversed(bow[1:])] + bow, n=20, both=False, bevel=.006)
    hull('glas', [(-.95, [(0, .10), (.09, .11), (.10, .14), (.06, .17), (0, .175)]), (-.2, [(0, .2), (.27, .2), (.29, .32), (.16, .50), (0, .52)]), (.65, [(0, .3), (.34, .3), (.36, .50), (.20, .74), (0, .765)]), (1.25, [(0, .4), (.30, .4), (.31, .60), (.18, .80), (0, .82)])], 'glass', n=14, bevel=.01)
    # Rückgrat: wächst aus der Kanzel in die Rückenklinge
    hull('rücken', [(.80, [(0, .4), (.035, .4), (.04, .7), (.03, .80), (0, .805)]), (1.25, [(0, .4), (.32, .4), (.335, .60), (.195, .82), (0, .84)]), (2.0, [(0, .4), (.30, .4), (.31, .66), (.15, .95), (0, .97)]), (2.9, [(0, .5), (.12, .5), (.13, .80), (.07, 1.0), (0, 1.01)])], n=16)
    # Schultern: wachsen als Keil aus dem Rumpf und tragen den Ring
    F = lambda z, i, w, y0, y1, c: (z, [(i, y0), (i + w - c, y0 + .02), (i + w, y0 + .02 + c), (i + w, y1 - c * 2), (i + w - c * 2.2, y1), (i, y1 + .03)])
    shoulders = pod('schulter', [F(-1.45, .12, .13, -.24, -.10, .02), F(-.2, .26, .41, -.31, .13, .06), F(.8, .30, .55, -.33, .24, .08), F(1.7, .30, .52, -.27, .29, .08), F(2.2, .28, .48, -.20, .30, .08)], n=16)
    seam('schulter', 1.05, .2, .25)
    plate(shoulders[0], [(.50, .20), (.80, .32), (.80, .86), (.50, .86)], 48)
    # Ringturbine: rundum offen, der Rumpf läuft hindurch
    Y, r = .06, .84
    lathe('mantel', pick([(r - .125, .06), (r - .08, -.05), (r - .02, .02), (r, .35), (r - .01, .95), (r - .04, 1.20), (r - .14, 1.20), (r - .14, .6)], [(r - .125, .06), (r - .06, -.04), (r, .35), (r - .04, 1.20), (r - .14, 1.20), (r - .14, .6)], [(r - .125, .06), (r - .02, 0), (r - .04, 1.20), (r - .14, 1.20)]), (0, Y, 1.66), 'body', 56, closed=True, bevel=.010, angle=50)
    lathe('ringgrund', [(r - .13, 0), (r - .13, .02)], (0, Y, 2.25), 'dark', 40, bevel=0)
    if kit.LEVEL < 2:
        n = pick(16, 10)
        for i in range(n):
            a = 2 * math.pi * (i + .5) / n; rad = Vector((math.cos(a), math.sin(a), 0)); tan = Vector((-math.sin(a), math.cos(a), 0)); c = Vector((0, Y, 1.94))
            sec = lambda q, w, tw: [tuple(c + rad * q + tan * (u * tw + v * .012) + Vector((0, 0, u * w))) for u, v in ((-1, 0), (0, 1), (1, 0), (0, -1))]
            loft('schaufel', [sec(.28, .13, .05), sec(r - .11, .15, .09)], 'metal', bevel=0)
    # Drei Schalen statt eines Düsenkranzes, in den Lücken sitzen die Klingen
    LEG = -19
    for g0, g1 in ((90 + 9, 180 - LEG - 10), (LEG + 10, 90 - 9), (180 - LEG + 10, 360 + LEG - 10)):
        n = pick(14, 9, 5, 3); an = [math.radians(g0 + (g1 - g0) * j / n) for j in range(n + 1)]
        ring = lambda ro, ri, z: [(math.cos(q) * ro, Y + math.sin(q) * ro, z) for q in an] + [(math.cos(q) * ri, Y + math.sin(q) * ri, z) for q in reversed(an)]
        loft('schale', pick([ring(r - .055, r - .13, 2.74), ring(r - .045, r - .125, 3.00), ring(r - .085, r - .15, 3.36), ring(r - .165, r - .205, 3.72)], [ring(r - .055, r - .13, 2.74), ring(r - .085, r - .15, 3.36), ring(r - .165, r - .205, 3.72)], [ring(r - .055, r - .13, 2.74), ring(r - .165, r - .205, 3.72)]), 'second', bevel=.008)
        if kit.LEVEL < 1: slots(kit.parts[-1], [math.radians(g0 + (g1 - g0) * q) for q in ((1 / 3, 2 / 3) if g1 - g0 < 120 else (.2, .4, .6, .8))], (0, Y), 3.12, 3.8, r - .5, r + .2)
    lathe('schacht', [(r - .15, 0), (r - .17, .42), (r - .30, .40), (r - .30, 0)], (0, Y, 2.70), 'dark', 44, closed=True, bevel=0)
    lathe('glut', [(r - .24, .26), (r - .30, .28), (.30, .28), (.28, .26)], (0, Y, 2.72), 'heat', 44, closed=True, bevel=0)
    lathe('dorn', pick([(.34, .20), (.33, .38), (.25, .52), (.13, .61), (.012, .64)], [(.34, .20), (.33, .38), (.18, .57), (.012, .64)]), (0, Y, 2.72), 'metal', 32, bevel=0)
    if kit.LEVEL < 2: lathe('bremslicht', [(r - .052, 1.19), (r - .046, 1.215), (r - .085, 1.215), (r - .09, 1.19)], (0, Y, 1.66), 'brake', 56, closed=True, bevel=0)
    # Drei Klingen: eine flache auf dem Rücken, zwei als geschwungene Kufen
    wing('klinge', [(0, .66, 1.50, 3.20, .13), (0, .90, 1.95, 3.46, .11), (0, 1.10, 2.72, 3.86, .045)], both=False, bevel=.008)
    c, s = math.cos(math.radians(LEG)), math.sin(math.radians(LEG))
    wing('bein', [(c * .64, Y + s * .64, 1.50, 3.10, .13), (1.16, -.20, 1.74, 3.24, .13), (1.56, -.31, 2.10, 3.48, .11), (1.82, -.50, 2.46, 3.74, .08), (1.92, -.74, 2.78, 3.96, .05)], n=16, bevel=.008)
    if kit.LEVEL < 2: box('leuchte', 1.915, 1.94, -.70, -.60, 3.45, 3.80, 'lamp', both=True, bevel=0)
    return {'jets': [{'x': 0, 'y': Y, 'r': .52, 'exit': 3.42, 'hearth': 3.0, 'stretch': [.84, .84]}], 'seat': [0, -.05, .52], 'reach': 5.0}

def undertow():
    """Nurflügel: Rumpf und Flügel sind ein Körper, die Spitzen steigen als Sicheln auf."""
    secs = [(0, -.02, -3.15, 2.30, .84), (.38, -.03, -2.86, 2.42, .78), (.80, -.06, -2.00, 2.42, .57), (1.28, -.10, -1.02, 2.30, .36), (1.74, -.10, -.10, 2.36, .235), (2.10, -.02, .74, 2.70, .15), (2.34, .24, 1.52, 3.24, .10), (2.42, .68, 2.50, 3.94, .05)]
    f = [curve([(i / 7, s[a]) for i, s in enumerate(secs)]) for a in range(5)]; N = pick(28, 18, 10, 7); rings = []
    line = [[g(i / N) for g in f] for i in range(N + 1)]; line = [[-s[0], *s[1:]] for s in reversed(line[1:])] + line
    # Vorn eine schräge Fläche bis zu einer scharfen Kante, die von der Nase bis in die Spitzen läuft, dahinter ruhige Flächen
    up = pick(((0, 0), (.036, .56), (.22, .84), (.44, 1), (.62, .95), (.82, .68), (1, .34)), ((0, 0), (.036, .56), (.24, .86), (.48, 1), (.76, .78), (1, .34)), ((0, 0), (.04, .58), (.44, 1), (1, .34)), ((0, 0), (.36, .93), (1, .34)))
    down = pick(((1, .20), (.80, .50), (.45, .62), (.20, .56), (.034, .40)), ((1, .20), (.80, .50), (.45, .62), (.034, .40)), ((1, .20), (.45, .62), (.04, .40)), ((1, .20), (.45, .62)))
    for i, (x, y, z0, z1, t) in enumerate(line):
        a, b = line[max(0, i - 1)], line[min(len(line) - 1, i + 1)]; dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy); nx, ny = -dy / l, dx / l; c = z1 - z0
        rings.append([(x + nx * h * t * .62, y + ny * h * t * .62, z0 + c * u) for u, h in up] + [(x - nx * h * t * .62, y - ny * h * t * .62, z0 + c * u) for u, h in down])
    body = loft('flügel', rings, 'body', angle=24, bevel=.010)
    edge = curve([(s[0], s[2]) for s in secs[:6]]); ly = curve([(s[0], s[1]) for s in secs[:6]])
    # Maul: ein mandelförmiger Schlitz in der Vorderkante, innen dunkel, mit zwei versenkten Stegen
    if kit.LEVEL < 3:
        for s in (1, -1):
            cut(body, [loft('maul', [[(s * x, ly(x) - lo, edge(x) - .5), (s * x, ly(x) + hi, edge(x) - .5), (s * x, ly(x) + hi + .02, edge(x) + deep), (s * x, ly(x) - lo + .02, edge(x) + deep)] for x, lo, hi, deep in ((.34, .006, -.004, .30), (.50, .060, .022, .70), (.72, .110, .046, .95), (.96, .105, .044, .95), (1.20, .060, .020, .70), (1.44, .005, -.004, .30))], 'dark', bevel=0)])
            if kit.LEVEL < 1:
                for x in (.70, .95): loft('steg', [[(s * (x + d), ly(x) + y, edge(x) + z) for d in (-.014, .014)] + [(s * (x + d), ly(x) + y, edge(x) + z + .5) for d in (.014, -.014)] for y, z in ((-.12, .50), (.09, .26))], 'second', bevel=0)
    # Kiemen: je drei gebogene Schlitze auf dem Rücken, nach hinten kürzer
    if kit.LEVEL < 2:
        for s in (1, -1):
            for x0, x1, z in ((.66, 1.20, -.62), (.74, 1.24, -.30), (.82, 1.26, .02)):
                q5 = pick((0, .25, .5, .75, 1), (0, .5, 1)); pts = [(x0 + (x1 - x0) * q, z + .30 * q + .10 * q * q) for q in q5]
                cut(body, [loft('kieme', [[(s * x, .02, zz + .10), (s * x, .02, zz + .16), (s * x, 1, zz + g * .5 + .02), (s * x, 1, zz - g * .5 - .02)] for (x, zz), g in zip(pts, pick((.03, .10, .12, .10, .03), (.03, .12, .03)))], 'dark', bevel=0)])
    seam('flügel', -2.42, .3, .5)
    hull('glas', [(-2.1, [(0, .16), (.10, .165), (.12, .185), (.02, .27), (0, .285)]), (-1.2, [(0, .3), (.33, .3), (.37, .40), (.14, .590), (0, .635)]), (-.35, [(0, .4), (.42, .4), (.44, .52), (.24, .745), (0, .775)]), (.55, [(0, .4), (.28, .4), (.29, .52), (.17, .70), (0, .725)])], 'glass', n=16, bevel=.01)
    hull('grat', [(-.15, [(0, .5), (.035, .5), (.04, .7), (.03, .79), (0, .795)]), (.55, [(0, .4), (.31, .4), (.32, .54), (.18, .73), (0, .75)]), (1.6, [(0, .3), (.40, .3), (.42, .44), (.20, .64), (0, .66)]), (2.80, [(0, .1), (.38, .1), (.40, .24), (.16, .42), (0, .43)])], n=16)
    plate(body, [(.60, .50), (1.08, .66), (1.08, 1.04), (.60, 1.04)], 50)
    # Heckbalken: läuft außen spitz in den Flügel, vier flache Düsen in einer gepfeilten Rückwand
    before = set(bpy.data.objects.keys())
    form = rows([(.55, [(0, -.16), (1.10, -.15), (1.30, -.08), (1.05, .02), (.55, .22), (0, .26)]), (1.7, [(0, -.235), (1.46, -.205), (1.66, -.09), (1.40, .06), (.76, .28), (0, .33)]), (2.86, [(0, -.215), (1.56, -.185), (1.76, -.08), (1.50, .10), (.84, .28), (0, .315)])], 12)
    beam = [loft('heck', [[(s * x, y, z) for x, y in r] for z, r in form], 'body', bevel=.010) for s in (1, -1)]
    port(beam, .09, .80, -.145, .19, 2.86, .26, 1); port(beam, .93, 1.50, -.135, .04, 2.86, .20, 0)
    if kit.LEVEL < 2: box('bremslicht', .12, .78, .213, .247, 2.84, 2.875, 'brake', both=True, bevel=0)
    warp(before, lambda x, y, z: (x, y, z + (.16 - .355 * abs(x)) * max(0, min(1, (z - .55) / 2))))
    if kit.LEVEL < 2: wing('leuchte', [(2.395, .40, 3.36, 3.60, .03), (2.425, .58, 3.66, 3.80, .03)], 'lamp', bevel=0)
    jets = [{'x': s * .445, 'y': .022, 'r': .26, 'exit': 2.86, 'hearth': 2.62, 'stretch': [1.30, .60]} for s in (-1, 1)] + [{'x': s * 1.215, 'y': -.047, 'r': .16, 'exit': 2.585, 'hearth': 2.42, 'stretch': [1.70, .52]} for s in (-1, 1)]
    return {'jets': jets, 'seat': [0, -.03, -.42], 'reach': 4.8}

def parallax():
    """Zwei Rümpfe, darüber ein Bogen, unter dem die Kanzel mit eigenem Triebwerk hängt."""
    W = curve([(-3.95, .035), (-3.0, .19), (-1.6, .34), (0, .43), (1.7, .46), (3.3, .38)]); I = curve([(-3.95, -.20), (-3.0, -.12), (-1.6, -.03), (0, 0)])
    R = lambda z, w, y0, ym, y1, i=0, t=.45: (z, [(i, y0), (i + w * .7, y0 + .05), (i + w, ym), (i + w * t, y1), (i - w * t, y1), (i - w, ym), (i - w * .7, y0 + .05)])
    hulls = pod('rumpf', [R(-3.95, .035, -.48, -.30, -.14, -.20, .9), R(-3.0, .19, -.52, -.24, .00, -.12), R(-1.6, .34, -.56, -.16, .16, -.03), R(0, .43, -.57, -.10, .28), R(1.7, .46, -.56, -.05, .36, 0, .5), R(3.3, .38, -.50, -.04, .32, 0, .62)], at=(1.42, 0), n=26)
    side = lambda z: 1.42 + I(z) + W(z)
    if kit.LEVEL < 3:
        for s, t in zip((1, -1), hulls): cut(t, [loft('kerbe', [[(s * (side(z) - d), y0, z), (s * 2.4, y0, z + sh), (s * 2.4, y1, z + sh), (s * (side(z) - d), y1, z)] for z, sh, d, y0, y1 in ((-1.95, 0, .02, -.21, -.17), (-1.36, 0, .13, -.33, -.02), (-.5, 0, .13, -.34, .0), (.55, .10, .13, -.34, .0))], 'dark', bevel=0)])
    if kit.LEVEL < 2:
        for i in range(5):
            z = -1.24 + i * .38
            for s in (1, -1): loft('kieme', [[(s * (side(z) - .17), y, z + (y + .34) * .42 + d) for y in (-.33, -.01) for d in ((0, .07) if y < -.1 else (.07, 0))], [(s * (side(z) - .055), y, z + .06 + (y + .34) * .42 + d) for y in (-.33, -.01) for d in ((0, .07) if y < -.1 else (.07, 0))]], 'metal', bevel=0)
    seam('rumpf', -2.35, -.4); seam('rumpf', 2.45, .3, x=[1.5, 9])
    port(hulls, 1.21, 1.63, -.38, .20, 3.30, .36, 3)
    if kit.LEVEL < 2: box('bremslicht', 1.22, 1.62, .235, .275, 3.27, 3.315, 'brake', both=True, bevel=0)
    plate(hulls[0], [(1.20, -.62), (1.62, -.62), (1.62, -.05), (1.20, -.05)], 48)
    # Bogen aus einem Stück, vorn eine scharfe Lippe
    arch = [(0, 1.06, .80, 2.60, .17), (.42, 1.045, .78, 2.60, .175), (.80, .95, .70, 2.58, .185), (1.10, .74, .56, 2.54, .20), (1.30, .46, .36, 2.48, .23), (1.46, .16, .12, 2.42, .26)]
    wing('bogen', [(-x, *r) for x, *r in reversed(arch[1:])] + arch, n=36, front=.14, back=.82, blunt=.6, both=False, bevel=.014)
    wing('strebe', [(1.26, -.20, -1.50, -.55, .17), (.76, -.10, -1.72, -.98, .13), (.28, .02, -1.98, -1.15, .15)], n=6)
    G = lambda z, w, y0, ym, y1: (z, [(0, y0), (w * .6, y0 + .03), (w, ym), (w * .55, y1), (0, y1 + .02)])
    hull('gondel', [G(-4.25, .03, -.20, -.17, -.14), G(-3.1, .16, -.21, -.08, .03), G(-2.0, .28, -.19, .04, .19), G(-.7, .46, -.18, .20, .50), G(.6, .52, -.14, .30, .62), G(1.8, .42, .02, .38, .70), G(2.55, .30, .16, .42, .66)], n=26)
    seam('gondel', -2.62, -.5)
    hull('glas', [(-2.05, [(0, .1), (.055, .12), (.07, .17), (.045, .222), (0, .235)]), (-1.2, [(0, .3), (.33, .3), (.36, .40), (.20, .62), (0, .65)]), (-.2, [(0, .4), (.41, .4), (.43, .54), (.23, .84), (0, .87)]), (.80, [(0, .5), (.32, .5), (.33, .64), (.20, .90), (0, .92)])], 'glass', n=18, bevel=.01)
    hull('steg', [(.35, [(0, .6), (.05, .6), (.06, .86), (.04, .915), (0, .92)]), (.85, [(0, .5), (.35, .5), (.36, .66), (.22, .92), (0, .94)]), (2.3, [(0, .5), (.28, .5), (.29, .66), (.15, .95), (0, .97)])], n=10)
    lathe('kragen', [(.24, -.22), (.375, -.14), (.40, -.02), (.395, .10), (.36, .15), (.30, .15)], (0, .40, 2.44), 'body', 36, bevel=.008); nozzle('mitte', (0, .40, 2.46), .33, .48, sides=36)
    if kit.LEVEL < 1: slots(next(p for p in kit.parts if p['part'] == 'mitte'), [math.radians(30 + i * 60) for i in range(6)], (0, .40), 2.70, 3.2, .16, .5, .02)
    wing('sichel', [(1.36, -.04, .30, 2.05, .13), (1.70, .15, .58, 2.34, .12), (2.02, .42, 1.26, 2.96, .10), (2.18, .80, 2.18, 3.48, .08), (2.15, 1.22, 3.10, 3.98, .035)], n=16, blunt=.12, bevel=.008)
    if kit.LEVEL < 2: wing('leuchte', [(2.185, .86, 3.40, 3.56, .03), (2.17, 1.06, 3.62, 3.76, .03)], 'lamp', bevel=0)
    jets = [{'x': s * 1.42, 'y': -.09, 'r': .30, 'exit': 3.30, 'hearth': 2.98, 'stretch': [.70, .97]} for s in (-1, 1)] + [{'x': 0, 'y': .40, 'r': .25, 'exit': 2.94, 'hearth': 2.69}]
    return {'jets': jets, 'seat': [0, .07, -.10], 'reach': 4.7}

FORMS = {'parallax': parallax, 'undertow': undertow, 'longshot': longshot}
