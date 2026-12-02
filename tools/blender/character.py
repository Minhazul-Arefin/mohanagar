"""Make a rigged (Mixamo-style) character game-ready: fix scale to a real height, keep the skeleton, export .glb.

blender -b -P character.py -- IN.fbx OUT.glb --height 1.72
"""
import bpy, sys, mathutils

a = sys.argv[sys.argv.index('--') + 1:]
src, dst = a[0], a[1]
opt = {a[i][2:]: a[i + 1] for i in range(2, len(a) - 1, 2)}
target = float(opt.get('height', 1.72))
texdir = opt.get('tex')  # folder with <material name>.png for models whose textures didn't import

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src, automatic_bone_orientation=False)
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
if texdir:
    import os
    for m in bpy.data.materials:
        png = os.path.join(texdir, m.name + '.png')
        if not m.use_nodes or not os.path.exists(png): continue
        nt = m.node_tree; bsdf = nt.nodes.get('Principled BSDF')
        if not bsdf: continue
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(png)
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value = 0.8; bsdf.inputs['Metallic'].default_value = 0.0
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']

def height():
    dg = bpy.context.evaluated_depsgraph_get(); zs = []
    for o in meshes:
        e = o.evaluated_get(dg); m = e.to_mesh()
        zs += [(o.matrix_world @ v.co).z for v in m.vertices]; e.to_mesh_clear()
    return min(zs), max(zs)

lo, hi = height()
k = target / (hi - lo)
arm.scale = arm.scale * k
bpy.context.view_layer.update()
lo, hi = height()
arm.location.z -= lo  # feet on the ground
bpy.context.view_layer.update()
# apply the scale/location on the armature and its meshes so the skeleton is in metres
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for act in list(bpy.data.actions): bpy.data.actions.remove(act)  # T-pose clip only; we animate in code
for img in bpy.data.images:
    if img.size[0] > 1024: img.scale(1024, int(1024 * img.size[1] / img.size[0]))
lo, hi = height()
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_skins=True, export_animations=False,
                          export_image_format='WEBP', export_yup=True)
print(f'CHARACTER {dst}: height {hi - lo:.2f} m, bones {len(arm.data.bones)}, meshes {len(meshes)}')
