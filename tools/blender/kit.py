"""Shared helpers for Blender model scripts (run with: ~/opt/blender/blender -b -P script.py -- out.glb).

Conventions: model faces Blender -Y (becomes +Z forward in three.js), Z up, origin on the ground at the centre.
Helpers take `f` = metres forward, `u` = metres up, `x` = metres to the right.
"""
import bpy, math, sys


def out_path():
    return sys.argv[sys.argv.index('--') + 1]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def lin(h):
    """sRGB hex -> linear rgb tuple."""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


_mats = {}


def mat(name, color, metal=0.0, rough=0.5, emit=None, emit_strength=3.0, image=None, coat=0.0):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(color), 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if coat:
        b.inputs['Coat Weight'].default_value = coat
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(emit), 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    if image is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    _mats[name] = m
    return m


def _finish(o, m, bevel, seg):
    o.data.materials.append(m)
    if bevel > 0:
        md = o.modifiers.new('bevel', 'BEVEL')
        md.width = bevel
        md.segments = seg
        md.limit_method = 'ANGLE'
        md.harden_normals = True
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    return o


def box(name, sx, sf, su, x, f, u, m, bevel=0.0, seg=2, rx=0.0, rz=0.0, uv_tile=None):
    """box sized (width, length, height) centred at (x, forward, up)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -f, u), rotation=(rx, 0, rz))
    o = bpy.context.object
    o.name = name
    o.scale = (sx, sf, su)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if uv_tile:
        for d in o.data.uv_layers.active.data:
            d.uv = (d.uv[0] * uv_tile[0], d.uv[1] * uv_tile[1])
    return _finish(o, m, bevel, seg)


def cyl(name, r, depth, x, f, u, m, axis='Z', verts=24, bevel=0.0, seg=2, r2=None):
    """cylinder along axis 'X' (sideways), 'Y' (forward) or 'Z' (up)."""
    rot = {'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0), 'Z': (0, 0, 0)}[axis]
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=(x, -f, u), rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=(x, -f, u), rotation=rot)
    o = bpy.context.object
    o.name = name
    return _finish(o, m, bevel, seg)


def tube(name, a, b, r, m, verts=10):
    """thin tube between points a=(x,f,u) and b."""
    import mathutils
    A = mathutils.Vector((a[0], -a[1], a[2]))
    B = mathutils.Vector((b[0], -b[1], b[2]))
    d = B - A
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d.length, location=(A + B) / 2)
    o = bpy.context.object
    o.name = name
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = d.to_track_quat('Z', 'Y')
    return _finish(o, m, 0, 0)


def image(name, w, h, fn):
    """procedural RGBA image; fn(x, y) -> (r, g, b, a) in 0..1 (sRGB)."""
    img = bpy.data.images.new(name, w, h, alpha=True)
    px = [0.0] * (w * h * 4)
    for y in range(h):
        for x in range(w):
            r, g, b, a = fn(x, y)
            i = (y * w + x) * 4
            px[i:i + 4] = (r, g, b, a)
    img.pixels = px
    img.pack()
    return img


def export():
    path = out_path()
    # bake modifiers and join everything into one object -> one draw call per material in the game
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    bpy.context.object.name = 'model'
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True, export_yup=True,
                              use_selection=False, export_cameras=False, export_lights=False)
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print(f'EXPORTED {path} objects={len(bpy.data.objects)} polys~{tris}')
