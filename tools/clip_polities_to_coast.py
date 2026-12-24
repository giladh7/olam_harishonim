#!/usr/bin/env python3
"""Adapt schematic polity borders to real geography by coordinates.

The political state in data/polities.json (eras, polities, colors,
approximate extents) is preserved. Only the border lines move:

1. Every polity polygon is intersected with the Natural Earth 50m
   land polygons (public domain), so no fill covers the sea: the
   Mediterranean, Aegean, Black Sea, Caspian, Red Sea, Persian Gulf,
   Bosphorus, Dardanelles, and the gulfs of Suez and Aqaba stay
   uncolored, and coasts follow real coordinates.
2. Rome/Byzantium held both sides of the Bosphorus; a land bridge
   union removes the artificial wedge cut into Thrace/Anatolia while
   the straits themselves stay water after the coastline clip.
3. Long straight inland frame runs (outer schematic extents that are
   neither coast nor a shared border) are undulated smoothly, so
   they read as desert/mountain edges instead of rectangle sides.
4. Shared borders are kept overlap-free by subtracting earlier
   polities of the same era after simplification.

Usage:
    pip install shapely
    curl -O https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson
    python3 tools/clip_polities_to_coast.py ne_50m_land.geojson
"""

import json
import math
import sys
from pathlib import Path

from shapely.geometry import MultiPolygon, Polygon, box, shape
from shapely.ops import unary_union
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "polities.json"
SIMPLIFY_TOLERANCE = 0.015  # degrees, about 1.5 km
MAX_SEGMENT = 0.7  # degrees; longer runs are densified
MIN_RING_AREA = 0.003  # square degrees; drops tiny islets/slivers


def load_land(path):
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    region = box(10, 10, 75, 50)
    parts = []
    for feature in raw["features"]:
        geom = shape(feature["geometry"])
        if geom.intersects(region):
            parts.append(geom.intersection(region))
    return unary_union(parts)


def undulate_frame_runs(ring, others):
    """Smoothly offset long straight inland runs that touch no neighbor."""
    pts = [tuple(p) for p in ring[:-1]]
    n = len(pts)
    if n < 4:
        return ring
    # Direction change at each vertex; near-zero means collinear chain.
    def turn(i):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        v1 = (b[0] - a[0], b[1] - a[1])
        v2 = (c[0] - b[0], c[1] - b[1])
        l1, l2 = math.hypot(*v1), math.hypot(*v2)
        if l1 == 0 or l2 == 0:
            return 1.0
        return abs(v1[0] * v2[1] - v1[1] * v2[0]) / (l1 * l2)

    out = list(pts)
    i = 0
    while i < n:
        if turn(i) > 0.03:
            i += 1
            continue
        j = i
        while j + 1 < n and turn(j + 1) <= 0.03:
            j += 1
        chain = list(range(i, j + 2))  # vertices i..j+1 form the run
        if len(chain) >= 4:
            a, b = pts[chain[0]], pts[chain[-1] % n]
            length = math.hypot(b[0] - a[0], b[1] - a[1])
            mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            from shapely.geometry import Point
            near_neighbor = any(
                other.boundary.distance(Point(mid)) < 0.08 for other in others)
            if length > 1.8 and not near_neighbor:
                # Perpendicular sine undulation, zero at both ends.
                dx, dy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
                for k, idx in enumerate(chain[1:-1], start=1):
                    t = k / (len(chain) - 1)
                    amp = 0.45 * math.sin(math.pi * t) * math.sin(2 * math.pi * t)
                    x, y = pts[idx % n]
                    out[idx % n] = (x - dy * amp, y + dx * amp)
        i = j + 1
    return [list(p) for p in out] + [list(out[0])]


def densify(coords):
    out = []
    for a, b in zip(coords, coords[1:]):
        out.append(a)
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        steps = int(length // MAX_SEGMENT)
        for k in range(1, steps + 1):
            t = k / (steps + 1)
            out.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
    out.append(coords[-1])
    return out


def main():
    land = load_land(sys.argv[1])
    data = json.loads(DATA.read_text(encoding="utf-8"))
    # Land bridge across the Bosphorus/Dardanelles area: unioned into
    # Rome/Byzantium before the coastline clip, so only land is added
    # and the straits stay water.
    bridge = box(25.8, 39.9, 30.6, 41.9).intersection(land)

    for era in data["eras"]:
        originals = {}
        for polity in era["polities"]:
            originals[polity["id"]] = unary_union(
                [make_valid(Polygon(ring)) for ring in polity["polygon"]])
        done = []
        for polity in era["polities"]:
            others = [g for pid, g in originals.items() if pid != polity["id"]]
            rings = [undulate_frame_runs(ring, others)
                     for ring in polity["polygon"]]
            geom = unary_union([make_valid(Polygon(r)) for r in rings])
            if polity["id"] in ("rome", "byzantine"):
                geom = geom.union(bridge)
            clipped = (geom.intersection(land)
                       .simplify(SIMPLIFY_TOLERANCE, preserve_topology=True)
                       .intersection(land))
            for previous in done:
                clipped = clipped.difference(previous)
            done.append(clipped)
            geoms = (clipped.geoms if isinstance(clipped, MultiPolygon)
                     else [clipped])
            new_rings = []
            for part in geoms:
                if part.area < MIN_RING_AREA:
                    continue
                coords = densify(list(part.exterior.coords))
                new_rings.append([[round(x, 6), round(y, 6)] for x, y in coords])
            new_rings.sort(key=lambda r: -abs(Polygon(r).area))
            polity["polygon"] = new_rings

    # The Hebrew source note lives in the data file itself; this
    # script only moves border lines and leaves text untouched.
    DATA.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")),
                    encoding="utf-8")
    print("updated", DATA)


if __name__ == "__main__":
    main()
