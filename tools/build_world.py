#!/usr/bin/env python3
"""Cut the game world out of the Bangladesh OpenStreetMap extract and write tiled map data.

Run with Blender's Python (has osmium installed into tools/.pylib):
    PYTHONPATH=tools/.pylib ~/opt/blender/4.2/python/bin/python3.11 tools/build_world.py

Input : tools/osm_cache/bangladesh-latest.osm.pbf  (https://download.geofabrik.de/asia/bangladesh.html)
Output: data/world/meta.json   origin, size, tile index, places, big areas (rivers, lakes, airport, cantonment)
        data/world/roads.json  every road / rail / runway for the whole area (driving + traffic + minimap)
        data/world/t/I_J.json  buildings and small areas per 400 m tile (streamed in around the player)
Map data (c) OpenStreetMap contributors, ODbL.
"""
import json, math, os, sys, collections
import osmium

# Airport (north) -> Sadarghat on the Buriganga (south); west edge includes Sher-e-Bangla Nagar (Sangsad Bhaban)
S, N, W, E = 23.700, 23.866, 90.366, 90.445
LAT0, LON0 = (S + N) / 2, (W + E) / 2
KX, KZ = 111320 * math.cos(math.radians(LAT0)), 110540
TILE = 400
M = 0.004  # margin (degrees) so roads leaving the box keep going a bit
HERE = os.path.dirname(os.path.abspath(__file__))
PBF = os.path.join(HERE, 'osm_cache', 'bangladesh-latest.osm.pbf')
OUT = os.path.join(HERE, '..', 'data', 'world')

ROAD_W = {'motorway': 16, 'motorway_link': 8, 'trunk': 16, 'trunk_link': 8, 'primary': 13, 'primary_link': 7,
          'secondary': 10, 'secondary_link': 6.5, 'tertiary': 8, 'tertiary_link': 6, 'unclassified': 6,
          'residential': 5.5, 'living_street': 4.2, 'service': 4, 'pedestrian': 4, 'footway': 2.5, 'construction': 12}
RAIL = {'rail', 'light_rail', 'subway'}


def xz(lon, lat):
    return [round((lon - LON0) * KX, 1), round(-(lat - LAT0) * KZ, 1)]


def inbox(lon, lat, m=0.0):
    return S - m < lat < N + m and W - m < lon < E + m


class Handler(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.nodes = {}       # osm node id -> index
        self.coords = []
        self.roads, self.rails, self.aero = [], [], []
        self.buildings, self.small, self.big, self.pois = [], [], [], []

    def ni(self, n):
        i = self.nodes.get(n.ref)
        if i is None:
            i = len(self.coords); self.nodes[n.ref] = i; self.coords.append(xz(n.lon, n.lat))
        return i

    def node(self, n):
        t = n.tags
        if 'name' in t and (('amenity' in t) or ('shop' in t) or ('aeroway' in t) or ('tourism' in t) or ('leisure' in t)) and inbox(n.location.lon, n.location.lat):
            x, z = xz(n.location.lon, n.location.lat)
            self.pois.append({'n': t.get('name:en') or t['name'], 'x': x, 'z': z, 'a': t.get('amenity') or t.get('shop') or t.get('aeroway') or t.get('tourism') or t.get('leisure')})

    def way(self, w):
        t = w.tags
        hw, rw, aw = t.get('highway'), t.get('railway'), t.get('aeroway')
        if not (hw in ROAD_W or rw in RAIL or aw in ('runway', 'taxiway')):
            return
        try:
            locs = [(n.lon, n.lat) for n in w.nodes]
        except osmium.InvalidLocationError:
            return
        if len(locs) < 2 or not any(inbox(lo, la, M) for lo, la in locs):
            return
        nd = [self.ni(n) for n in w.nodes]
        lv = t.get('layer', '0')
        layer = int(lv) if lv.lstrip('-').isdigit() else 0
        bridge = 1 if t.get('bridge') in ('yes', 'viaduct') else 0
        if hw in ROAD_W:
            if hw == 'construction' and not bridge:
                return
            width = ROAD_W[hw]
            if t.get('lanes', '').isdigit() and hw.startswith(('motorway', 'trunk', 'primary', 'secondary')):
                width = max(width if t.get('oneway') != 'yes' else 0, int(t['lanes']) * 3.3 + 1)
            self.roads.append({'t': hw, 'n': t.get('name:en') or t.get('name', ''), 'w': width,
                               'o': 1 if t.get('oneway') in ('yes', '1') or hw.startswith('motorway') else 0,
                               'b': bridge, 'l': layer, 'nd': nd})
        elif rw in RAIL:
            self.rails.append({'k': rw, 'svc': t.get('service', ''), 'b': bridge, 'nd': nd, 'n': t.get('name:en') or t.get('name', '')})
        else:
            w_ = t.get('width', '')
            try: width = float(w_)
            except ValueError: width = 45 if aw == 'runway' else 18
            self.aero.append({'k': aw, 'w': width, 'nd': nd, 'n': t.get('ref', '')})

    def area(self, a):
        t = a.tags
        kind = None
        if 'building' in t: kind = 'building'
        elif t.get('natural') == 'water' or 'water' in t or t.get('waterway') == 'riverbank' or t.get('landuse') in ('basin', 'reservoir'): kind = 'water'
        elif t.get('leisure') in ('pitch', 'track'): kind = 'pitch'
        elif t.get('leisure') in ('park', 'playground', 'garden', 'golf_course') or t.get('landuse') in ('grass', 'recreation_ground', 'village_green', 'meadow'): kind = 'grass'
        elif t.get('landuse') == 'military' or t.get('military'): kind = 'military'
        elif t.get('aeroway') in ('apron', 'aerodrome'): kind = t['aeroway']
        if not kind:
            return
        try:
            rings = []
            for outer in a.outer_rings():
                pts = [(n.lon, n.lat) for n in outer]
                holes = [[(n.lon, n.lat) for n in inner] for inner in a.inner_rings(outer)]
                rings.append((pts, holes))
        except osmium.InvalidLocationError:
            return
        for pts, holes in rings:
            if len(pts) < 4: continue
            if kind != 'building':  # big rivers/lakes/airports: keep the part inside the map
                bx = (W - M, S - M, E + M, N + M)
                if max(p[0] for p in pts) < bx[0] or min(p[0] for p in pts) > bx[2] or max(p[1] for p in pts) < bx[1] or min(p[1] for p in pts) > bx[3]: continue
                pts = clip(pts, *bx)
                if len(pts) < 4: continue
                holes = [c for c in (clip(hl, *bx) for hl in holes) if len(c) >= 4]
            lo = sum(p[0] for p in pts) / len(pts); la = sum(p[1] for p in pts) / len(pts)
            if not inbox(lo, la, M if kind != 'building' else 0): continue
            P = [c for p in pts[:-1] for c in xz(*p)]
            if kind == 'building':
                b = {'p': P}
                lv = t.get('building:levels', '')
                if lv.isdigit() and int(lv) > 0: b['lv'] = int(lv)
                h = t.get('height', '').replace('m', '').strip()
                try: b['h'] = round(float(h), 1)
                except ValueError: pass
                bt = t.get('building')
                if t.get('amenity') == 'place_of_worship' or bt == 'mosque': b['k'] = 'mosque'
                elif t.get('amenity') in ('school', 'college', 'university') or bt in ('school', 'college', 'university'): b['k'] = 'school'
                elif bt in ('roof', 'shed', 'hut', 'kiosk', 'garage'): b['k'] = 'shed'
                elif bt in ('commercial', 'retail', 'office') or 'shop' in t: b['k'] = 'shop'
                elif t.get('aeroway') == 'terminal' or bt == 'terminal': b['k'] = 'terminal'
                if t.get('name:en') or t.get('name'): b['n'] = t.get('name:en') or t.get('name')
                self.buildings.append(b)
            else:
                rec = {'k': kind, 'p': P}
                if holes: rec['h'] = [[c for p in hl[:-1] for c in xz(*p)] for hl in holes if len(hl) >= 4]
                xs, zs = P[0::2], P[1::2]
                span = max(max(xs) - min(xs), max(zs) - min(zs))
                (self.big if span > TILE * 0.6 or kind in ('water', 'military', 'aerodrome', 'apron') else self.small).append(rec)


def clip(ring, x0, y0, x1, y1):
    """Sutherland-Hodgman clip of a lon/lat ring to a box (keeps huge rivers/lakes manageable)."""
    def cut(pts, inside, inter):
        out = []
        for i in range(len(pts)):
            a, b = pts[i - 1], pts[i]
            if inside(b):
                if not inside(a): out.append(inter(a, b))
                out.append(b)
            elif inside(a): out.append(inter(a, b))
        return out
    def ix(a, b, x): t = (x - a[0]) / (b[0] - a[0]); return (x, a[1] + t * (b[1] - a[1]))
    def iy(a, b, y): t = (y - a[1]) / (b[1] - a[1]); return (a[0] + t * (b[0] - a[0]), y)
    pts = ring[:-1] if ring[0] == ring[-1] else ring
    for inside, inter in ((lambda p: p[0] >= x0, lambda a, b: ix(a, b, x0)), (lambda p: p[0] <= x1, lambda a, b: ix(a, b, x1)),
                          (lambda p: p[1] >= y0, lambda a, b: iy(a, b, y0)), (lambda p: p[1] <= y1, lambda a, b: iy(a, b, y1))):
        if not pts: break
        pts = cut(pts, inside, inter)
    return pts + pts[:1] if len(pts) >= 3 else []


def tile_of(P):
    xs, zs = P[0::2], P[1::2]
    return math.floor(sum(xs) / len(xs) / TILE), math.floor(sum(zs) / len(zs) / TILE)


def main():
    if not os.path.exists(PBF):
        sys.exit('missing ' + PBF)
    h = Handler()
    h.apply_file(PBF, locations=True, idx='flex_mem')
    os.makedirs(os.path.join(OUT, 't'), exist_ok=True)
    tiles = collections.defaultdict(lambda: {'b': [], 'a': []})
    for b in h.buildings: tiles[tile_of(b['p'])]['b'].append(b)
    for a in h.small: tiles[tile_of(a['p'])]['a'].append(a)
    for f in os.listdir(os.path.join(OUT, 't')): os.remove(os.path.join(OUT, 't', f))
    for (i, j), d in tiles.items():
        json.dump(d, open(os.path.join(OUT, 't', f'{i}_{j}.json'), 'w'), separators=(',', ':'))
    half = [round((E - W) / 2 * KX), round((N - S) / 2 * KZ)]
    json.dump({'nodes': h.coords, 'roads': h.roads, 'rails': h.rails, 'aero': h.aero},
              open(os.path.join(OUT, 'roads.json'), 'w'), separators=(',', ':'))
    json.dump({'origin': [LAT0, LON0], 'half': half, 'tile': TILE,
               'tiles': sorted([[i, j, len(d['b'])] for (i, j), d in tiles.items()]),
               'pois': h.pois, 'areas': h.big, 'attribution': '© OpenStreetMap contributors (ODbL)'},
              open(os.path.join(OUT, 'meta.json'), 'w'), separators=(',', ':'))
    sz = lambda p: os.path.getsize(os.path.join(OUT, p)) // 1024
    print(f'roads {len(h.roads)} rails {len(h.rails)} aero {len(h.aero)} buildings {len(h.buildings)} '
          f'small areas {len(h.small)} big areas {len(h.big)} pois {len(h.pois)} tiles {len(tiles)}')
    print(f'roads.json {sz("roads.json")} KB, meta.json {sz("meta.json")} KB, half {half}')


if __name__ == '__main__':
    main()
