# MiG-33 fix-ups (run by prop.py --pre): close the cockpit, Bangladesh Air Force grey, flag on both tail fins.
import bpy, math
objs = {o.name.split(':')[-1]: o for o in bpy.context.scene.objects if o.type == 'MESH'}
for n in ('polySurface65', 'pCylinder69', 'pCube78', 'polySurface38', 'pCube185'):  # raised air brake + canopy frame
    if n in objs: bpy.data.objects.remove(objs.pop(n), do_unlink=True)
# 1) the canopy comes raised open: remove those glass pieces and add a closed bubble canopy over the cockpit
for n, o in list(objs.items()):  # glass and frame parts sitting raised above the cockpit
    vs = [o.matrix_world @ v.co for v in o.data.vertices]
    cx, cy, cz = (sum(v[i] for v in vs) / len(vs) for i in range(3))
    if abs(cx) < 0.8 and -5.3 < cy < -2.4 and cz > 3.75: bpy.data.objects.remove(objs.pop(n), do_unlink=True)
glass = bpy.data.materials.new('CanopyGlass'); glass.use_nodes = True
b = glass.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (0.08, 0.12, 0.16, 1); b.inputs['Roughness'].default_value = 0.05; b.inputs['Metallic'].default_value = 0.6
bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, location=(0, -4.55, 3.42)); cn = bpy.context.object
cn.scale = (0.47, 1.15, 0.38); cn.data.materials.append(glass)
# 2) grey paint (the UDIM textures can't be used in a browser)
for m in bpy.data.materials:
    if not m.use_nodes or m.name == 'CanopyGlass' or m.name.startswith('Glass'): continue
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type == 'TEX_IMAGE': nt.nodes.remove(n)
    bs = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bs: bs.inputs['Base Color'].default_value = (0.36, 0.40, 0.44, 1) if m.name == 'body1' else (0.25, 0.28, 0.31, 1); bs.inputs['Roughness'].default_value = 0.55; bs.inputs['Metallic'].default_value = 0.3
# 3) Bangladesh flag (green with a red disc) on the outside of both tail fins, just ahead of the rudders
W, H = 200, 120
img = bpy.data.images.new('BD_Flag', W, H); px = []
for y in range(H):
    for x in range(W):
        red = (x - W * 0.45) ** 2 + (y - H / 2) ** 2 < (H * 0.33) ** 2
        px += [0.957, 0.165, 0.255, 1] if red else [0.0, 0.416, 0.306, 1]
img.pixels = px; img.pack()
fm = bpy.data.materials.new('BD_FlagMat'); fm.use_nodes = True; nt = fm.node_tree
t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.links.new(t.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])
for rn in ('Rudder_L', 'Rudder_L1'):
    r = objs.get(rn)
    if not r: continue
    vs = [r.matrix_world @ v.co for v in r.data.vertices]
    cx, cy, cz = (sum(v[i] for v in vs) / len(vs) for i in range(3))
    side = 1 if cx > 0 else -1
    bpy.ops.mesh.primitive_plane_add(size=1, location=(cx + side * 0.12, cy - 0.9, cz + 0.1)); f = bpy.context.object
    f.rotation_euler = (0, math.radians(90), 0); f.scale = (0.6, 1.0, 1); f.data.materials.append(fm)
    # the plane's UVs: make the flag read correctly from outside
    if side < 0: f.scale.y = -1.0
