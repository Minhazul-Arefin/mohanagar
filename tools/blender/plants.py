"""Export a plants kit as one .glb of separate, origin-centred plants (for instancing in the game).

blender -b KIT.blend -P plants.py -- OUT.glb [--keep regex] [--tex 512]

Every mesh matching --keep (default: trees, bushes, flowers, hedge) is moved to the origin (standing on Z = 0),
its transforms applied, and kept as its own node named after the object. Textures shrunk to tex px, WebP.
"""
import bpy, sys, re

a = sys.argv[sys.argv.index('--') + 1:]
dst = a[0]; opt = {a[i][2:]: a[i + 1] for i in range(1, len(a) - 1, 2)}
keep = re.compile(opt.get('keep', r'^(Tree|Bush|Flowers-0[24]|Hedge)'), re.I); TEX = int(opt.get('tex', 512))
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH' or not keep.search(o.name): bpy.data.objects.remove(o, do_unlink=True)
for o in bpy.context.scene.objects:
    o.parent = None; o.location.x = o.location.y = 0
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    zmin = min(v.co.z for v in o.data.vertices)
    for v in o.data.vertices: v.co.z -= zmin
for img in bpy.data.images:
    if img.size[0] > TEX: img.scale(TEX, max(1, int(TEX * img.size[1] / img.size[0])))
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='WEBP', export_yup=True,
                          export_cameras=False, export_lights=False, export_animations=False)
print('PLANTS', dst, sorted(o.name for o in bpy.context.scene.objects))
