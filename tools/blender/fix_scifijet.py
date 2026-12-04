# The SciFi jet came out of its source file with some mirrored parts missing (the right canard and tailplane):
# copy every loose part that has no twin across the centreline (x = 0) to the other side.
#   blender -b --factory-startup -P tools/blender/fix_scifijet.py -- in.glb out.glb
import bpy, bmesh, sys
from mathutils import Vector, Matrix

a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
ob = next(o for o in bpy.data.objects if o.type == 'MESH')
bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()

# loose parts
seen, parts = set(), []
for f in bm.faces:
    if f in seen: continue
    st, g = [f], []; seen.add(f)
    while st:
        x = st.pop(); g.append(x)
        for e in x.edges:
            for y in e.link_faces:
                if y not in seen: seen.add(y); st.append(y)
    vs = {v for ff in g for v in ff.verts}
    c = sum((v.co for v in vs), Vector()) / len(vs)
    lo = Vector([min(v.co[i] for v in vs) for i in range(3)]); hi = Vector([max(v.co[i] for v in vs) for i in range(3)])
    parts.append({'faces': g, 'c': c, 'size': hi - lo, 'n': len(g)})

lonely = []
for p in parts:
    if abs(p['c'].x) < 0.15: continue  # on the centreline
    m = Vector((-p['c'].x, p['c'].y, p['c'].z))
    twin = any((q['c'] - m).length < 0.35 for q in parts if q is not p)  # the two sides were triangulated differently
    if not twin and p['n'] >= 4 and max(p['size']) > 0.4: lonely.append(p)  # only real panels, not trim crumbs
print('PARTS', len(parts), 'LONELY', [(round(p['c'].x, 2), round(p['c'].y, 2), round(p['c'].z, 2), p['n'], [round(v, 2) for v in p['size']]) for p in lonely])

for p in lonely:
    r = bmesh.ops.duplicate(bm, geom=p['faces'])
    nv = [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]
    nf = [g for g in r['geom'] if isinstance(g, bmesh.types.BMFace)]
    bmesh.ops.scale(bm, vec=(-1, 1, 1), verts=nv)
    bmesh.ops.reverse_faces(bm, faces=nf)  # a mirror turns the faces inside out
bm.to_mesh(ob.data); bm.free()
ob.data.update()
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=a[1], export_format='GLB', use_selection=True, export_yup=True, export_cameras=False, export_lights=False)
print('WROTE', a[1])
