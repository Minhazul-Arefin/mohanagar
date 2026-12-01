"""Make a downloaded vehicle/prop model game-ready.

blender -b -P optimize.py -- IN OUT --forward +X --length 2.7 --tris 20000 --tex 512 [--drop regex]

- forward: which axis the model's front points to in Blender (+X, -X, +Y, -Y). Output faces -Y (= +Z in three.js).
- length: real length in metres along the forward axis (model is scaled uniformly to match).
- tris: triangle budget (decimated if above).  tex: max texture size.  drop: regex of object/material names to delete.
"""
import bpy, sys, re, math, mathutils

a = sys.argv[sys.argv.index('--') + 1:]
src, dst = a[0], a[1]
opt = {a[i][2:]: a[i + 1] for i in range(2, len(a) - 1, 2)}
fwd = opt.get('forward', '-Y'); length = float(opt.get('length', 0)); budget = int(opt.get('tris', 20000))
tex = int(opt.get('tex', 512)); drop = re.compile(opt['drop'], re.I) if 'drop' in opt else None

bpy.ops.wm.read_factory_settings(use_empty=True)
ext = src.lower().rsplit('.', 1)[-1]
if ext == 'fbx': bpy.ops.import_scene.fbx(filepath=src)
elif ext in ('glb', 'gltf'): bpy.ops.import_scene.gltf(filepath=src)
else: bpy.ops.wm.obj_import(filepath=src)

# keep meshes only, flatten hierarchy with transforms
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH' or (drop and (drop.search(o.name) or any(drop.search(m.name) for m in o.data.materials if m))):
        if o.type == 'MESH' or o.type == 'EMPTY' or o.type in ('LIGHT', 'CAMERA'):
            pass
for o in list(bpy.context.scene.objects):
    if o.type == 'MESH':
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
for o in list(bpy.context.scene.objects):
    bad = o.type != 'MESH' or (drop and (drop.search(o.name) or any(m and drop.search(m.name) for m in o.data.materials)))
    if bad: bpy.data.objects.remove(o, do_unlink=True)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.convert(target='MESH')            # bake modifiers
bpy.ops.object.make_single_user(object=True, obdata=True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.join()
ob = bpy.context.object; ob.name = 'model'

# orient: front -> -Y
rot = {'+X': -math.pi / 2, '-X': math.pi / 2, '+Y': math.pi, '-Y': 0.0}[fwd]
ob.rotation_euler = (0, 0, rot)
bpy.ops.object.transform_apply(rotation=True)
def bounds():
    vs = [ob.matrix_world @ v.co for v in ob.data.vertices]
    mn = mathutils.Vector([min(v[i] for v in vs) for i in range(3)])
    mx = mathutils.Vector([max(v[i] for v in vs) for i in range(3)])
    return mn, mx
mn, mx = bounds()
if length > 0:
    s = length / (mx.y - mn.y)
    ob.scale = (s, s, s); bpy.ops.object.transform_apply(scale=True)
    mn, mx = bounds()
ob.location = (-(mn.x + mx.x) / 2, -(mn.y + mx.y) / 2, -mn.z)
bpy.ops.object.transform_apply(location=True)

# decimate to budget
ob.data.calc_loop_triangles()
tris = len(ob.data.loop_triangles)
if tris > budget:
    md = ob.modifiers.new('dec', 'DECIMATE'); md.ratio = budget / tris; md.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='dec')
ob.data.calc_loop_triangles()

# drop unused materials, shrink textures
used = {m.name for m in ob.data.materials if m}
# remove texture nodes whose image file is missing (would break the glTF)
for m in bpy.data.materials:
    if not m.use_nodes: continue
    for n in list(m.node_tree.nodes):
        if n.type == 'TEX_IMAGE' and (n.image is None or not n.image.has_data or n.image.size[0] == 0):
            m.node_tree.nodes.remove(n)
for img in list(bpy.data.images):
    if not img.has_data or img.size[0] == 0:
        bpy.data.images.remove(img)
for img in list(bpy.data.images):
    if img.size[0] > tex or img.size[1] > tex:
        k = tex / max(img.size); img.scale(max(1, int(img.size[0] * k)), max(1, int(img.size[1] * k)))
mn, mx = bounds()
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_apply=True, export_yup=True,
                          export_image_format='WEBP', export_cameras=False, export_lights=False)
print(f'OPTIMIZED {dst}: tris {tris} -> {len(ob.data.loop_triangles)}, materials {len(used)}, size {[round(v, 2) for v in (mx - mn)]}')
