"""Bangladeshi CNG auto-rickshaw (3-wheeler with steel grille cage).
Run: ~/opt/blender/blender -b -P tools/blender/cng.py -- assets/models/cng.glb
"""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

reset()
GREEN = mat('Paint', '#2f8f3e', metal=0.35, rough=0.32, coat=0.6)
DARKG = mat('PaintDark', '#1f5e2a', metal=0.3, rough=0.45)
FRAME = mat('Frame', '#25733a', metal=0.5, rough=0.35)
RUBBER = mat('Rubber', '#141414', rough=0.85)
RIM = mat('Rim', '#b8bcc0', metal=0.9, rough=0.25)
CHROME = mat('Chrome', '#e0e0e0', metal=1.0, rough=0.12)
BLACK = mat('BlackPlastic', '#1b1b1b', rough=0.6)
SEAT = mat('Seat', '#2a1a14', rough=0.55, coat=0.3)
GLASS = mat('Glass', '#2c3b42', metal=0.1, rough=0.05)
LAMP = mat('Headlamp', '#fff6d8', rough=0.1, emit='#fff1c8', emit_strength=0.5)
AMBER = mat('Indicator', '#ff9a1f', rough=0.2, emit='#ff8a00', emit_strength=0.3)
RED = mat('Taillight', '#c4121b', rough=0.2, emit='#ff1a1a', emit_strength=0.3)
PLATE = mat('Plate', '#f2f2ee', rough=0.5)
FLOOR = mat('Floor', '#3a3a3a', rough=0.9)

# steel diamond-mesh grille (alpha cut-out). three.js side sets alphaTest on 'Grille'.
def grille_px(x, y):
    a = (x + y) % 16 < 2 or (x - y) % 16 < 2
    return (0.12, 0.36, 0.16, 1.0) if a else (0, 0, 0, 0)
GRILLE = mat('Grille', '#ffffff', metal=0.6, rough=0.4, image=image('grille', 64, 64, grille_px))

# ---- chassis & lower body ----
box('floor', 1.18, 2.25, 0.07, 0, -0.12, 0.43, FLOOR)
box('tub', 1.32, 1.85, 0.5, 0, -0.28, 0.7, GREEN, bevel=0.07, seg=3)
box('tub_trim', 1.34, 1.87, 0.05, 0, -0.28, 0.96, CHROME, bevel=0.02)
box('nose', 0.92, 0.62, 0.78, 0, 0.98, 0.8, GREEN, bevel=0.2, seg=4)
box('nose_skirt', 0.6, 0.3, 0.12, 0, 1.12, 0.44, BLACK, bevel=0.03)
box('dash', 1.2, 0.22, 0.25, 0, 0.66, 1.08, GREEN, bevel=0.06, seg=3)
# front mudguard over the single front wheel
box('fender', 0.34, 0.62, 0.06, 0, 1.06, 0.53, GREEN, bevel=0.03, rx=0.12)

# ---- cabin cage ----
U0, U1 = 0.98, 1.74
for x in (-0.64, 0.64):
    for f in (0.7, 0.06, -1.15):
        tube(f'post_{x}_{f}', (x, f, U0), (x, f, U1), 0.024, FRAME)
    for u in (U0, 1.36, U1 - 0.02):
        tube(f'rail_{x}_{u}', (x, 0.7, u), (x, -1.15, u), 0.018, FRAME)
# grille doors (driver section + passenger section) on both sides
for x in (-0.645, 0.645):
    box(f'grille_front_{x}', 0.012, 0.6, 0.7, x, 0.38, 1.36, GRILLE, uv_tile=(4, 4))
    box(f'grille_rear_{x}', 0.012, 1.17, 0.7, x, -0.55, 1.36, GRILLE, uv_tile=(7, 4))
# roof with drip rim
box('roof', 1.42, 2.08, 0.07, 0, -0.22, 1.79, GREEN, bevel=0.035, seg=3)
box('roof_rim', 1.46, 2.12, 0.03, 0, -0.22, 1.75, DARKG, bevel=0.01)
# windscreen + wiper
box('windscreen', 1.1, 0.025, 0.6, 0, 0.74, 1.42, GLASS, rx=0.16)
box('ws_top', 1.2, 0.06, 0.06, 0, 0.7, 1.73, FRAME, bevel=0.02)
tube('wiper', (-0.05, 0.765, 1.15), (0.3, 0.75, 1.45), 0.008, BLACK, verts=6)
# rear panel with small window
box('back', 1.32, 0.05, 0.76, 0, -1.2, 1.37, GREEN, bevel=0.02)
box('back_window', 0.7, 0.02, 0.3, 0, -1.23, 1.5, GLASS)

# ---- interior ----
box('bench', 1.1, 0.5, 0.12, 0, -0.68, 0.92, SEAT, bevel=0.04, seg=3)
box('backrest', 1.1, 0.1, 0.48, 0, -0.97, 1.2, SEAT, bevel=0.04, seg=3)
box('driver_seat', 0.46, 0.38, 0.11, 0, 0.18, 0.97, SEAT, bevel=0.04, seg=3)
cyl('steer_col', 0.03, 0.5, 0, 0.55, 0.95, BLACK, axis='Z', verts=10)
tube('handlebar', (-0.32, 0.5, 1.18), (0.32, 0.5, 1.18), 0.022, CHROME)
for x in (-0.32, 0.32):
    tube(f'grip_{x}', (x, 0.5, 1.18), (x + (0.1 if x > 0 else -0.1), 0.48, 1.18), 0.03, BLACK)
cyl('meter', 0.07, 0.04, 0, 0.62, 1.24, BLACK, axis='Y', verts=16)

# ---- lights & plates ----
cyl('headlamp_rim', 0.115, 0.09, 0, 1.28, 0.98, CHROME, axis='Y', verts=24, bevel=0.01)
cyl('headlamp', 0.095, 0.02, 0, 1.335, 0.98, LAMP, axis='Y', verts=24)
for x in (-0.38, 0.38):
    box(f'ind_f_{x}', 0.08, 0.05, 0.05, x, 1.2, 1.0, AMBER, bevel=0.015)
    box(f'tail_{x}', 0.12, 0.03, 0.08, x * 1.35, -1.33, 0.82, RED, bevel=0.01)
    box(f'mirror_{x}', 0.12, 0.02, 0.08, x * 1.9, 0.72, 1.5, CHROME, bevel=0.01)
    tube(f'mirror_arm_{x}', (x * 1.6, 0.72, 1.3), (x * 1.9, 0.72, 1.46), 0.01, BLACK, verts=6)
box('plate_f', 0.36, 0.02, 0.14, 0, 1.3, 0.6, PLATE, bevel=0.005)
box('plate_r', 0.36, 0.02, 0.14, 0, -1.34, 0.62, PLATE, bevel=0.005)
box('engine', 1.0, 0.4, 0.34, 0, -1.12, 0.55, DARKG, bevel=0.06, seg=2)

# ---- wheels: front single, rear pair ----
def wheel(name, x, f):
    cyl(name + '_tyre', 0.25, 0.15, x, f, 0.25, RUBBER, axis='X', verts=28, bevel=0.05, seg=3)
    cyl(name + '_rim', 0.15, 0.16, x, f, 0.25, RIM, axis='X', verts=20)
    cyl(name + '_hub', 0.05, 0.18, x, f, 0.25, CHROME, axis='X', verts=12)
wheel('wf', 0, 1.02)
wheel('wl', -0.62, -0.75)
wheel('wr', 0.62, -0.75)
for x in (-0.62, 0.62):
    box(f'guard_{x}', 0.2, 0.55, 0.04, x, -0.75, 0.53, DARKG, bevel=0.015)
    box(f'flap_{x}', 0.18, 0.02, 0.22, x, -1.03, 0.34, BLACK)

export()
