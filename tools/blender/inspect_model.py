"""Print a summary of a model file: blender -b -P inspect_model.py -- file.(fbx|glb|gltf|obj)"""
import bpy, sys, mathutils
path = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
ext = path.lower().rsplit('.', 1)[-1]
if ext == 'fbx': bpy.ops.import_scene.fbx(filepath=path)
elif ext in ('glb', 'gltf'): bpy.ops.import_scene.gltf(filepath=path)
elif ext == 'obj': bpy.ops.wm.obj_import(filepath=path)
objs = list(bpy.context.scene.objects)
meshes = [o for o in objs if o.type == 'MESH']
dg = bpy.context.evaluated_depsgraph_get()
tris = 0
mn = mathutils.Vector((1e9,) * 3); mx = -mn
for o in meshes:
    e = o.evaluated_get(dg); m = e.to_mesh()
    m.calc_loop_triangles(); tris += len(m.loop_triangles)
    for v in m.vertices:
        w = o.matrix_world @ v.co
        mn = mathutils.Vector(map(min, mn, w)); mx = mathutils.Vector(map(max, mx, w))
    e.to_mesh_clear()
print('SUMMARY', path)
print('  objects', len(objs), 'meshes', len(meshes), 'armatures', sum(o.type == 'ARMATURE' for o in objs))
print('  triangles', tris)
print('  size (x,y,z) m', [round(v, 3) for v in (mx - mn)], 'min', [round(v, 2) for v in mn])
print('  materials', len(bpy.data.materials), [m.name for m in bpy.data.materials][:25])
print('  images', len(bpy.data.images), 'max px', max([i.size[0] for i in bpy.data.images] or [0]))
print('  actions', [(a.name, int(a.frame_range[1] - a.frame_range[0])) for a in bpy.data.actions][:20])
arm = [o for o in objs if o.type == 'ARMATURE']
if arm: print('  bones', len(arm[0].data.bones), [b.name for b in arm[0].data.bones][:12])
print('  top objects', [o.name for o in objs if o.parent is None][:15])
