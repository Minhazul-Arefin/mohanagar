# prop.py --pre fix-up for the MH-6 (one mesh): cut its main rotor (five blades and the hub on the mast, above the
# cabin around the mast at x 0.1, y -0.13 in the source) out as 'rotor', so the game can spin it (--keep rotor).
import bpy, bmesh, math
o = next(ob for ob in bpy.data.objects if ob.type == 'MESH')
def is_rotor(P):
    zmin = min(p.z for p in P); cx = sum(p.x for p in P) / len(P); cy = sum(p.y for p in P) / len(P)
    return zmin >= 0.22 and math.hypot(cx - 0.1, cy + 0.13) <= 1.2
other = o.copy(); other.data = o.data.copy(); bpy.context.collection.objects.link(other)
for ob, want in ((other, True), (o, False)):
    bm = bmesh.new(); bm.from_mesh(ob.data); mw = ob.matrix_world; seen, kill = set(), []
    for f in bm.faces:
        if f in seen: continue
        st, g = [f], []; seen.add(f)
        while st:
            x = st.pop(); g.append(x)
            for e in x.edges:
                for y in e.link_faces:
                    if y not in seen: seen.add(y); st.append(y)
        if is_rotor([mw @ v.co for ff in g for v in ff.verts]) != want: kill += g
    bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(ob.data); bm.free()
other.name = 'rotor'
