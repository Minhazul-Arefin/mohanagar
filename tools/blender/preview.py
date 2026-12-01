"""Studio preview render of a .glb: blender -b -P preview.py -- model.glb out.png"""
import bpy, sys, math
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args[0])
objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
import mathutils
mn = mathutils.Vector((1e9,) * 3); mx = -mn
for o in objs:
    for c in o.bound_box:
        w = o.matrix_world @ mathutils.Vector(c)
        mn = mathutils.Vector(map(min, mn, w)); mx = mathutils.Vector(map(max, mx, w))
ctr, size = (mn + mx) / 2, (mx - mn).length
bpy.ops.mesh.primitive_plane_add(size=size * 8, location=(ctr.x, ctr.y, 0))
g = bpy.data.materials.new('ground'); g.use_nodes = True
g.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.31, 0.3, 1)
bpy.context.object.data.materials.append(g)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.scene.collection.objects.link(cam)
d = size * 1.25
cam.location = (ctr.x + d * 0.85, ctr.y - d * 0.75, ctr.z + d * 0.45)
cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam.data.lens = 50; bpy.context.scene.camera = cam
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 4; sun.rotation_euler = (0.8, 0.2, 0.9)
bpy.context.scene.collection.objects.link(sun)
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.75, 0.8, 0.85, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.8; bpy.context.scene.world = w
s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 48
s.render.resolution_x, s.render.resolution_y = 960, 640; s.render.filepath = args[1]
s.view_settings.view_transform = 'AgX'
bpy.ops.render.render(write_still=True)
