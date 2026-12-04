"""Make a downloaded static model (prop, statue, mannequin, building, weapon) game-ready.

blender -b -P prop.py -- IN OUT [--height 1.7 | --length 0.9 --axis Y] [--front -Y] [--tris 20000] [--tex 1024] [--drop regex] [--dropimg regex] [--basecolor img] [--normal img] [--dropmat regex] [--rotx deg]

- height: scale so the model is this tall.  length+axis: scale so its extent along axis (X/Y/Z, Blender axes) is this long.
- front: Blender axis the model's front faces (+X, -X, +Y, -Y); it is turned so the front faces -Y (= +Z in three.js).
- The model is centred on X/Y and stands on Z = 0. Decimated to the triangle budget, textures shrunk to tex px, WebP.
"""
import bpy, sys, re, math, mathutils

a = sys.argv[sys.argv.index('--') + 1:]
src, dst = a[0], a[1]
opt = {a[i][2:]: a[i + 1] for i in range(2, len(a) - 1, 2)}
TRIS, TEX = int(opt.get('tris', 20000)), int(opt.get('tex', 1024))
ext = src.lower().rsplit('.', 1)[-1]
if ext == 'blend': bpy.ops.wm.open_mainfile(filepath=src)
else: bpy.ops.wm.read_factory_settings(use_empty=True)
if ext == 'fbx': bpy.ops.import_scene.fbx(filepath=src)
elif ext in ('glb', 'gltf'): bpy.ops.import_scene.gltf(filepath=src)
elif ext == 'obj': bpy.ops.wm.obj_import(filepath=src)
elif ext == 'dae': bpy.ops.wm.collada_import(filepath=src)
for act in list(bpy.data.actions): bpy.data.actions.remove(act)
if 'pre' in opt: exec(open(opt['pre']).read())  # model-specific fix-ups (tools/blender/fix_*.py)
if 'texdir' in opt:  # --texdir DIR: find textures the source file lost, by file name (any extension, any case)
    import os
    files = {}
    for root, _, fs in os.walk(opt['texdir']):
        for f in fs: files.setdefault(os.path.splitext(f)[0].lower(), os.path.join(root, f)); files.setdefault(f.lower(), os.path.join(root, f))
    for img in bpy.data.images:
        if img.size[0] or img.source != 'FILE': continue
        base = os.path.basename(img.filepath.replace('\\', '/')) or img.name
        hit = files.get(base.lower()) or files.get(os.path.splitext(base)[0].lower()) or files.get(img.name.lower())
        if hit: img.filepath = hit; img.reload(); print('TEXDIR', img.name, '->', os.path.basename(hit))
if 'texmap' in opt:  # --texmap "MATERIAL=file,MATERIAL2=file2": colour texture for materials that reference none (file found in --texdir)
    import os
    for pair in opt['texmap'].split(','):
        mname, fname = pair.split('=', 1)
        path = fname if os.path.isfile(fname) else next((os.path.join(r, f) for r, _, fs in os.walk(opt.get('texdir', '.')) for f in fs if f.lower() == fname.lower()), None)
        m = bpy.data.materials.get(mname)
        if not (m and path): print('TEXMAP missing', mname, fname); continue
        m.use_nodes = True; nt = m.node_tree; bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not bsdf: bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(bsdf.outputs[0], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path); t.image.pixels[0]
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color']); print('TEXMAP', mname, '->', os.path.basename(path))
drop = re.compile(opt['drop'], re.I) if 'drop' in opt else None
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH' or (drop and (drop.search(o.name) or any(drop.search(s.material.name) for s in o.material_slots if s.material))):
        if o.type != 'MESH' and any(c.type == 'MESH' for c in o.children_recursive): continue
        bpy.data.objects.remove(o, do_unlink=True)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
# apply modifiers (mirror, subdivision...) so joining keeps the full shape
dg = bpy.context.evaluated_depsgraph_get()
for o in meshes:
    if o.modifiers:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me
# bake parents/empties into the meshes, then join
for o in meshes:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
# --keep "rotor,tailrotor": these objects stay separate nodes (e.g. rotors that spin), each pivoting at its centre.
# They are tagged with a vertex group, joined with the rest for the shared steps, and split off again before export.
KEEP = [k for k in opt.get('keep', '').split(',') if k]
for o in meshes:
    if o.name in KEEP: vg = o.vertex_groups.new(name='keep_' + o.name); vg.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
if len(meshes) > 1: bpy.ops.object.join()
ob = bpy.context.object
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
if 'dropflat' in opt:  # delete the flat ground the model stands on (faces facing up/down at the lowest level)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(ob.data); zmin = min(v.co.z for v in bm.verts); zr = max(v.co.z for v in bm.verts) - zmin
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.z) > 0.9 and all(v.co.z < zmin + zr * float(opt['dropflat']) for v in f.verts)], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(ob.data); bm.free()
if 'dropmat' in opt:  # delete faces that use matching materials (e.g. a ground plane baked into the mesh)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bad = {i for i, m in enumerate(ob.data.materials) if m and re.search(opt['dropmat'], m.name)}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in bad], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(ob.data); bm.free()
if 'rotx' in opt: ob.rotation_euler = (math.radians(float(opt['rotx'])), 0, 0); bpy.ops.object.transform_apply(rotation=True)
# face -Y
rot = {'-Y': 0, '+X': -math.pi / 2, '+Y': math.pi, '-X': math.pi / 2}[opt.get('front', '-Y')]
if rot: ob.rotation_euler = (0, 0, rot); bpy.ops.object.transform_apply(rotation=True)
def bounds():
    vs = [v.co for v in ob.data.vertices]
    return mathutils.Vector([min(v[i] for v in vs) for i in range(3)]), mathutils.Vector([max(v[i] for v in vs) for i in range(3)])
mn, mx = bounds()
if 'height' in opt: k = float(opt['height']) / (mx.z - mn.z)
elif 'length' in opt:
    ax = opt.get('axis', 'Y').upper(); i = (0 if mx.x - mn.x > mx.y - mn.y else 1) if ax == 'AUTO' else 'XYZ'.index(ax)
    k = float(opt['length']) / (mx[i] - mn[i])
else: k = 1
ob.scale = (k, k, k); bpy.ops.object.transform_apply(scale=True)
mn, mx = bounds()
ob.location = (-(mn.x + mx.x) / 2, -(mn.y + mx.y) / 2, -mn.z if opt.get('ground', '1') == '1' else -(mn.z + mx.z) / 2)
bpy.ops.object.transform_apply(location=True)
# --basecolor / --normal FILE: attach textures that the source file lost
if ('basecolor' in opt) and not [m for m in ob.data.materials if m]:  # no material at all: make one
    mm = bpy.data.materials.new('Body'); mm.use_nodes = True; ob.data.materials.append(mm)
for key, sock in (('basecolor', 'Base Color'), ('normal', 'Normal')):
    if key not in opt: continue
    img = bpy.data.images.load(opt[key]); img.pixels[0]  # load now, so it isn't mistaken for a missing image
    if key == 'normal': img.colorspace_settings.name = 'Non-Color'
    for m in ob.data.materials:
        if not m or not m.use_nodes: continue
        nt = m.node_tree; bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not bsdf: continue
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
        if key == 'normal':
            nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
        else: nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
# keep one UV map (joined parts can bring hundreds, which bloats the file)
uvs = ob.data.uv_layers
while len(uvs) > 1: uvs.remove(uvs[-1])
ob.data.calc_loop_triangles(); n0 = len(ob.data.loop_triangles)
if n0 > TRIS:
    md = ob.modifiers.new('dec', 'DECIMATE'); md.ratio = TRIS / n0; md.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='dec')
for img in bpy.data.images:
    if img.size[0] > TEX: img.scale(TEX, max(1, int(TEX * img.size[1] / img.size[0])))
# drop images that failed to load or can't be saved (missing files break the browser loader)
for img in list(bpy.data.images):
    if img.size[0] == 0 or not img.has_data or ('dropimg' in opt and re.search(opt['dropimg'], img.name)):
        for m in bpy.data.materials:
            if m.use_nodes:
                for n in list(m.node_tree.nodes):
                    if n.type == 'TEX_IMAGE' and n.image == img: m.node_tree.nodes.remove(n)
        bpy.data.images.remove(img)
ob.data.calc_loop_triangles()
mn, mx = bounds()
if KEEP:  # split the kept parts off again: each its own object, origin at its centre (the spin axis for rotors)
    ob.name = 'body'
    for k in KEEP:
        g = ob.vertex_groups.get('keep_' + k)
        if not g: print('KEEP missing', k); continue
        bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT')
        ob.vertex_groups.active_index = g.index; bpy.ops.object.vertex_group_select(); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
        part = next(o for o in bpy.context.selected_objects if o is not ob); part.name = part.data.name = k
        vs = [v.co for v in part.data.vertices]; c = sum(vs, mathutils.Vector()) / len(vs)
        part.data.transform(mathutils.Matrix.Translation(-c)); part.location = c
        print('KEEP', k, 'pivot', [round(v, 2) for v in c], 'verts', len(vs))
    for o in bpy.data.objects:
        if o.type == 'MESH': o.vertex_groups.clear()
    bpy.ops.object.select_all(action='SELECT')
try: bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='WEBP', export_yup=True, export_animations=False, export_morph=False)
except RuntimeError: bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='AUTO', export_yup=True, export_animations=False, export_morph=False)  # some channel maps won't encode as WebP
print(f'PROP {dst}: tris {n0} -> {len(ob.data.loop_triangles)}, size {mx.x - mn.x:.2f} x {mx.y - mn.y:.2f} x {mx.z - mn.z:.2f} m')
