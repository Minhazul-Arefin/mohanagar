# prop.py --pre fix-up: older models shade with a Diffuse BSDF, which the glTF exporter ignores (their colour
# textures get dropped). Swap each Diffuse BSDF for a Principled one fed by the same colour input.
import bpy
for m in bpy.data.materials:
    if not m.use_nodes: continue
    nt = m.node_tree
    for d in [n for n in nt.nodes if n.type == 'BSDF_DIFFUSE']:
        p = nt.nodes.new('ShaderNodeBsdfPrincipled'); p.location = d.location
        p.inputs['Roughness'].default_value = 0.8; p.inputs['Metallic'].default_value = 0.1
        src = d.inputs['Color'].links[0].from_socket if d.inputs['Color'].links else None
        if src: nt.links.new(src, p.inputs['Base Color'])
        else: p.inputs['Base Color'].default_value = d.inputs['Color'].default_value
        for l in list(d.outputs[0].links): nt.links.new(p.outputs[0], l.to_socket)
        nt.nodes.remove(d)
