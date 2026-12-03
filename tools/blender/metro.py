# Dhaka Metro Rail (MRT Line 6) train from the "light rail train" model (see CREDITS.md):
# repainted white with Bangladesh green noses and red/green stripes, colours baked to one material,
# cut into its six sections at the gangways so it bends through curves.
#   blender -b --factory-startup -P tools/blender/metro.py -- model.gltf out.glb [preview.png]
# Out: nodes car0..car5, each centred on its own origin, length along glTF +Z, +Z pointing toward car0's cab.
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector, Matrix

a = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = a[0], a[1]
PREVIEW = a[2] if len(a) > 2 else None
K = 2.95 / 9.2                       # model units -> m (car body 9.2 units wide, real 2.95 m)
CUTS = [-363.5, -309.3, -288.3, -234.2, -213.3]  # gangway centres along the model's Y
GREEN, RED, WHITE = (0.0, 0.34, 0.2), (0.78, 0.05, 0.08), (0.93, 0.94, 0.95)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)

# colour of each material (its texture is one flat colour), repainted
def colour(m):
    for n in m.node_tree.nodes if m.use_nodes else []:
        if n.type == 'TEX_IMAGE' and n.image and n.image.size[0]:
            P = np.empty(n.image.size[0] * n.image.size[1] * 4, np.float32); n.image.pixels.foreach_get(P)
            return P.reshape(-1, 4)[:, :3].mean(0)
    return np.array(m.diffuse_color[:3])
def repaint(c):
    r, g, b = c
    if b > 0.45 and b > r + 0.2: return GREEN                 # blue cab ends -> Bangladesh green
    if r > 0.75 and g > 0.75: return WHITE                     # silver body -> white
    if r > 0.9 and 0.5 < g < 0.8 and b < 0.2: return (0.25, 0.25, 0.27)  # yellow trim -> grey
    return tuple(c)

import mathutils
def inside_train(o):  # the file also holds a camera, a light and a stray cube near the origin
    ys = [(o.matrix_world @ Vector(c)).y for c in o.bound_box]
    return o.type == 'MESH' and max(ys) < -150
meshes = [o for o in bpy.data.objects if inside_train(o)]
for o in meshes:  # vertex colours from the material colour; pieces share meshes, so each gets its own copy first
    mw = o.matrix_world.copy(); o.data = o.data.copy(); o.parent = None; o.matrix_world = mw
    me = o.data; ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    cols = [repaint(colour(m)) for m in me.materials]
    for p in me.polygons:
        c = cols[p.material_index] if cols else WHITE
        for li in p.loop_indices: ca.data[li].color = (*c, 1)
    me.transform(o.matrix_world); o.matrix_world = Matrix.Identity(4); o.parent = None
for o in list(bpy.data.objects):
    if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.join(); train = bpy.context.object
me = train.data; me.materials.clear()
mat = bpy.data.materials.new('metro'); mat.use_nodes = True
nt = mat.node_tree; b = nt.nodes['Principled BSDF']; vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
nt.links.new(vc.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.4; b.inputs['Metallic'].default_value = 0.15
me.materials.append(mat)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.01); bpy.ops.object.mode_set(mode='OBJECT')

# the stripes: a red line under a green one along both sides, below the windows (not over gangways or cab noses)
v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
y0, y1 = v[:, 1].min(), v[:, 1].max()
bm = bmesh.new(); bm.from_mesh(me)
col = bm.loops.layers.float_color['Col']
spans = []; s = y0 + 12
for c in CUTS + [y1 - 12]:
    spans.append((s, c - 3.2)); s = c + 3.2
for (sa, sb) in spans:
    for side in (-1, 1):
        for (z0, z1, c) in ((4.55, 5.05, RED), (5.15, 5.85, GREEN)):
            x = side * 4.63
            r = bmesh.ops.create_cube(bm, size=1)
            vs = r['verts']
            for vv in vs:
                vv.co = Vector((x + vv.co.x * 0.06, (sa + sb) / 2 + vv.co.y * (sb - sa), (z0 + z1) / 2 + vv.co.z * (z1 - z0)))
            for f in {f for vv in vs for f in vv.link_faces}:
                for l in f.loops: l[col] = (*c, 1)
bm.to_mesh(me); bm.free()

# cut into cars at the gangways
cars = []
edges = [y0 - 1] + CUTS + [y1 + 1]
for i in range(len(edges) - 1):
    c = train.copy(); c.data = train.data.copy(); bpy.context.collection.objects.link(c)
    bm = bmesh.new(); bm.from_mesh(c.data)
    for (co, no, clear) in ((Vector((0, edges[i], 0)), Vector((0, 1, 0)), 'clear_inner'), (Vector((0, edges[i + 1], 0)), Vector((0, 1, 0)), 'clear_outer')):
        g = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=g, plane_co=co, plane_no=no, **{clear: True})
    bm.to_mesh(c.data); bm.free()
    cars.append(c)
bpy.data.objects.remove(train, do_unlink=True)
# car0 = the cab at the low-Y end. Each car: centred, scaled to metres, +Z(glTF) = Blender -Y points toward car0
for i, c in enumerate(cars):
    me = c.data; v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
    cy = (v[:, 1].min() + v[:, 1].max()) / 2
    me.transform(Matrix.Diagonal((K, K, K, 1)) @ Matrix.Translation((0, -cy, 0)))
    c.name = c.data.name = f'car{i}'
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    print('CAR', c.name, 'len', round((v[:, 1].max() - v[:, 1].min()) * K, 2), 'tris', tris)

if PREVIEW:
    x = 0
    for c in cars: c.location.y = x; x += c.dimensions.y + 0.3
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); bpy.context.collection.objects.link(sun); sun.data.energy = 3.5; sun.rotation_euler = (0.9, 0.1, 0.5)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.66, 0.78, 1); bpy.context.scene.world = w
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam); cam.data.lens = 30
    cam.location = (30, -22, 7); cam.rotation_euler = (math.radians(82), 0, math.radians(48))
    s = bpy.context.scene; s.camera = cam; s.render.engine = 'BLENDER_EEVEE_NEXT'; s.render.resolution_x, s.render.resolution_y = 1400, 600; s.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    for c in cars: c.location.y = 0

bpy.ops.object.select_all(action='DESELECT')
for c in cars: c.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_vertex_color='ACTIVE',
                          export_cameras=False, export_lights=False, export_animations=False)
print('WROTE', OUT)
