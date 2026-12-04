# Navy frigate for BNS Haji Mohsin on the Buriganga, from the "aquitaine" frigate model (see CREDITS.md):
# scaled to 142 m, bow toward glTF +Z, waterline at y = 0 (5 m draught), textures shrunk.
#   blender -b --factory-startup -P tools/blender/ship.py -- aquitaine.glb out.glb [preview.png]
import bpy, sys, math, os
import numpy as np
from mathutils import Matrix

a = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = a[0], a[1]
PREVIEW = a[2] if len(a) > 2 else None
LEN, DRAUGHT = 142.0, 6.0

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ob = next(o for o in bpy.data.objects if o.type == 'MESH')
me = ob.data; me.transform(ob.matrix_world); ob.matrix_world = Matrix.Identity(4); ob.parent = None
for o in list(bpy.data.objects):
    if o is not ob: bpy.data.objects.remove(o, do_unlink=True)
v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
mn, mx = v.min(0), v.max(0)
ax = int(np.argmax(mx[:2] - mn[:2]))  # the long axis (x or y)
L = mx[ax] - mn[ax]
# the bow is the end away from the helicopter deck: the stern is the wide, flat, low end (big transom, helideck)
deck = v[:, 2] > mn[2] + (mx[2] - mn[2]) * 0.25
beam = lambda sel: np.ptp(v[sel & deck][:, 1 - ax]) if (sel & deck).any() else 0
lo_end, hi_end = beam(v[:, ax] < mn[ax] + L * 0.06), beam(v[:, ax] > mx[ax] - L * 0.06)
bow_sign = 1 if hi_end > lo_end else -1  # checked on the render: the helideck end has nothing above deck height
print('SHIP axis', 'xy'[ax], 'len', round(L, 3), 'beam lo/hi', round(lo_end, 3), round(hi_end, 3), 'bow', '+' if bow_sign > 0 else '-')
# turn so the bow points at Blender -Y (glTF +Z)
ang = {(0, 1): math.pi / 2, (0, -1): -math.pi / 2, (1, 1): math.pi, (1, -1): 0}[(ax, bow_sign)]
k = LEN / L
me.transform(Matrix.Rotation(ang, 4, 'Z'))
v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); mn, mx = v.min(0), v.max(0)
me.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2])))
me.transform(Matrix.Translation((0, 0, -DRAUGHT)))
me.update()
print('SHIP size', [round(x, 1) for x in ob.dimensions], 'tris', sum(len(p.vertices) - 2 for p in me.polygons))
for im in bpy.data.images:
    if im.size[0] and max(im.size) > 1024: f = 1024 / max(im.size); im.scale(int(im.size[0] * f), int(im.size[1] * f))
if PREVIEW:
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); bpy.context.collection.objects.link(sun); sun.data.energy = 3.5; sun.rotation_euler = (0.8, 0.2, 0.9)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.66, 0.78, 1); bpy.context.scene.world = w
    bpy.ops.mesh.primitive_plane_add(size=600); wm = bpy.data.materials.new('water'); wm.diffuse_color = (0.25, 0.33, 0.3, 1); bpy.context.object.data.materials.append(wm)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam); cam.data.lens = 30
    cam.location = (120, -150, 45); cam.rotation_euler = (math.radians(75), 0, math.radians(38))  # from ahead of the bow
    s = bpy.context.scene; s.camera = cam; s.render.engine = 'BLENDER_EEVEE_NEXT'; s.render.resolution_x, s.render.resolution_y = 1200, 600; s.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_image_format='WEBP', export_yup=True, export_cameras=False, export_lights=False)
print('WROTE', OUT, os.path.getsize(OUT) // 1024, 'KB')
