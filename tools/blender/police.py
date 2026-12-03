# Police cars for traffic: game-sized versions of downloaded models (see CREDITS.md).
#   blender -b --factory-startup -P tools/blender/police.py -- <which> <source dir> <out.glb> [preview.png] [turn]
# which: crownvic | explorer | raptor | sesto. The car ends up one mesh, wheels on the ground, nose toward glTF +Z.
import bpy, sys, os, math, re, glob
import numpy as np
from mathutils import Vector, Matrix

a = sys.argv[sys.argv.index('--') + 1:]
WHICH, SRC, OUT = a[0], a[1], a[2]
PREVIEW = a[3] if len(a) > 3 and a[3] != '-' else None
TURN = float(a[4]) if len(a) > 4 else None

# length m, triangle budget, turn (deg about Z so the nose points at Blender -Y = glTF +Z), largest texture
CFG = {'crownvic': (5.39, 26000, 0, 1024), 'explorer': (5.05, 26000, 0, 1024), 'raptor': (5.9, 30000, 180, 512), 'sesto': (4.28, 26000, 0, 512)}
LEN, BUDGET, turn, TEXMAX = CFG[WHICH]
if TURN is not None: turn = TURN

def find(pat):
    L = glob.glob(os.path.join(SRC, '**', pat), recursive=True)
    return L[0] if L else None

def img(path, cs='sRGB'):
    im = bpy.data.images.load(path); im.colorspace_settings.name = cs; return im

def tex(nt, im, x=-400, y=0):
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = im; n.location = (x, y); return n

def bsdf_of(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')

def rgba(color_path, alpha_path, name):
    """colour + separate opacity map -> one RGBA image (glTF keeps alpha in the base colour)"""
    c = img(color_path); o = img(alpha_path, 'Non-Color')
    if tuple(o.size) != tuple(c.size): o.scale(*c.size)
    P = np.empty(c.size[0] * c.size[1] * 4, np.float32); c.pixels.foreach_get(P)
    A = np.empty_like(P); o.pixels.foreach_get(A); P[3::4] = A[0::4]
    out = bpy.data.images.new(name, *c.size, alpha=True); out.pixels.foreach_set(P); out.pack(); return out

# ---------------- per-model setup ----------------
def crownvic():
    bpy.ops.wm.open_mainfile(filepath=find('*.blend'))
    T = os.path.join(SRC, 'textures')
    remap = {'crown vic body bump.png': 'Crown_Vic_Body_Bump.png', 'body roughnes': 'Crown_Vic_Body_Roughnes.png', 'body': 'Crown_Vic_Body_Color.png',
             '03-04-05-06-07-08-09-crown-victoria-brake-upgrade-kit-cross-dri': 'Crown_Vic_Wheel_Brake_Color.jpeg',
             'crown victoria interior.png': 'Crown_Vic_interior_color.png', 'crown vicroof lightmetalnes.png': 'crown_vic_roof_light_metalnes.png',
             'crown vicroof light.png': 'crown_vic_roof_light_color.png', 'crown victoria3.png': 'Crown_Vic_Wheel_Bump.png', 'crown vic wheel.png': 'Crown_Vic_Wheel_Color.png'}
    for im in bpy.data.images:
        if im.name in remap: im.filepath = os.path.join(T, remap[im.name]); im.reload()
    for o in list(bpy.data.objects):
        if o.type != 'MESH' or o.name.startswith('WGT') or o.name == 'interior': bpy.data.objects.remove(o, do_unlink=True)
    for o in bpy.data.objects:
        for m in o.modifiers:
            if m.type == 'SUBSURF': m.levels = 1
    # the side windows share the body material: give them a glass one
    g = bpy.data.materials.new('glass'); g.diffuse_color = (0.15, 0.2, 0.22, 1)
    w = bpy.data.objects.get('windows glass')
    if w: w.data.materials.clear(); w.data.materials.append(g)

def explorer():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=find('*.fbx'))
    for part in ('Car', 'Decals'):
        m = bpy.data.materials.get(part)
        if not m: continue
        m.use_nodes = True; nt = m.node_tree; b = bsdf_of(m)
        base = rgba(find(f'*{part}_BaseColor.png'), find(f'*{part}_Opacity*'), part + '_rgba')
        t = tex(nt, base); nt.links.new(t.outputs[0], b.inputs['Base Color'])
        if part == 'Decals': nt.links.new(t.outputs[1], b.inputs['Alpha']); m.blend_method = 'CLIP'
        r = tex(nt, img(find(f'*{part}_Roughness.png'), 'Non-Color'), y=-300); nt.links.new(r.outputs[0], b.inputs['Roughness'])
        me = tex(nt, img(find(f'*{part}_Metallic.png'), 'Non-Color'), y=-600); nt.links.new(me.outputs[0], b.inputs['Metallic'])
        e = tex(nt, img(find(f'*{part}_Emissive.png')), y=-900); nt.links.new(e.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1

INTERIOR = re.compile(r'interior|cockpit|console|radio|carpet|leather|dashboard|gauge|seat|stitch|steering|engine|cencom|coban|moto-6500|anpr|screen|ekran', re.I)
def raptor():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=find('*.glb'))
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and INTERIOR.search(o.name): bpy.data.objects.remove(o, do_unlink=True)

def sesto():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=find('*.fbx'))
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o.data.materials and all(s and re.search(r'^(Engine|Interior)$', s.name) for s in o.data.materials):
            bpy.data.objects.remove(o, do_unlink=True)
    rim = bpy.data.materials.get('rim')  # its texture comes out as a colour test pattern: plain alloy instead
    if rim and rim.use_nodes:
        b = bsdf_of(rim)
        for l in list(b.inputs['Base Color'].links): rim.node_tree.links.remove(l)
        b.inputs['Base Color'].default_value = (0.55, 0.56, 0.58, 1); b.inputs['Metallic'].default_value = 0.9; b.inputs['Roughness'].default_value = 0.35

{'crownvic': crownvic, 'explorer': explorer, 'raptor': raptor, 'sesto': sesto}[WHICH]()

# ---------------- common: one mesh, no interior faces, decimated, grounded ----------------
dg = bpy.context.evaluated_depsgraph_get()
meshes = []
for o in [o for o in bpy.data.objects if o.type == 'MESH' and not o.hide_render]:  # baked with their world transforms (rigs, parents)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    me.transform(o.matrix_world); n = bpy.data.objects.new(o.name + '_r', me); bpy.context.collection.objects.link(n); meshes.append(n)
for o in list(bpy.data.objects):
    if o not in meshes: bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.join(); car = bpy.context.object; car.name = 'police_' + WHICH
# faces on interior materials go (the cabin is behind tinted glass)
me = car.data
bad = {i for i, m in enumerate(me.materials) if m and INTERIOR.search(m.name)}
if bad:
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in bad], context='FACES'); bm.to_mesh(me); bm.free()
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0001 * max(car.dimensions)); bpy.ops.object.mode_set(mode='OBJECT')
tris = sum(len(p.vertices) - 2 for p in me.polygons)
if tris > BUDGET:
    d = car.modifiers.new('dec', 'DECIMATE'); d.ratio = BUDGET / tris; d.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='dec')
# drop unused material slots
bpy.ops.object.material_slot_remove_unused()
# turn, scale to length, wheels on the ground, centred
me.transform(Matrix.Rotation(math.radians(turn), 4, 'Z'))
v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
mn, mx = v.min(0), v.max(0); k = LEN / (mx[1] - mn[1])
me.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2])))
me.update()
tris = sum(len(p.vertices) - 2 for p in me.polygons)
print('CAR', car.name, 'tris', tris, 'size', [round(x, 2) for x in car.dimensions], 'mats', [m.name for m in me.materials])

# textures: 1024 for the largest, 512 for the rest
for im in bpy.data.images:
    if im.size[0] == 0 or not im.users: continue
    lim = TEXMAX if max(im.size) >= 2048 else 512
    if max(im.size) > lim: f = lim / max(im.size); im.scale(max(1, int(im.size[0] * f)), max(1, int(im.size[1] * f)))

if PREVIEW:
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); bpy.context.collection.objects.link(sun); sun.data.energy = 3.5; sun.rotation_euler = (0.7, 0.2, 0.8)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.65, 0.75, 1); bpy.context.scene.world = w
    bpy.ops.mesh.primitive_plane_add(size=40)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam); cam.data.lens = 35
    s = bpy.context.scene; s.camera = cam; s.render.engine = 'BLENDER_EEVEE_NEXT'; s.render.resolution_x, s.render.resolution_y = 900, 500; s.render.resolution_percentage = 100
    # front three-quarter: the nose (Blender -Y) should face the camera
    cam.location = (5.5, -8, 2.6); cam.rotation_euler = (math.radians(78), 0, math.radians(34))
    s.render.filepath = PREVIEW; bpy.ops.render.render(write_still=True)

bpy.ops.object.select_all(action='DESELECT'); car.select_set(True)
kw = dict(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_cameras=False, export_lights=False, export_animations=False)
try: bpy.ops.export_scene.gltf(**kw, export_image_format='WEBP')
except RuntimeError: bpy.ops.export_scene.gltf(**kw, export_image_format='AUTO')  # some merged channel maps won't encode as WebP
print('WROTE', OUT, os.path.getsize(OUT) // 1024, 'KB')
