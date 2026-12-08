"""Convert an Overpass JSON dump into game/data/asakusa-map.js (areas + lines; labels kept from the old file)."""
import json, sys, re

src, out = sys.argv[1:3]
d = json.load(open(src))
TOL = 2.2e-5  # ~2 m
import math
S, Wb, N, E = 35.7062, 139.7848, 35.7212, 139.8058  # AREA.bounds
MS, ML = (N - S) * 0.35, (E - Wb) * 0.35
BOX = (S - MS, Wb - ML, N + MS, E + ML)
KX = math.cos(math.radians((S + N) / 2))


def inbox(p, b=BOX):
    return b[0] <= p[0] <= b[2] and b[1] <= p[1] <= b[3]


def clip(pts, b=BOX):
    """split a polyline into the runs that fall inside the box (keeping one point beyond each edge)"""
    runs, cur = [], []
    for i, q in enumerate(pts):
        if inbox(q, b):
            if not cur and i: cur.append(pts[i - 1])
            cur.append(q)
        elif cur:
            cur.append(q); runs.append(cur); cur = []
    if cur: runs.append(cur)
    return [r for r in runs if len(r) >= 2]


def angle(a, b):
    deg = math.degrees(math.atan2(-(b[0] - a[0]), (b[1] - a[1]) * KX))
    if deg > 90: deg -= 180
    if deg <= -90: deg += 180
    return round(deg)


def length(pts):
    return sum(math.hypot(p[0] - q[0], (p[1] - q[1]) * KX) for p, q in zip(pts, pts[1:]))


def dp(pts, tol=TOL):
    if len(pts) < 3:
        return pts
    (y1, x1), (y2, x2) = pts[0], pts[-1]
    dx, dy = x2 - x1, y2 - y1
    L = (dx * dx + dy * dy) ** 0.5 or 1e-12
    best, bi = 0, 0
    for i in range(1, len(pts) - 1):
        y, x = pts[i]
        dist = abs(dy * (x - x1) - dx * (y - y1)) / L if L > 1e-12 else ((x - x1) ** 2 + (y - y1) ** 2) ** .5
        if dist > best:
            best, bi = dist, i
    if best <= tol:
        return [pts[0], pts[-1]]
    return dp(pts[:bi + 1], tol)[:-1] + dp(pts[bi:], tol)


def geo(g):
    return [(round(p['lat'], 5), round(p['lon'], 5)) for p in g]


def rings(members):
    """join member way geometries into closed rings"""
    segs = [geo(m['geometry']) for m in members if m.get('geometry')]
    out = []
    while segs:
        r = segs.pop(0)
        changed = True
        while r[0] != r[-1] and changed:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == r[-1]: r += s[1:]
                elif s[-1] == r[-1]: r += s[::-1][1:]
                elif s[-1] == r[0]: r = s[:-1] + r
                elif s[0] == r[0]: r = s[::-1][:-1] + r
                else: continue
                segs.pop(i); changed = True; break
        out.append(r)
    return out


def area(pts):
    a = 0
    for (y1, x1), (y2, x2) in zip(pts, pts[1:] + pts[:1]):
        a += x1 * y2 - x2 * y1
    return abs(a) / 2


areas, holes, lines, river, named = [], [], [], [], {}
sensoji = None
ROAD = {'motorway': 'major', 'trunk': 'major', 'primary': 'major', 'secondary': 'major', 'motorway_link': 'road', 'trunk_link': 'road', 'primary_link': 'road',
        'tertiary': 'road', 'tertiary_link': 'road', 'residential': 'street', 'unclassified': 'street', 'living_street': 'street', 'pedestrian': 'walk'}
for e in d['elements']:
    t = e.get('tags', {})
    if e['type'] == 'relation':
        if t.get('natural') == 'water' or t.get('leisure') == 'park':
            k = 'water' if t.get('natural') == 'water' else 'park'
            for r in rings([m for m in e['members'] if m.get('role') != 'inner']):
                if len(r) > 3 and r[0] == r[-1] and any(inbox(q) for q in r): areas.append((k, r))
            for r in rings([m for m in e['members'] if m.get('role') == 'inner']):
                if len(r) > 3 and r[0] == r[-1] and any(inbox(q) for q in r): holes.append(r)
        continue
    g = geo(e.get('geometry', []))
    if len(g) < 2:
        continue
    closed = g[0] == g[-1]
    if not any(inbox(q) for q in g):
        continue
    if t.get('waterway') == 'river' and t.get('name') == '隅田川':
        for r in clip(g): lines.append(('river', r))
        river.append(g)
        continue
    if t.get('natural') == 'water' and closed: areas.append(('water', g)); continue
    if t.get('leisure') == 'park' and closed: areas.append(('park', g)); continue
    if t.get('amenity') == 'place_of_worship' and closed:
        if area(g) > 2.0e-8 or t.get('name') in ('浅草神社',): areas.append(('temple', g))
        if t.get('name') == '金龍山 浅草寺': sensoji = g
        continue
    if t.get('railway') == 'rail' and t.get('tunnel') != 'yes' and t.get('layer', '0')[:1] != '-' and not t.get('service'):
        for r in clip(g): lines.append(('rail', r))
        continue
    hw = t.get('highway')
    k = ROAD.get(hw)
    if hw == 'footway' and t.get('name') == '仲見世通り': k = 'walk'
    if hw == 'service' and t.get('name'): k = 'street'
    if not k or t.get('tunnel') == 'yes' or t.get('area') == 'yes':
        continue
    if t.get('bridge') in ('yes', 'viaduct') and k in ('major', 'road') and t.get('layer', '1') != '0':
        k = 'bridge'
    for r in clip(g): lines.append((k, r))
    if k in ('major', 'road') and t.get('name'):
        for r in clip(g, (S, Wb, N, E)): named.setdefault(t['name'], []).append(r)

labs = []
# roads: the 7 longest named roads inside the bounds, label at the middle of their longest piece
MUST = ('雷門通り', 'かっぱ橋道具街通り', '国際通り', '言問通り', '江戸通り')
for name, runs in sorted(named.items(), key=lambda kv: (kv[0] not in MUST, -sum(map(length, kv[1]))))[:8]:
    r = max(runs, key=length)
    if length(r) < 0.0025: continue
    half, acc = length(r) / 2, 0
    for a, b in zip(r, r[1:]):
        seg = length([a, b])
        if acc + seg >= half:
            f = (half - acc) / seg if seg else 0
            labs.append((name, (round(a[0] + (b[0] - a[0]) * f, 5), round(a[1] + (b[1] - a[1]) * f, 5)), angle(a, b), 'road')); break
        acc += seg
# river label: on the centreline, inside the bounds, toward the north
for g in river:
    i = min(range(len(g)), key=lambda j: abs(g[j][0] - (S + (N - S) * 0.62)))
    labs.append(('隅田川', g[i], angle(g[max(0, i - 1)], g[min(len(g) - 1, i + 1)]), 'water'))
if sensoji:
    labs.append(('浅草寺', (round(sum(q[0] for q in sensoji) / len(sensoji), 5), round(sum(q[1] for q in sensoji) / len(sensoji) - 0.0006, 5)), 0, 'area'))
labels = '  labels: [\n' + '\n'.join(f"    {{ t: '{t}', at: [{a[0]}, {a[1]}], r: {r}, k: '{k}' }}," for t, a, r, k in labs) + '\n  ],\n'


def fmt(pts):
    return '[' + ','.join(f'[{a},{b}]' for a, b in pts) + ']'


o = ['// 浅草 base map, generated by tools/osm2map.py from OpenStreetMap data (© OpenStreetMap contributors, ODbL).',
     'export const MAP = {', '  areas: [']
order = {'water': 0, 'park': 1, 'temple': 2}
for k, g in sorted(areas, key=lambda a: order[a[0]]):
    o.append(f"    {{ k: '{k}', pts: {fmt(dp(g))} }},")
for g in holes:
    o.append(f"    {{ k: 'land', pts: {fmt(dp(g))} }},")
o.append('  ],')
o.append('  lines: [')
for k, g in lines:
    o.append(f"    {{ k: '{k}', pts: {fmt(dp(g))} }},")
o.append('  ],')
o.append(labels + '};\n')
open(out, 'w').write('\n'.join(o))
from collections import Counter
print('areas', Counter(a[0] for a in areas), 'holes', len(holes), 'lines', Counter(l[0] for l in lines))
