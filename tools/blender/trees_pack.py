# Street and park trees from the Gravel Rally tree pack (deni_spa, CC-BY-4.0), plus our generated palms.
# Each tree gets a full model (near the player), a light '_lo' one and a very light '_far' one for the distance.
#   blender -b --factory-startup -P tools/blender/trees_pack.py -- pack.glb assets/models/nature/trees.glb out.glb [preview.png]
import bpy, bmesh, sys, math, random
import numpy as np
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index('--') + 1:]
PACK, GEN, OUT = args[0], args[1], args[2]
PREVIEW = args[3] if len(args) > 3 else None
random.seed(7)

# name, pack tree, height m, bark tint, leaf tint, flower share
SPEC = [
    ('rain', 'Walnut', 12.5, 0.5, (0.78, 0.95, 0.62), 0),
    ('mango', 'Oak', 10.0, 0.75, (0.55, 0.78, 0.5), 0),
    ('krishnachura', 'Locust', 10.5, 0.6, (0.8, 1.0, 0.6), 0.5),
    ('neem', 'Hornbeam', 10.0, 0.6, (0.75, 1.0, 0.55), 0),
    ('jarul', 'Beech', 11.0, 0.55, (0.7, 0.92, 0.6), 0),
    ('debdaru', 'Poplar', 15.0, 0.6, (0.62, 0.85, 0.5), 0),
]
LODS = {'_lo': dict(keep=0.3, grow=1.6, bark=0.4),     # 30% of the leaf cards, each 1.6x, 40% of the bark
        '_far': dict(keep=0.12, grow=2.3, bark=0.15)}

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.collection

# ---- palms from the generated set ----
bpy.ops.import_scene.gltf(filepath=GEN)
palms = []
for o in list(bpy.data.objects):
    if o.name in ('palm_a', 'palm_b') and o.type == 'MESH':
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw; palms.append(o)
for o in list(bpy.data.objects):
    if o not in palms: bpy.data.objects.remove(o, do_unlink=True)

# ---- the pack ----
bpy.ops.import_scene.gltf(filepath=PACK)
pack = [o for o in bpy.data.objects if o not in palms]

def is_leaf(mat): return mat and (mat.name.startswith('leaves') or mat.name.startswith('needles'))

def islands(bm, faces):
    """connected groups of faces (leaf cards)"""
    fs = set(faces); seen = set(); out = []
    for f in faces:
        if f in seen: continue
        st = [f]; seen.add(f); g = []
        while st:
            a = st.pop(); g.append(a)
            for e in a.edges:
                for b in e.link_faces:
                    if b in fs and b not in seen: seen.add(b); st.append(b)
        out.append(g)
    return out

def build(name, src, H, bark_t, leaf_t, flower):
    root = next(o for o in pack if o.name.startswith(src + ' (summer)'))
    parts = []
    for o in root.children_recursive:
        if o.type != 'MESH': continue
        c = o.copy(); c.data = o.data.copy(); col.objects.link(c)
        c.parent = None; c.matrix_world = o.matrix_world.copy(); parts.append(c)
    bpy.ops.object.select_all(action='DESELECT')
    for c in parts: c.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join(); ob = bpy.context.object; ob.name = name; ob.data.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    me = ob.data
    # base: trunk foot at the origin, scaled to height
    vs = np.array([v.co[:] for v in me.vertices]); zmin = vs[:, 2].min(); zmax = vs[:, 2].max()
    foot = vs[vs[:, 2] < zmin + 0.4][:, :2].mean(0)
    k = H / (zmax - zmin)
    me.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-foot[0], -foot[1], -zmin)))
    # colours: darker bark, deeper tropical greens, krishnachura's red-orange flowers
    ca = me.color_attributes[0]
    bm = bmesh.new(); bm.from_mesh(me)
    cl = bm.loops.layers.float_color.get(ca.name) or bm.loops.layers.color.get(ca.name)
    leafset = {i for i, m in enumerate(me.materials) if is_leaf(m)}
    leaves = [f for f in bm.faces if f.material_index in leafset]
    red = set()
    if flower:
        for g in islands(bm, leaves):
            if random.random() < flower: red.update(g)
    for f in bm.faces:
        lf = f.material_index in leafset
        for l in f.loops:
            c = l[cl]
            if not lf: c[0] *= bark_t; c[1] *= bark_t; c[2] *= bark_t
            elif f in red:
                v = 0.8 + 0.4 * ((hash(f.index) % 97) / 97)
                c[0], c[1], c[2] = 0.95 * v, 0.2 * v, 0.05 * v
            else: c[0] *= leaf_t[0]; c[1] *= leaf_t[1]; c[2] *= leaf_t[2]
            c[3] = 1
    bm.to_mesh(me); bm.free()
    return ob

def light(ob, suffix):
    LO = LODS[suffix]
    lo = ob.copy(); lo.data = ob.data.copy(); col.objects.link(lo); lo.name = ob.name + suffix; lo.data.name = lo.name
    me = lo.data
    leafset = {i for i, m in enumerate(me.materials) if is_leaf(m)}
    bm = bmesh.new(); bm.from_mesh(me)
    leaves = [f for f in bm.faces if f.material_index in leafset]
    kill = []
    for g in islands(bm, leaves):
        if random.random() > LO['keep']: kill += g; continue
        vs = {v for f in g for v in f.verts}; c = sum((v.co for v in vs), Vector()) / len(vs)
        for v in vs: v.co = c + (v.co - c) * LO['grow']
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    # bark: collapse the edges of everything that isn't a leaf
    nb = sum(1 for f in bm.faces if f.material_index not in leafset); nt = len(bm.faces)
    bm.to_mesh(me); bm.free()
    vg = lo.vertex_groups.new(name='bark')
    vg.add([v.index for p in me.polygons if p.material_index not in leafset for v in [me.vertices[i] for i in p.vertices]], 1.0, 'REPLACE')
    m = lo.modifiers.new('dec', 'DECIMATE'); m.ratio = (nt - nb * (1 - LO['bark'])) / nt  # the ratio counts the whole mesh; only the bark collapses; m.vertex_group = 'bark'; m.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = lo
    bpy.ops.object.modifier_apply(modifier='dec')
    lo.vertex_groups.clear()
    return lo

trees = []
for s in SPEC:
    ob = build(*s); trees += [ob] + [light(ob, k) for k in LODS]
for o in pack: bpy.data.objects.remove(o, do_unlink=True)

# smaller textures: leaf atlases 1024 wide, bark 512
for im in bpy.data.images:
    if im.size[0] == 0: continue
    w, h = im.size; lim = 1024 if h < w else 512
    if max(w, h) > lim: f = lim / max(w, h); im.scale(int(w * f), int(h * f))

all_ = trees + palms
for ob in all_:
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    print('TREE', ob.name, 'tris', tris, 'size', [round(v, 1) for v in ob.dimensions])

if PREVIEW:
    for i, ob in enumerate(all_): ob.location.x = i * 11
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); col.objects.link(sun)
    sun.data.energy = 3.5; sun.rotation_euler = (0.75, 0.2, 0.9)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.65, 0.8, 1)
    bpy.context.scene.world = w
    X = len(all_) * 11
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); col.objects.link(cam)
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = X; cam.location = (X / 2 - 5.5, -100, X * 0.09 - 0.5); cam.rotation_euler = (math.radians(90), 0, 0)
    s = bpy.context.scene; s.camera = cam; s.render.engine = 'BLENDER_EEVEE_NEXT'
    s.render.resolution_x, s.render.resolution_y = 2600, 468; s.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    for ob in all_: ob.location.x = 0

bpy.ops.object.select_all(action='DESELECT')
for ob in all_: ob.select_set(True)
kw = dict(filepath=OUT, export_format='GLB', use_selection=True, export_image_format='WEBP', export_yup=True,
          export_cameras=False, export_lights=False, export_animations=False)
try: bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE')
except TypeError: bpy.ops.export_scene.gltf(**kw, export_colors=True)
print('WROTE', OUT)
