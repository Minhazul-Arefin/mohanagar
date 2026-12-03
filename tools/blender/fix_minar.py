# Shaheed Minar fix-ups (run by prop.py --pre): pale stone platform instead of the source's dark red,
# and the three steps squashed to ~0.5 m total (the game ground is flat; 2.6 m steps would swallow the player).
import bpy
for o in bpy.context.scene.objects:
    if o.name.startswith('floor'): o.location.z *= 0.2; o.scale.z *= 0.2
m = bpy.data.materials.get('floor')
if m and m.use_nodes:
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (0.78, 0.76, 0.72, 1); b.inputs['Roughness'].default_value = 0.8
