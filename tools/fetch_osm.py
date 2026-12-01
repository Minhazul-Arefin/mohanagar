#!/usr/bin/env python3
"""Download OpenStreetMap data for Khilgaon and convert it to data/khilgaon.json (local metres).

Usage:  python3 tools/fetch_osm.py            # download (cached in tools/osm_cache) + convert
Change BBOX to cover a different area. Map data (c) OpenStreetMap contributors, ODbL.
"""
import json, math, os, glob, time, urllib.request, hashlib

S, N, W, E = 23.738, 23.756, 90.416, 90.434      # south, north, west, east
LAT0, LON0 = (S + N) / 2, (W + E) / 2
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, 'osm_cache')
OUT = os.path.join(HERE, '..', 'data', 'khilgaon.json')
KX = 111320 * math.cos(math.radians(LAT0))
KZ = 110540


def fetch():
    os.makedirs(CACHE, exist_ok=True)
    step = 0.006
    la = S
    while la < N - 1e-9:
        lo = W
        while lo < E - 1e-9:
            fn = os.path.join(CACHE, f't_{la:.3f}_{lo:.3f}.json')
            if not os.path.exists(fn):
                url = f'https://api.openstreetmap.org/api/0.6/map.json?bbox={lo},{la},{min(lo+step,E)},{min(la+step,N)}'
                req = urllib.request.Request(url, headers={'User-Agent': 'osm-3d-viewer/1.0'})
                open(fn, 'wb').write(urllib.request.urlopen(req, timeout=180).read())
                print('downloaded', fn)
                time.sleep(1)
            lo += step
        la += step


def xz(n):
    return [round((n['lon'] - LON0) * KX, 1), round(-(n['lat'] - LAT0) * KZ, 1)]


ROAD_W = {'trunk': 16, 'primary': 13, 'primary_link': 7, 'secondary': 10, 'secondary_link': 6.5,
          'tertiary': 8, 'tertiary_link': 6, 'unclassified': 6, 'residential': 5.5, 'living_street': 4.2,
          'service': 4, 'pedestrian': 4, 'construction': 12}


def convert():
    nodes, ways = {}, {}
    for f in glob.glob(os.path.join(CACHE, 't_*.json')):
        for e in json.load(open(f))['elements']:
            if e['type'] == 'node': nodes[e['id']] = e
            elif e['type'] == 'way': ways[e['id']] = e
    inside = lambda n: S - 0.002 < n['lat'] < N + 0.002 and W - 0.002 < n['lon'] < E + 0.002
    idx, out_nodes = {}, []

    def ni(nid):
        if nid not in idx:
            idx[nid] = len(out_nodes); out_nodes.append(xz(nodes[nid]))
        return idx[nid]

    roads, rails, buildings, areas, pois = [], [], [], [], []
    for w in ways.values():
        t = w.get('tags', {})
        nds = [n for n in w['nodes'] if n in nodes]
        if len(nds) < 2 or not any(inside(nodes[n]) for n in nds): continue
        hw = t.get('highway')
        if hw in ROAD_W or hw in ('footway',):
            if hw == 'construction' and t.get('bridge') != 'yes': continue
            width = ROAD_W.get(hw, 2.5)
            if t.get('lanes', '').isdigit() and hw.startswith(('primary', 'secondary', 'trunk')):
                width = max(width if t.get('oneway') != 'yes' else 0, int(t['lanes']) * 3.3 + 1)
            roads.append({'t': hw, 'n': t.get('name:en') or t.get('name', ''), 'w': width,
                          'o': 1 if t.get('oneway') in ('yes', '1') else 0,
                          'b': 1 if t.get('bridge') == 'yes' else 0,
                          'l': int(t['layer']) if t.get('layer', '').lstrip('-').isdigit() else 0,
                          'nd': [ni(n) for n in nds]})
        elif t.get('railway') == 'rail':
            rails.append({'nd': [ni(n) for n in nds], 'svc': t.get('service', '')})
        elif 'building' in t and nds[0] == nds[-1] and len(nds) >= 4:
            pts = [xz(nodes[n]) for n in nds[:-1]]
            lv = t.get('building:levels', '')
            kind = 'house'
            if t.get('amenity') == 'place_of_worship' or t.get('building') == 'mosque': kind = 'mosque'
            elif t.get('amenity') in ('school', 'college') or t.get('building') in ('school', 'college'): kind = 'school'
            elif t.get('building') in ('roof', 'shed', 'hut', 'kiosk'): kind = 'shed'
            elif t.get('building') in ('commercial', 'retail') or t.get('shop'): kind = 'shop'
            b = {'p': [c for p in pts for c in p], 'k': kind}
            if lv.isdigit() and int(lv) > 0: b['lv'] = int(lv)
            if t.get('name:en') or t.get('name'): b['n'] = t.get('name:en') or t.get('name')
            buildings.append(b)
        elif nds[0] == nds[-1]:
            k = None
            if t.get('natural') == 'water' or 'water' in t or t.get('landuse') in ('basin', 'reservoir'): k = 'water'
            elif t.get('leisure') in ('pitch', 'track'): k = 'pitch'
            elif t.get('leisure') in ('park', 'playground', 'garden') or t.get('landuse') in ('grass', 'recreation_ground', 'village_green'): k = 'grass'
            if k:
                areas.append({'k': k, 'p': [c for n in nds[:-1] for c in xz(nodes[n])]})
        if t.get('name') and (t.get('amenity') or t.get('shop') or t.get('leisure')) and nds[0] == nds[-1]:
            pts = [xz(nodes[n]) for n in nds[:-1]]
            pois.append({'n': t.get('name:en') or t['name'], 'x': round(sum(p[0] for p in pts) / len(pts), 1),
                         'z': round(sum(p[1] for p in pts) / len(pts), 1), 'a': t.get('amenity') or t.get('shop') or t.get('leisure')})
    for n in nodes.values():
        t = n.get('tags', {})
        if t.get('name') and (t.get('amenity') or t.get('shop')) and inside(n):
            x, z = xz(n)
            pois.append({'n': t.get('name:en') or t['name'], 'x': x, 'z': z, 'a': t.get('amenity') or t.get('shop')})
    data = {'origin': [LAT0, LON0], 'half': [round((E - W) / 2 * KX), round((N - S) / 2 * KZ)],
            'nodes': out_nodes, 'roads': roads, 'rails': rails, 'buildings': buildings, 'areas': areas, 'pois': pois,
            'attribution': '© OpenStreetMap contributors (ODbL)'}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(data, open(OUT, 'w'), separators=(',', ':'))
    print(f'roads {len(roads)} rails {len(rails)} buildings {len(buildings)} areas {len(areas)} pois {len(pois)} -> {OUT} ({os.path.getsize(OUT)//1024} KB)')


if __name__ == '__main__':
    fetch()
    convert()
