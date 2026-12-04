# prop.py --pre fix-up: models whose material file marks everything fully transparent (OBJ "d 0"):
# make every material opaque (the game tints glass and windows itself).
import bpy
for m in bpy.data.materials:
    if hasattr(m, 'blend_method'): m.blend_method = 'OPAQUE'
    if m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                for l in list(n.inputs['Alpha'].links): m.node_tree.links.remove(l)
                n.inputs['Alpha'].default_value = 1.0
