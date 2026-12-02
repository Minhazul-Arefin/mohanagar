"""Split a multi-vehicle FBX pack (one Body* mesh + its wheel meshes per vehicle) into separate game-ready .glb files.

blender -b -P split_pack.py -- pack.fbx OUTDIR [--front -Y] [--tex 512]
Each output is named after its body (BodyCityBus -> citybus.glb), centred, on the ground, facing -Y (+Z in three.js).
"""
import bpy, sys, os, math
a = sys.argv[sys.argv.index('--') + 1:]
src, outdir = a[0], a[1]
opt = {a[i][2:]: a[i + 1] for i in range(2, len(a) - 1, 2)}
TEX = int(opt.get('tex', 512)); FRONT = opt.get('front', '-Y')
def load():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=src)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
load()
bodies = [o.name for o in bpy.context.scene.objects if o.name.startswith('Body')]
def box(o):
    vs = [o.matrix_world @ v.co for v in o.data.vertices]
    return [min(v[i] for v in vs) for i in range(3)], [max(v[i] for v in vs) for i in range(3)]
for name in bodies:
    load()
    body = bpy.data.objects[name]; bmn, bmx = box(body)
    keep = [body]
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or o is body or o.name.startswith('Body'): continue
        mn, mx = box(o); cx, cy = (mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2
        if bmn[0] - 0.4 < cx < bmx[0] + 0.4 and bmn[1] - 0.4 < cy < bmx[1] + 0.4: keep.append(o)
    for o in list(bpy.context.scene.objects):
        if o not in keep: bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in keep: o.select_set(True)
    bpy.context.view_layer.objects.active = body; bpy.ops.object.join(); ob = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    rot = {'-Y': 0, '+X': -math.pi / 2, '+Y': math.pi, '-X': math.pi / 2}[FRONT]
    if rot: ob.rotation_euler = (0, 0, rot); bpy.ops.object.transform_apply(rotation=True)
    mn, mx = box(ob)
    ob.location = (-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2]); bpy.ops.object.transform_apply(location=True)
    for img in bpy.data.images:
        if img.size[0] > TEX: img.scale(TEX, max(1, int(TEX * img.size[1] / img.size[0])))
    fn = os.path.join(outdir, name[4:].lower().replace('_low', '').replace('_', '') + '.glb')
    bpy.ops.export_scene.gltf(filepath=fn, export_format='GLB', export_image_format='WEBP', export_yup=True, export_animations=False)
    mn, mx = box(ob); print(f'SPLIT {fn}: {len(keep)} parts, {mx[0]-mn[0]:.2f} x {mx[1]-mn[1]:.2f} x {mx[2]-mn[2]:.2f} m')
