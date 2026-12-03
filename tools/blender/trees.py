"""Procedural Dhaka street trees -> assets/models/nature/trees.glb
blender -b --factory-startup -P tools/blender/trees.py -- out.glb [preview.png]

Six models, each a root object (named) with two materials: 'bark' and 'leaves' (leaf cards, alpha cut-out atlas):
  rain        - rain tree / shirish: wide spreading umbrella, fine feathery leaves
  mango       - dense rounded crown of broad dark leaves
  krishnachura- flame tree: flat umbrella, fine leaves sprinkled with red flowers
  debdaru     - Polyalthia: tall narrow column of drooping leaves (lines Dhaka's roads)
  palm_a/b    - coconut palms, curved trunks, drooping fronds
  *_p         - cheaper park versions of rain, mango and krishnachura
Leaf cards get normals pointing out of the crown so the canopy shades like one soft mass.
The leaf atlas and bark texture are painted here with numpy (no image files needed).
"""
import bpy, bmesh, sys, math, random
import numpy as np
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = args[0] if args else 'trees.glb'
PREVIEW = args[1] if len(args) > 1 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(7)
nrng = np.random.default_rng(7)

# ------------------------------------------------------------------ textures
A = 1024; C = A // 2  # atlas, 2x2 cells: 0 broad leaves, 1 fine leaves, 2 fine + red flowers, 3 palm frond
img = np.zeros((A, A, 4), np.float32)          # y down while painting
img[..., :3] = (0.22, 0.36, 0.12)              # leaf green behind the alpha, so mip-mapped edges don't go dark

def over(y0, y1, x0, x1, rgb, a):
    """paint rgb with coverage a over the atlas (straight alpha); fully clear pixels keep their fill colour"""
    dst = img[y0:y1, x0:x1]
    da = dst[..., 3:4]; a = a[..., None]
    oa = a + da * (1 - a)
    dst[..., :3] = np.where(oa > 1e-4, (rgb * a + dst[..., :3] * da * (1 - a)) / np.maximum(oa, 1e-4), dst[..., :3])
    dst[..., 3:4] = oa

def leaf(cx, cy, L, W, ang, col, rib=True, bound=(0, A, 0, A), tip=1.0):
    """ovate leaf from its base (cx, cy) pointing along ang, length L, half-width W (pixels)"""
    ca, sa = math.cos(ang), math.sin(ang)
    ex, ey = cx + ca * L, cy + sa * L
    x0 = int(max(bound[2], min(cx, ex) - W - 2)); x1 = int(min(bound[3], max(cx, ex) + W + 2))
    y0 = int(max(bound[0], min(cy, ey) - W - 2)); y1 = int(min(bound[1], max(cy, ey) + W + 2))
    if x1 <= x0 or y1 <= y0: return
    ys, xs = np.mgrid[y0:y1, x0:x1].astype(np.float32) + 0.5
    u = ((xs - cx) * ca + (ys - cy) * sa) / L            # 0 at base .. 1 at tip
    v = (-(xs - cx) * sa + (ys - cy) * ca)
    t = np.clip(u, 0, 1)
    half = W * np.power(np.clip(np.sin(np.pi * np.power(t, 0.8 * tip)), 0, 1), 0.8) + 1e-3
    d = np.abs(v) / half
    inside = (u >= 0) & (u <= 1)
    a = np.clip((1 - d) * half * 0.7, 0, 1) * inside
    if not a.any(): return
    shade = 0.82 + 0.28 * np.sign(v) * 0.5 + 0.12 * (1 - t)
    rgb = np.array(col, np.float32)[None, None, :] * shade[..., None]
    if rib: rgb = np.where((np.abs(v) < 0.9)[..., None] & (t < 0.92)[..., None], rgb * 0.7, rgb)
    over(y0, y1, x0, x1, np.clip(rgb, 0, 1), a)

def stem(x0, y0, x1, y1, w, col, bound):
    n = int(max(2, math.hypot(x1 - x0, y1 - y0) / 1.5))
    for k in range(n + 1):
        t = k / n; x = x0 + (x1 - x0) * t; y = y0 + (y1 - y0) * t
        r = w * (1 - 0.5 * t)
        xa, xb = int(max(bound[2], x - r - 1)), int(min(bound[3], x + r + 2)); ya, yb = int(max(bound[0], y - r - 1)), int(min(bound[1], y + r + 2))
        if xb <= xa or yb <= ya: continue
        ys, xs = np.mgrid[ya:yb, xa:xb].astype(np.float32) + 0.5
        a = np.clip(r + 0.5 - np.hypot(xs - x, ys - y), 0, 1)
        over(ya, yb, xa, xb, np.array(col, np.float32), a)

GREENS = [(0.20, 0.38, 0.10), (0.26, 0.44, 0.12), (0.17, 0.32, 0.09), (0.30, 0.48, 0.15), (0.22, 0.40, 0.14)]
def jit(c, s=0.06): return tuple(max(0, min(1, v * (1 + rng.uniform(-s, s)) + rng.uniform(-0.02, 0.02))) for v in c)

# cell 0 (top-left): broad leaves on twigs, a round cluster
B0 = (0, C, 0, C)
for k in range(14):
    a = rng.uniform(0, 2 * math.pi); r = rng.uniform(120, 200)
    stem(C / 2, C / 2 + 60, C / 2 + math.cos(a) * r * 0.7, C / 2 + math.sin(a) * r * 0.7, 2.2, (0.32, 0.24, 0.15), B0)
for k in range(150):
    a = rng.uniform(0, 2 * math.pi); r = 215 * math.sqrt(rng.uniform(0.02, 1))
    cx, cy = C / 2 + math.cos(a) * r * 0.82, C / 2 + math.sin(a) * r * 0.82
    L = rng.uniform(55, 85); ang = a + rng.uniform(-0.7, 0.7)
    cx -= math.cos(ang) * L * 0.4; cy -= math.sin(ang) * L * 0.4
    leaf(cx, cy, L, L * rng.uniform(0.2, 0.26), ang, jit(rng.choice(GREENS)), True, B0)

# cells 1, 2: fine pinnate leaves (rain tree, krishnachura); 2 gets flame-red flower clusters
def fine(ox, oy, flowers):
    Bd = (oy, oy + C, ox, ox + C)
    for k in range(34):
        a = rng.uniform(0, 2 * math.pi); r0 = rng.uniform(20, 90)
        sx, sy = ox + C / 2 + math.cos(a) * r0, oy + C / 2 + math.sin(a) * r0
        L = rng.uniform(140, 220); ang = a + rng.uniform(-0.5, 0.5)
        ex, ey = sx + math.cos(ang) * L, sy + math.sin(ang) * L
        stem(sx, sy, ex, ey, 1.4, (0.30, 0.34, 0.14), Bd)
        n = int(L / 9)
        for i in range(2, n):
            t = i / n; px, py = sx + (ex - sx) * t, sy + (ey - sy) * t
            ll = rng.uniform(17, 25) * (1 - 0.35 * t)
            for side in (-1, 1):
                leaf(px, py, ll, ll * 0.32, ang + side * rng.uniform(0.9, 1.3), jit(rng.choice(GREENS), 0.1), False, Bd)
    if flowers:
        for k in range(26):
            a = rng.uniform(0, 2 * math.pi); r = 200 * math.sqrt(rng.uniform(0, 1))
            fx, fy = ox + C / 2 + math.cos(a) * r, oy + C / 2 + math.sin(a) * r
            for j in range(rng.randint(4, 8)):
                px, py = fx + rng.uniform(-18, 18), fy + rng.uniform(-18, 18)
                col = rng.choice([(0.86, 0.16, 0.06), (0.93, 0.30, 0.05), (0.78, 0.10, 0.06), (0.95, 0.45, 0.10)])
                for p in range(5):
                    pa = p / 5 * 2 * math.pi + rng.uniform(0, 1)
                    leaf(px, py, rng.uniform(8, 12), 4.5, pa, jit(col, 0.05), False, Bd, tip=0.6)
fine(C, 0, False)
fine(0, C, True)

# cell 3 (bottom-right): one coconut frond, base at the bottom, tip at the top
B3 = (C, A, C, A)
fx0, fy0, fx1, fy1 = C + C / 2, A - 6, C + C / 2 + 14, C + 6
stem(fx0, fy0, fx1, fy1, 5, (0.55, 0.52, 0.28), B3)
n = 46
for i in range(3, n):
    t = i / n; px, py = fx0 + (fx1 - fx0) * t, fy0 + (fy1 - fy0) * t
    L = 230 * math.sin(math.pi * min(1, 0.15 + t * 0.95)) ** 0.7 * (1 - 0.35 * t) + 20
    for side in (-1, 1):
        ang = -math.pi / 2 + side * (1.05 - 0.45 * t) + rng.uniform(-0.05, 0.05)
        leaf(px, py, L, 6.5, ang, jit((0.36, 0.50, 0.14) if rng.random() < 0.8 else (0.48, 0.52, 0.18), 0.08), True, B3, tip=0.5)

def to_image(name, arr):
    h, w = arr.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=True)
    im.pixels = np.ascontiguousarray(arr[::-1]).ravel()
    im.pack(); return im

leaf_img = to_image('leaves', img)

# bark: vertical fissures (tiles on the tubes: u around, v along)
bw, bh = 256, 256
yy, xx = np.mgrid[0:bh, 0:bw].astype(np.float32)
noise = np.zeros((bh, bw), np.float32)
for f, amp in [(4, 0.5), (9, 0.3), (23, 0.2)]:
    ph = nrng.uniform(0, 6.28, 3)
    noise += amp * np.sin(xx / bw * 2 * np.pi * f + np.sin(yy / bh * 2 * np.pi * 2 + ph[0]) * 1.5 + ph[1])
fiss = np.clip(1 - np.abs(noise) * 1.8, 0, 1) ** 3
base = np.array((0.34, 0.29, 0.24), np.float32)
grain = nrng.normal(0, 0.035, (bh, bw)).astype(np.float32)
bark = np.ones((bh, bw, 4), np.float32)
bark[..., :3] = base[None, None, :] * (1 - 0.55 * fiss[..., None]) + grain[..., None]
bark_img = to_image('bark', np.clip(bark, 0, 1))

def material(name, image, clip):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = image
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if clip: nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.85 if clip else 0.95
    m.use_backface_culling = False
    return m

M_BARK = material('bark', bark_img, False)
M_LEAF = material('leaves', leaf_img, True)
CELL = {0: (0, 0.5), 1: (0.5, 0.5), 2: (0, 0), 3: (0.5, 0)}   # uv origin of each atlas cell (v up)

# ------------------------------------------------------------------ geometry helpers
class Mesh:
    def __init__(self):
        self.bm = bmesh.new(); self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.mat = []                 # face material index
        self.card_normals = []        # (vertex, normal) overrides for leaf cards
    def tube(self, pts, radii, sides=6, v_scale=0.5):
        rings = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            a = d.orthogonal().normalized(); b = d.cross(a).normalized()
            rings.append([self.bm.verts.new(p + (a * math.cos(k / sides * 2 * math.pi) + b * math.sin(k / sides * 2 * math.pi)) * radii[i]) for k in range(sides)])
        L = 0
        for i in range(len(pts) - 1):
            L2 = L + (pts[i + 1] - pts[i]).length
            for k in range(sides):
                f = self.bm.faces.new((rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]))
                f.material_index = 0; f.smooth = True
                for lp, (u, v) in zip(f.loops, ((k / sides, L * v_scale), ((k + 1) / sides, L * v_scale), ((k + 1) / sides, L2 * v_scale), (k / sides, L2 * v_scale))):
                    lp[self.uv].uv = (u, v)
            L = L2
    def card(self, c, size, normal_dir, cell, up=None, aspect=1.0):
        """a square leaf card centred at c, facing roughly normal_dir; leaf normals point out of the crown"""
        n = normal_dir.normalized()
        up = (up or Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.3, 1)))).normalized()
        a = n.cross(up)
        if a.length < 1e-3: a = n.orthogonal()
        a.normalize(); b = a.cross(n).normalized()
        ang = rng.uniform(0, 2 * math.pi); a, b = a * math.cos(ang) + b * math.sin(ang), -a * math.sin(ang) + b * math.cos(ang)
        hx, hy = size / 2, size * aspect / 2
        vs = [self.bm.verts.new(c + a * sx * hx + b * sy * hy) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        f = self.bm.faces.new(vs); f.material_index = 1; f.smooth = True
        u0, v0 = CELL[cell]; e = 0.004
        for lp, (u, v) in zip(f.loops, ((u0 + e, v0 + e), (u0 + 0.5 - e, v0 + e), (u0 + 0.5 - e, v0 + 0.5 - e), (u0 + e, v0 + 0.5 - e))):
            lp[self.uv].uv = (u, v)
        return vs
    def frond(self, base, direction, length, width, droop):
        """a coconut frond: a bent strip, UVs along the frond on atlas cell 3"""
        d = Vector((direction.x, direction.y, 0)).normalized()
        side = Vector((-d.y, d.x, 0)) * (width / 2)
        seg = 7; prev = None; out = []
        rise = direction.z
        for i in range(seg + 1):
            t = i / seg
            p = base + d * length * t + Vector((0, 0, length * (rise * t - droop * t * t)))
            w = 0.35 + 0.65 * math.sin(math.pi * min(1, 0.12 + t))
            ring = [self.bm.verts.new(p - side * w + Vector((0, 0, -0.12 * w))), self.bm.verts.new(p + side * w + Vector((0, 0, -0.12 * w)))]
            if prev:
                f = self.bm.faces.new((prev[0], prev[1], ring[1], ring[0])); f.material_index = 1; f.smooth = True
                for lp, (u, v) in zip(f.loops, ((0.5 + 0.004, (i - 1) / seg * 0.5), (1 - 0.004, (i - 1) / seg * 0.5), (1 - 0.004, i / seg * 0.5), (0.5 + 0.004, i / seg * 0.5))):
                    lp[self.uv].uv = (u, v)
            prev = ring
    def finish(self, name, crown_centres, up_bias=0.45):
        me = bpy.data.meshes.new(name); self.bm.to_mesh(me); self.bm.free()
        me.materials.append(M_BARK); me.materials.append(M_LEAF)
        # leaf normals: away from the nearest crown centre, tilted up -> soft round canopy shading
        normals = []
        leafv = set()
        for p in me.polygons:
            if p.material_index == 1: leafv.update(p.vertices)
        for v in me.vertices:
            if v.index in leafv:
                c = min(crown_centres, key=lambda q: (q - v.co).length)
                n = (v.co - c); n = n.normalized() if n.length > 1e-4 else Vector((0, 0, 1))
                normals.append((n + Vector((0, 0, up_bias))).normalized())
            else: normals.append(None)
        me.update()
        vn = [n if n is not None else v.normal.copy() for n, v in zip(normals, me.vertices)]
        me.normals_split_custom_set_from_vertices(vn)
        ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
        return ob

def curve(p0, d, L, n, bend):
    pts = [p0.copy()]; dd = d.normalized()
    for i in range(n):
        dd = (dd + bend * (1 / n)).normalized(); pts.append(pts[-1] + dd * (L / n))
    return pts

def branchy(m, base, d, L, r, depth, tips, spread, lift):
    """recursive branches; collects (tip position, size) for leaf clusters"""
    seg = 2 if depth == 0 else 3                     # twigs hide inside the crown: keep them cheap
    pts = curve(base, d, L, seg, Vector((0, 0, lift)))
    m.tube(pts, [r * (1 - 0.55 * i / seg) for i in range(seg + 1)], sides=(3, 4, 5)[min(depth, 2)])
    end = pts[-1]
    if depth == 0:
        tips.append((end, L)); return
    k = 2 if depth > 1 else rng.choice((2, 3))
    for j in range(k):
        az = rng.uniform(0, 2 * math.pi)
        side = Vector((math.cos(az), math.sin(az), 0))
        nd = (d.normalized() + side * spread).normalized()
        branchy(m, end, nd, L * rng.uniform(0.62, 0.78), r * 0.6, depth - 1, tips, spread, lift)
        tips.append((end + (nd * L * 0.3), L * 0.6))

def leaf_clusters(m, tips, per, size, cell, centre_of, scale_xy=1.0, droop=0.0):
    for p, L in tips:
        for k in range(per):
            g = lambda sd: max(-1.5 * sd, min(1.5 * sd, rng.gauss(0, sd)))  # no stray cards far off the crown
            off = Vector((g(1), g(1), g(0.35))) * size * 0.42
            c = p + off + Vector((0, 0, size * 0.25 - droop))  # leaves sit on and above the twigs
            out = c - centre_of(c)
            n = Vector((out.x * scale_xy, out.y * scale_xy, out.z + 0.6))
            m.card(c, size * rng.uniform(0.8, 1.2), n, cell if not callable(cell) else cell())

# ------------------------------------------------------------------ the trees
def spreading(name, H, trunkH, R, depth, cell, per, size, spread, lift, flatten):
    m = Mesh(); tips = []
    lean = Vector((rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), 1))
    trunk = curve(Vector((0, 0, -0.3)), lean, trunkH + 0.3, 4, Vector((rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), 0)))
    m.tube(trunk, [R * 1.25, R, R * 0.92, R * 0.85, R * 0.8], sides=7)
    top = trunk[-1]
    n = 4 if depth >= 2 else 3
    for j in range(n):
        az = j / n * 2 * math.pi + rng.uniform(-0.3, 0.3)
        d = Vector((math.cos(az) * spread, math.sin(az) * spread, 1))
        branchy(m, top, d, (H - trunkH) * 0.55, R * 0.62, depth, tips, spread * 0.9, lift)
    cz = sum(p.z for p, _ in tips) / len(tips)
    centre = Vector((0, 0, cz - (H - trunkH) * 0.15 * flatten))
    leaf_clusters(m, tips, per, size, cell, lambda c: centre, 1.0)
    return m.finish(name, [centre])

def debdaru(name, H):
    m = Mesh(); R = 0.2
    trunk = curve(Vector((0, 0, -0.3)), Vector((0.02, 0, 1)), H * 0.95, 6, Vector((0, 0, 0)))
    m.tube(trunk, [R * 1.2, R, R * 0.85, R * 0.7, R * 0.55, R * 0.4, R * 0.25], sides=6)
    centres = []
    for i in range(16):                       # stacked tiers of short drooping branches
        z = H * (0.18 + 0.8 * i / 16); w = 1.5 * (1 - (i / 16) ** 1.4) + 0.4
        centres.append(Vector((0, 0, z)))
        for k in range(7):
            az = rng.uniform(0, 2 * math.pi); d = Vector((math.cos(az), math.sin(az), 0))
            c = Vector((0, 0, z)) + d * w * rng.uniform(0.45, 0.95) + Vector((0, 0, rng.uniform(-0.4, 0.2)))
            m.card(c, rng.uniform(1.3, 1.8), d + Vector((0, 0, 0.1)), 0, up=Vector((0, 0, -1)) + d * 0.3, aspect=1.25)
    return m.finish(name, centres, up_bias=0.15)

def palm(name, H, lean):
    m = Mesh()
    d = Vector((lean, 0, 1)).normalized()
    trunk = curve(Vector((0, 0, -0.3)), d, H + 0.3, 8, Vector((-lean * 0.9, 0, 0.2)))
    m.tube(trunk, [0.24, 0.2, 0.19, 0.18, 0.17, 0.165, 0.16, 0.155, 0.15], sides=7, v_scale=1.6)
    top = trunk[-1]
    for k in range(18):                       # fronds
        az = k / 18 * 2 * math.pi + rng.uniform(-0.15, 0.15)
        rise = rng.uniform(-0.15, 0.65) if k % 2 else rng.uniform(0.2, 0.9)
        m.frond(top + Vector((0, 0, 0.1)), Vector((math.cos(az), math.sin(az), rise)), rng.uniform(3.6, 4.6), 2.1, rng.uniform(0.7, 1.2))
    for k in range(5):                        # coconuts: little dark lumps under the crown
        az = rng.uniform(0, 2 * math.pi); c = top + Vector((math.cos(az) * 0.28, math.sin(az) * 0.28, -0.35))
        bmesh.ops.create_icosphere(m.bm, subdivisions=1, radius=0.17, matrix=Matrix.Translation(c))
    ob = m.finish(name, [top + Vector((0, 0, 0.6))], up_bias=0.6)
    return ob

trees = [
    spreading('rain', 10, 3.0, 0.32, 2, lambda: 1 if rng.random() < 0.6 else 0, 8, 2.8, 1.25, 0.0, 1.0),
    spreading('mango', 8, 2.2, 0.28, 2, 0, 7, 2.6, 0.9, 0.15, 0.4),
    spreading('krishnachura', 8, 2.8, 0.26, 2, lambda: 2 if rng.random() < 0.7 else 1, 7, 2.7, 1.5, 0.1, 1.2),
    debdaru('debdaru', 11),
    palm('palm_a', 9.5, 0.18),
    palm('palm_b', 8.0, -0.05),
    # lighter park versions (one less level of twigs, fewer and bigger leaf cards): thousands of these fill the parks
    spreading('rain_p', 10, 3.0, 0.32, 1, lambda: 1 if rng.random() < 0.6 else 0, 8, 3.4, 1.25, 0.0, 1.0),
    spreading('mango_p', 8, 2.2, 0.28, 1, 0, 8, 3.1, 0.9, 0.15, 0.4),
    spreading('krishnachura_p', 8, 2.8, 0.26, 1, lambda: 2 if rng.random() < 0.7 else 1, 7, 3.3, 1.5, 0.1, 1.2),
]
# coconuts belong to bark; any icosphere faces (no uv) got material 0 already
for i, ob in enumerate(trees):
    ob.location.x = (i - 2.5) * 14 if i < 6 else (i - 8.5) * 14
    if i >= 6: ob.location.y = 30
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    dims = ob.dimensions
    print('TREE', ob.name, 'tris', tris, 'size', [round(v, 1) for v in dims])

if PREVIEW:
    import mathutils
    bpy.ops.mesh.primitive_plane_add(size=200)
    g = bpy.data.materials.new('g'); g.diffuse_color = (0.45, 0.5, 0.35, 1); bpy.context.object.data.materials.append(g)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); bpy.context.collection.objects.link(sun)
    sun.data.energy = 3.5; sun.rotation_euler = (0.75, 0.2, 0.9)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.65, 0.8, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.9; bpy.context.scene.world = w
    for m in (M_LEAF,):
        m.blend_method = 'CLIP' if hasattr(m, 'blend_method') else None
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam)
    cam.location = (0, -95, 12); cam.rotation_euler = (math.radians(85), 0, 0); cam.data.lens = 40
    s = bpy.context.scene; s.camera = cam; s.render.engine = 'BLENDER_EEVEE_NEXT'
    s.render.resolution_x, s.render.resolution_y = 1400, 520; s.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    if len(args) > 2:  # street-level close-up of the rain tree, mango and krishnachura
        cam.location = (-14, -26, 2.2); cam.rotation_euler = (math.radians(93), 0, 0); cam.data.lens = 24
        s.render.resolution_x, s.render.resolution_y = 1200, 700; s.render.filepath = args[2]
        bpy.ops.render.render(write_still=True)

for ob in trees: ob.location.x = 0
bpy.ops.object.select_all(action='DESELECT')
for ob in trees: ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_image_format='WEBP', export_yup=True,
                          export_cameras=False, export_lights=False, export_animations=False)
print('WROTE', OUT)
