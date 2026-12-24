"""Backt Verschattung, Kantennormalen und Gebrauchsspuren des Gleiters. Aufruf durch bake-ship.mjs:
blender --background --python-exit-code 1 --python bake_ship.py -- <quelle.json> <ziel ohne Endung> <0|1 mit Normalen> <Feinheit>

shade.webp  R Umgebungsverschattung, G blanke Außenkanten, B Schmutz und Ruß
relief.webp Abweichung der Normalen vom Netz im Raum des Gleiters: runde Kanten, Fugen, Schlitze. 128 = keine.
"""
import base64, json, os, sys, time
import bpy
import numpy as np

source, target, relief, quality = sys.argv[sys.argv.index('--') + 1:][:4]
relief = relief == '1'; quality = float(quality)
data = json.load(open(source, encoding='utf-8'))
size = data['size']; attr = data['attributes']
start = time.time()

def column(name, width):
    return np.array(attr[name], dtype=np.float64).reshape(-1, width)

tris = np.array(data['index'], dtype=np.int64).reshape(-1, 3)
pos = column('position', 3)
nrm = column('normal', 4)[:, :3]; nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-6)
half = column('aId', 4)[:, 3][tris[:, 0]]          # 0 gespiegelt, 1 Klappe, 2 gebacken
glow = column('aId', 4)[:, 2][tris[:, 0]]
own = (half == 2) | ((half == 1) & (pos[tris].mean(axis=1)[:, 0] > 0))
bake_uv = column('aBake', 2) / 65535; bake_uv[:, 1] = 1 - bake_uv[:, 1]
plan_uv = column('aMap', 2) / 65535; plan_uv[:, 1] = 1 - plan_uv[:, 1]

# Three.js: y oben, -z vorn. Blender rechnet hier einfach in denselben Achsen weiter.
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
mesh = bpy.data.meshes.new('ship')
corners = tris.reshape(-1)
mesh.from_pydata(pos.tolist(), [], tris.tolist())
mesh.polygons.foreach_set('use_smooth', np.ones(len(tris), dtype=bool))
uv = mesh.uv_layers.new(name='bake'); plan = mesh.uv_layers.new(name='plan')
coords = bake_uv[corners].copy()
coords[np.repeat(~own, 3)] = (5.0, 5.0)              # die linke Hälfte verdeckt nur, gebacken wird die rechte
uv.data.foreach_set('uv', coords.reshape(-1)); plan.data.foreach_set('uv', plan_uv[corners].reshape(-1))
uv.active = True
mesh.attributes.new(name='paint', type='FLOAT', domain='POINT').data.foreach_set('value', (column('aId', 4)[:, 0] > 0).astype(np.float32))
mesh.normals_split_custom_set(nrm[corners].tolist())
obj = bpy.data.objects.new('ship', mesh); scene.collection.objects.link(obj)
bpy.context.view_layer.objects.active = obj; obj.select_set(True)

scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.use_denoising = False
scene.render.bake.margin = 6; scene.render.bake.margin_type = 'EXTEND'; scene.render.bake.use_clear = True
scene.world = bpy.data.worlds.new('w'); scene.world.light_settings.distance = 0.85

drawing_file = os.path.splitext(source)[0] + '-drawing.png'
open(drawing_file, 'wb').write(base64.b64decode(data['drawing'].split(',')[1]))
drawing = bpy.data.images.load(drawing_file); drawing.colorspace_settings.name = 'Non-Color'

material = bpy.data.materials.new('m'); material.use_nodes = True; mesh.materials.append(material)
nodes = material.node_tree.nodes; links = material.node_tree.links
nodes.clear()
out = nodes.new('ShaderNodeOutputMaterial'); bsdf = nodes.new('ShaderNodeBsdfDiffuse'); emit = nodes.new('ShaderNodeEmission')
image = bpy.data.images.new('bake', size, size, alpha=False, float_buffer=True); image.colorspace_settings.name = 'Non-Color'
slot = nodes.new('ShaderNodeTexImage'); slot.image = image; nodes.active = slot
bevel = nodes.new('ShaderNodeBevel'); bevel.samples = 8; bevel.inputs['Radius'].default_value = 0.022

# Fugen und Schlitze der Zeichnung (dunkles Rot) als Vertiefung
plan_node = nodes.new('ShaderNodeUVMap'); plan_node.uv_map = 'plan'
lines = nodes.new('ShaderNodeTexImage'); lines.image = drawing; lines.interpolation = 'Cubic'
split = nodes.new('ShaderNodeSeparateColor'); depth = nodes.new('ShaderNodeMapRange')
depth.inputs['From Min'].default_value = 0.12; depth.inputs['From Max'].default_value = 0.42
bump = nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 1.0; bump.inputs['Distance'].default_value = 0.010
links.new(plan_node.outputs[0], lines.inputs[0]); links.new(lines.outputs[0], split.inputs[0]); links.new(split.outputs[0], depth.inputs[0])
links.new(depth.outputs[0], bump.inputs['Height']); links.new(bevel.outputs[0], bump.inputs['Normal'])

# Ruhiges Rauschen für Schmutz und Kanten, im Raum statt auf der Abwicklung: läuft über alle Nähte
place = nodes.new('ShaderNodeTexCoord'); stretch = nodes.new('ShaderNodeMapping'); stretch.inputs['Scale'].default_value = (1, 1, 0.28)
broad = nodes.new('ShaderNodeTexNoise'); broad.inputs['Scale'].default_value = 3.2; broad.inputs['Detail'].default_value = 5
axes = nodes.new('ShaderNodeSeparateXYZ'); mixed = nodes.new('ShaderNodeCombineColor'); shift = nodes.new('ShaderNodeMapRange')
shift.inputs['From Min'].default_value = -4; shift.inputs['From Max'].default_value = 4
links.new(place.outputs['Object'], stretch.inputs[0]); links.new(stretch.outputs[0], broad.inputs['Vector'])
links.new(place.outputs['Object'], axes.inputs[0]); links.new(axes.outputs[2], shift.inputs[0])
coat = nodes.new('ShaderNodeAttribute'); coat.attribute_name = 'paint'; links.new(coat.outputs['Fac'], mixed.inputs[0])
links.new(broad.outputs[0], mixed.inputs[1]); links.new(shift.outputs[0], mixed.inputs[2])
links.new(mixed.outputs[0], emit.inputs[0])
# Zweites Bild: wo die Stelle liegt, für Ruß an den Düsen
where = nodes.new('ShaderNodeEmission'); spot = nodes.new('ShaderNodeCombineColor')
for i, axis in enumerate((0, 1)):
    far = nodes.new('ShaderNodeMapRange'); far.inputs['From Min'].default_value = -4; far.inputs['From Max'].default_value = 16
    links.new(axes.outputs[axis], far.inputs[0]); links.new(far.outputs[0], spot.inputs[i])
links.new(spot.outputs[0], where.inputs[0])

def bake(kind, samples, normal=None, surface=bsdf):
    for link in list(bsdf.inputs['Normal'].links): links.remove(link)
    if normal: links.new(normal.outputs[0], bsdf.inputs['Normal'])
    links.new(surface.outputs[0], out.inputs[0])
    scene.cycles.samples = max(1, int(samples * quality))
    extra = {'normal_space': 'OBJECT', 'normal_r': 'POS_X', 'normal_g': 'POS_Y', 'normal_b': 'POS_Z'} if kind == 'NORMAL' else {}
    t = time.time(); bpy.ops.object.bake(type=kind, **extra)
    a = np.empty(size * size * 4, dtype=np.float32); image.pixels.foreach_get(a)
    print(f'  {kind} {scene.cycles.samples} spp {time.time() - t:.1f} s', flush=True)
    return a.reshape(size, size, 4)[:, :, :3].astype(np.float32)

def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def blur(a, n):
    for _ in range(n):
        for axis in (0, 1): a = (np.roll(a, 1, axis) + 2 * a + np.roll(a, -1, axis)) / 4
    return a

def save(name, rgb, q):
    px = np.ones((size, size, 4), dtype=np.float32); px[:, :, :3] = np.clip(rgb, 0, 1)
    img = bpy.data.images.new(name, size, size, alpha=False); img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(px.reshape(-1)); img.update()
    s = scene.render.image_settings; s.file_format = 'WEBP'; s.color_mode = 'RGB'; s.quality = q
    scene.view_settings.view_transform = 'Raw'
    path = f'{target}-{name}.webp'; img.save_render(path, scene=scene)
    print(f'  {path} {os.path.getsize(path) / 1024:.0f} KB', flush=True)

ao = bake('AO', 96)[:, :, 0]
noise = bake('EMIT', 1, surface=emit)
place_ = bake('EMIT', 1, surface=where) * 20 - 4
flat = bake('NORMAL', 1) * 2 - 1
round_ = bake('NORMAL', 40, bevel) * 2 - 1

# Im Inneren anderer Körper ist es rabenschwarz. Schaut dort ein Hauch heraus, steht ein schwarzer Strich im Lack.
# Deshalb läuft der Schatten vom sichtbaren Rand her nach innen weiter.
solid = np.linalg.norm(flat, axis=2) < 1.3
def spread(a, known, steps):
    a = a.copy(); known = known.copy(); far = np.zeros_like(a)
    for i in range(steps):
        total = np.zeros_like(a); count = np.zeros_like(a)
        for axis in (0, 1):
            for way in (1, -1): k = np.roll(known, way, axis); total += np.roll(a, way, axis) * k; count += k
        fill = solid & ~known & (count > 0); a[fill] = (total / np.maximum(count, 1))[fill]; far[fill] = i + 1; known |= fill
    return a, far, known
ao, _, _ = spread(ao, solid & (ao > 0.04), 80)
# Wo zwei lackierte Körper ineinander stoßen, zeichnet der letzte fast schwarze Bildpunkt eine Treppe an die Naht.
# Dort gilt der Schatten von kurz davor, nach 24 Bildpunkten wieder der echte. Carbon und Schächte bleiben schwarz.
soft_, far, known = spread(ao, solid & (ao > 0.42), 24)
ao = np.where((noise[:, :, 0] > 0.5) & known, np.maximum(ao, soft_ * (1 - far / 25)), ao)

turn = np.linalg.norm(round_ - flat, axis=2)          # nahe jeder Kante weicht die gerundete Normale ab
broad_, along = noise[:, :, 1], noise[:, :, 2] * 8 - 4
edge = step(0.10, 0.45, turn) * step(0.62, 0.85, ao)  # Kehlen liegen im Schatten, Außenkanten nicht
edge *= place_[:, :, 1] < 3                           # Klappenmechanik liegt geschützt, sie wird fürs Backen angehoben
# Ruß nur um die Düsen, nach hinten dichter; Abnutzung nur an Kanten, dort stärker, wo es heiß wird. Beides ohne Streupunkte
soot = np.zeros_like(along)
for j in data['soot']:
    jet = np.hypot((np.abs(place_[:, :, 0]) - j['x']) / j['sx'], (place_[:, :, 1] - j['y']) / j['sy'])
    soot = np.maximum(soot, step(j['from'], j['to'], along) * step(j['far'], j['near'], jet))
wear = edge * (0.24 + 0.22 * step(0.35, 0.65, broad_) + 0.30 * soot)
grime = np.clip(step(0.75, 0.30, ao) * 0.42 + soot * (0.42 + 0.20 * step(0.35, 0.65, broad_)), 0, 1)
save('shade', np.stack([blur(ao, 1), blur(wear, 1), blur(grime, 1)], axis=2), 86)
if relief:
    carved = bake('NORMAL', 40, bump) * 2 - 1
    # Die Kantenrundung ist ausgewürfelt: glätten und schwache Reste löschen, sonst schlieren Spiegelungen. Fugen bleiben scharf
    soft = blur(round_ - flat, 4); soft *= step(0.03, 0.12, np.linalg.norm(soft, axis=2))[:, :, None]
    lines_ = blur(carved - round_, 1); lines_ *= step(0.02, 0.06, np.linalg.norm(lines_, axis=2))[:, :, None]
    delta = soft + lines_
    save('relief', (delta * 127 + 128) / 255, 88)
print(f'fertig nach {time.time() - start:.0f} s', flush=True)
