# prop.py --pre fix-up for the Merlin: name its main rotor 'rotor' and its tail rotor 'tailrotor' (kept as separate
# nodes with --keep, so the game can spin them). The tail rotor's drive shaft stays with the body.
import bpy, bmesh

def split(o, keep_face):
    """move the faces keep_face() rejects to a new object; return it"""
    other = o.copy(); other.data = o.data.copy(); bpy.context.collection.objects.link(other)
    for ob, want in ((o, True), (other, False)):
        bm = bmesh.new(); bm.from_mesh(ob.data); mw = ob.matrix_world
        seen, kill = set(), []
        for f in bm.faces:
            if f in seen: continue
            st, g = [f], []; seen.add(f)
            while st:
                x = st.pop(); g.append(x)
                for e in x.edges:
                    for y in e.link_faces:
                        if y not in seen: seen.add(y); st.append(y)
            if keep_face([mw @ v.co for ff in g for v in ff.verts]) != want: kill += g
        bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(ob.data); bm.free()
    return other

r = bpy.data.objects.get('Low-Prop')
if r: r.name = 'rotor'
t = bpy.data.objects.get('Low-BackPropHolder')
if t:
    shaft = split(t, lambda P: (max(p.y for p in P) - min(p.y for p in P)) < 0.8)  # the shaft is the one piece reaching across (y)
    shaft.name = 'tailshaft'; t.name = 'tailrotor'
