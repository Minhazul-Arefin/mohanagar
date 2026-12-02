"""Auto-rig a static human mesh (OBJ/FBX/GLB, standing, arms down or A/T-pose) with a Mixamo-named skeleton.

blender -b -P autorig.py -- IN.obj OUT.glb --height 1.75 --tris 25000 --tex 2048

Joints are found from horizontal slices of the mesh (legs = two blobs below the hips, arms = the outer
parts of the torso slices), the mesh is decimated, scaled, skinned with automatic (heat) weights and
exported as .glb. Works best on clean, closed meshes like AI-generated or scanned characters.
"""
import bpy, bmesh, sys, math, mathutils
from mathutils import Vector

a = sys.argv[sys.argv.index('--') + 1:]
src, dst = a[0], a[1]
opt = {a[i][2:]: a[i + 1] for i in range(2, len(a) - 1, 2)}
HEIGHT, TRIS, TEX = float(opt.get('height', 1.75)), int(opt.get('tris', 25000)), int(opt.get('tex', 2048))

bpy.ops.wm.read_factory_settings(use_empty=True)
ext = src.lower().rsplit('.', 1)[-1]
if ext == 'obj': bpy.ops.wm.obj_import(filepath=src)
elif ext == 'fbx': bpy.ops.import_scene.fbx(filepath=src)
else: bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in bpy.context.scene.objects: o.select_set(o.type == 'MESH')
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
ob = bpy.context.object
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# ---- scale to height, feet on the ground, centred ----
def bounds():
    vs = [v.co for v in ob.data.vertices]
    return Vector([min(v[i] for v in vs) for i in range(3)]), Vector([max(v[i] for v in vs) for i in range(3)])
mn, mx = bounds()
s = HEIGHT / (mx.z - mn.z)
ob.scale = (s, s, s); bpy.ops.object.transform_apply(scale=True)
mn, mx = bounds()
ob.location = (-(mn.x + mx.x) / 2, -(mn.y + mx.y) / 2, -mn.z); bpy.ops.object.transform_apply(location=True)

# ---- decimate ----
ob.data.calc_loop_triangles(); n0 = len(ob.data.loop_triangles)
if n0 > TRIS:
    md = ob.modifiers.new('dec', 'DECIMATE'); md.ratio = TRIS / n0; bpy.ops.object.modifier_apply(modifier='dec')
for p in ob.data.polygons: p.use_smooth = True
for img in bpy.data.images:
    if img.size[0] > TEX: img.scale(TEX, int(TEX * img.size[1] / img.size[0]))

# ---- find joints from slices (Blender: Z up) ----
V = [v.co.copy() for v in ob.data.vertices]
H = HEIGHT
def slab(f, d=0.015):
    z = f * H; return [v for v in V if abs(v.z - z) < d * H]
def centre(pts): return sum(pts, Vector()) / max(1, len(pts))

# facing: toes stick out in front of the heels -> the lowest slice is shifted forward
low, ank = slab(0.015), slab(0.07)
fwd = 1 if (centre(low).y - centre(ank).y) > 0 else -1   # +1: model faces +Y, -1: faces -Y

def legs(f):
    pts = slab(f); L = [v for v in pts if v.x > 0]; R = [v for v in pts if v.x < 0]
    return centre(L), centre(R)
# hips/crotch: highest level where the legs are still two separate blobs
crotch = 0.47
for f in [x / 100 for x in range(55, 35, -1)]:
    pts = slab(f)
    if pts and not [v for v in pts if abs(v.x) < 0.02 * H]: crotch = f; break
hip_z = (crotch + 0.04) * H
kneeL, kneeR = legs(0.28); ankL, ankR = legs(0.06)
# arms: outermost points of the torso slices between shoulder and hip
def arm_at(f, side):
    pts = [v for v in slab(f) if v.x * side > 0]
    if not pts: return None
    xmax = max(abs(v.x) for v in pts)
    return centre([v for v in pts if abs(v.x) > xmax - 0.05 * H])
sh = 0.81
wristL, wristR = arm_at(0.47, 1), arm_at(0.47, -1)
elbowL, elbowR = arm_at(0.62, 1), arm_at(0.62, -1)
torso_half = max(abs(v.x) for v in slab(0.75) if abs(v.x) < 0.2 * H) if slab(0.75) else 0.18 * H

P = {
    'Hips': Vector((0, 0, hip_z)), 'Spine': Vector((0, 0, 0.6 * H)), 'Spine1': Vector((0, 0, 0.68 * H)),
    'Spine2': Vector((0, 0, 0.76 * H)), 'Neck': Vector((0, 0, 0.84 * H)), 'Head': Vector((0, 0, 0.88 * H)),
    'HeadTop_End': Vector((0, 0, H)),
}
for side, nm, knee, ank, elb, wri in ((1, 'Left', kneeL, ankL, elbowL, wristL), (-1, 'Right', kneeR, ankR, elbowR, wristR)):
    P[nm + 'UpLeg'] = Vector((side * 0.09 * H / 1.75 * 1.0, 0, hip_z - 0.03 * H))
    P[nm + 'Leg'] = Vector((knee.x, knee.y, 0.28 * H)); P[nm + 'Foot'] = Vector((ank.x, ank.y, 0.06 * H))
    P[nm + 'ToeBase'] = Vector((ank.x, ank.y + fwd * 0.09 * H, 0.015 * H)); P[nm + 'Toe_End'] = Vector((ank.x, ank.y + fwd * 0.14 * H, 0.01 * H))
    P[nm + 'Shoulder'] = Vector((side * 0.05 * H, 0, sh * H)); P[nm + 'Arm'] = Vector((side * torso_half * 0.85, 0, sh * H - 0.01 * H))
    P[nm + 'ForeArm'] = elb if elb else Vector((side * torso_half, 0, 0.62 * H))
    P[nm + 'Hand'] = wri if wri else Vector((side * torso_half, 0, 0.47 * H))
    P[nm + 'HandEnd'] = P[nm + 'Hand'] + (P[nm + 'Hand'] - P[nm + 'ForeArm']).normalized() * 0.08 * H
CHAIN = [('Hips', 'Spine', None), ('Spine', 'Spine1', 'Hips'), ('Spine1', 'Spine2', 'Spine'), ('Spine2', 'Neck', 'Spine1'),
         ('Neck', 'Head', 'Spine2'), ('Head', 'HeadTop_End', 'Neck')]
for nm in ('Left', 'Right'):
    CHAIN += [(nm + 'UpLeg', nm + 'Leg', 'Hips'), (nm + 'Leg', nm + 'Foot', nm + 'UpLeg'), (nm + 'Foot', nm + 'ToeBase', nm + 'Leg'),
              (nm + 'ToeBase', nm + 'Toe_End', nm + 'Foot'), (nm + 'Shoulder', nm + 'Arm', 'Spine2'), (nm + 'Arm', nm + 'ForeArm', nm + 'Shoulder'),
              (nm + 'ForeArm', nm + 'Hand', nm + 'Arm'), (nm + 'Hand', nm + 'HandEnd', nm + 'ForeArm')]
arm_data = bpy.data.armatures.new('Armature'); rig = bpy.data.objects.new('Armature', arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
for name, tail, parent in CHAIN:
    b = arm_data.edit_bones.new('mixamorig:' + name); b.head = P[name]; b.tail = P[tail]
    if (b.tail - b.head).length < 1e-3: b.tail = b.head + Vector((0, 0, 0.02))
    if parent: b.parent = arm_data.edit_bones['mixamorig:' + parent]; b.use_connect = False
bpy.ops.object.mode_set(mode='OBJECT')

# ---- skin with automatic weights ----
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
empty = [g.name for g in ob.vertex_groups if not any(g.index in [x.group for x in v.groups] for v in ob.data.vertices[:2000])]
weighted = sum(1 for v in ob.data.vertices if v.groups)
print(f'AUTORIG faces={"+Y" if fwd > 0 else "-Y"} crotch={crotch:.2f} weighted {weighted}/{len(ob.data.vertices)} verts')
if weighted < len(ob.data.vertices) * 0.9:  # heat weighting failed: fall back to envelopes
    print('AUTORIG heat weights incomplete -> envelope weights')
    for g in list(ob.vertex_groups): ob.vertex_groups.remove(g)
    ob.parent = None; ob.modifiers.clear()
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type='ARMATURE_ENVELOPE')
ob.data.calc_loop_triangles()
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_skins=True, export_animations=False, export_image_format='WEBP', export_yup=True)
print(f'AUTORIG {dst}: tris {n0} -> {len(ob.data.loop_triangles)}, bones {len(arm_data.bones)}')
