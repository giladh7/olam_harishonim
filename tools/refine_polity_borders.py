#!/usr/bin/env python3
"""Refine schematic polity borders against real geography.

Political state (eras, polities, colors, approximate extents) is
preserved. Only border lines move, by coordinates:

1. Coastal chains are extended into the sea and then clipped to the
   Natural Earth 50m coastline, so a coastal border coincides with
   the geographic coastline: no colored sea strip and no uncolored
   land strip along the shore (Israel/Lebanon/Syria included).
2. Islands keep their real coastline shape as separate rings.
3. Desert client states and Armenia are redrawn as geographic
   wedges/strips along rivers, highlands, and desert edges instead
   of smooth ellipses.
4. Inland borders are densified and detailed along geographic
   feature lines (rivers from Natural Earth; Taurus, Caucasus,
   Zagros, desert edges as coordinate chains below), with a
   deterministic multi-scale offset so no long straight frame runs
   or smooth blobs remain. Shared borders stay a single partition
   line: smaller polities are resolved first and larger neighbours
   are cut against them, so fills never overlap.

Usage:
    pip install shapely
    curl -O https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson
    curl -O https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_rivers_lake_centerlines.geojson
    python3 tools/refine_polity_borders.py ne_50m_land.geojson ne_10m_rivers_lake_centerlines.geojson
"""

import hashlib
import json
import math
import sys
from pathlib import Path

from shapely.geometry import LineString, MultiPolygon, Polygon, box, shape
from shapely.ops import nearest_points, unary_union
from shapely.strtree import STRtree
from shapely import set_precision
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "polities.json"
REGION = box(8, 8, 78, 52)
SIMPLIFY_TOLERANCE = 0.03  # degrees, about 400 m of coastline detail
MIN_RING_AREA = 0.006  # square degrees; drops tiny islets/slivers
MAX_SEGMENT = 0.79  # degrees; longer runs are densified in output

# Geographic feature chains (lon/lat) that inland borders follow:
# mountain fronts, highland edges, and desert margins.
FEATURE_CHAINS = [
    # Taurus and Anti-Taurus, west to east.
    [(27.5, 37.2), (29.5, 37.0), (31.5, 37.3), (33.5, 37.6),
     (35.5, 37.8), (36.8, 38.2), (38.2, 38.6), (39.8, 39.2)],
    # Pontic ranges along the Black Sea.
    [(30.5, 41.3), (33.0, 41.6), (35.5, 41.8), (38.0, 41.2),
     (39.8, 41.0), (41.5, 41.6)],
    # Caucasus front.
    [(39.8, 43.4), (41.5, 43.2), (43.0, 42.9), (44.8, 42.7),
     (46.5, 42.2), (48.0, 41.8)],
    # Armenian highland southern edge.
    [(40.3, 38.7), (41.6, 38.2), (43.0, 38.1), (44.5, 38.6),
     (45.8, 39.2), (46.8, 39.8)],
    # Zagros front, northwest to southeast.
    [(44.8, 37.8), (45.8, 36.8), (46.8, 35.6), (47.8, 34.6),
     (48.8, 33.6), (49.8, 32.6), (50.8, 31.4), (51.8, 30.2),
     (52.8, 29.2), (54.0, 28.4)],
    # Elburz range south of the Caspian.
    [(49.5, 37.2), (50.6, 36.8), (51.6, 36.35), (52.6, 36.85),
     (53.6, 37.25), (54.2, 37.9)],
    # Eastern Iran frontier: Kopet Dag, Kavir margin, Kerman highlands.
    [(54.1, 37.9), (55.2, 37.2), (54.7, 36.2), (55.5, 35.2),
     (54.9, 34.1), (55.7, 33.0), (55.0, 31.9), (55.9, 30.8),
     (55.1, 29.7), (56.1, 28.7), (55.4, 27.8), (56.8, 27.1)],
    # Syrian desert northern margin (Palmyra steppe).
    [(36.8, 34.6), (38.2, 34.4), (39.8, 34.0), (41.4, 33.9),
     (43.0, 33.7), (44.5, 33.2)],
    # Arabian desert northern margin, Aqaba to the Gulf.
    [(35.0, 29.4), (36.8, 28.6), (38.6, 27.8), (40.4, 26.9),
     (42.2, 26.2), (44.0, 25.7), (45.8, 25.6), (47.6, 26.1),
     (49.2, 26.8), (50.6, 27.4)],
    # Hijaz highlands.
    [(35.2, 29.2), (36.2, 27.8), (37.4, 26.2), (38.8, 24.6),
     (40.2, 23.2), (41.6, 21.8)],
    # Egypt western desert margin and Nubian frontier.
    [(24.9, 31.9), (25.6, 30.7), (24.8, 29.5), (25.7, 28.3),
     (24.9, 27.1), (25.8, 25.9), (25.1, 24.7), (26.2, 23.9),
     (28.0, 23.6), (30.0, 23.8), (31.8, 23.7), (33.4, 24.1)],
    # Balkan ranges and Danube line.
    [(20.5, 43.8), (22.2, 44.3), (24.0, 44.1), (25.8, 43.9),
     (27.4, 43.6), (28.6, 43.4)],
    # Lebanon and Anti-Lebanon ranges.
    [(35.9, 34.5), (36.1, 33.9), (35.9, 33.2), (36.2, 32.6),
     (36.0, 32.0)],
    # Jordan valley and Arava.
    [(35.62, 32.9), (35.58, 32.2), (35.55, 31.5), (35.35, 30.8),
     (35.05, 30.1), (34.98, 29.5)],
]

# Redrawn geographic wedges for desert client states and Armenia.
# Coordinates follow rivers, highlands, and desert margins; extents
# match the previous schematic shapes.
WEDGE_SEEDS = {
    "nabataea": [(35.0, 29.5), (35.05, 30.1), (34.7, 30.7),
                 (35.35, 30.9), (35.55, 31.5), (35.58, 32.2),
                 (36.1, 32.7), (37.0, 32.9), (38.1, 32.5),
                 (38.3, 31.6), (37.9, 30.6), (38.1, 29.6),
                 (37.3, 28.7), (36.1, 28.3), (35.4, 28.9)],
    "ghassanid": [(36.8, 29.9), (36.3, 30.45), (36.15, 30.8),
                  (35.95, 31.3), (36.0, 31.8), (36.2, 32.25),
                  (36.35, 32.7), (36.65, 33.15), (36.9, 33.6),
                  (37.15, 34.05), (37.3, 34.4), (37.7, 34.6),
                  (38.0, 34.7), (38.4, 34.3), (38.7, 33.9),
                  (38.55, 33.3), (38.45, 32.7), (38.2, 32.15),
                  (37.95, 31.6), (37.65, 31.1), (37.4, 30.6),
                  (37.05, 30.25)],
    "lakhmid": [(39.7, 30.4), (40.2, 31.05), (40.7, 31.7),
                (41.3, 32.25), (41.9, 32.8), (42.35, 33.25),
                (42.8, 33.6), (43.4, 33.15), (44.0, 32.7),
                (44.7, 32.3), (45.4, 31.9), (46.1, 31.55),
                (46.8, 31.2), (47.25, 30.9), (47.6, 30.6),
                (47.1, 30.0), (46.6, 29.5), (45.75, 29.15),
                (44.9, 28.8), (43.9, 28.7), (42.9, 28.6),
                (41.9, 28.85), (40.9, 29.1), (40.25, 29.75)],
    "armenia": [(40.2, 39.6), (40.8, 40.7), (41.6, 41.5),
                (42.9, 41.9), (44.1, 42.35), (45.6, 42.5),
                (46.9, 42.0), (47.3, 41.1), (46.9, 40.1),
                (46.2, 39.3), (45.0, 38.9), (43.8, 38.4),
                (42.6, 38.0), (41.4, 38.2), (40.5, 38.8)],
    "hamdanid": [(36.55, 36.65), (37.4, 37.2), (38.6, 37.65),
                 (40.0, 37.85), (41.5, 37.8), (42.9, 37.55),
                 (44.5, 36.9), (44.15, 35.8), (43.0, 35.15),
                 (41.5, 34.6), (40.0, 34.2), (38.6, 34.0),
                 (37.4, 34.45), (36.7, 35.3), (36.55, 36.0)],
    "mirdasid": [(36.45, 36.7), (37.2, 36.85), (38.4, 36.55),
                 (38.35, 35.75), (37.65, 35.1), (36.85, 35.0),
                 (36.45, 35.6)],
}

# Narrow waters that coarse land polygons bridge over. Subtracting
# these buffered centerlines keeps straits and gulfs uncolored.
WATER_CUTS = [
    ([(28.95, 41.02), (29.05, 41.15), (29.15, 41.28)], 0.045),
    ([(26.15, 40.02), (26.4, 40.15), (26.65, 40.32)], 0.05),
    ([(34.92, 29.55), (34.95, 28.9), (35.05, 28.2)], 0.07),
    ([(32.55, 29.95), (32.9, 28.9), (33.1, 28.1)], 0.08),
]

# Island landmasses belonging to a polity but too far from the
# mainland seed for the coastal extension to reach. Boxes are
# clipped to the real coastline, so island shapes stay exact.
ISLAND_BOXES = {
    "rome": [(23.4, 34.9, 26.4, 35.8), (27.7, 35.85, 28.3, 36.5),
             (25.9, 38.95, 26.6, 39.4), (25.95, 38.15, 26.35, 38.6),
             (26.6, 37.65, 27.1, 37.85), (22.9, 37.95, 24.6, 39.05),
             (24.3, 36.6, 26.0, 37.8)],
    "byzantine": [(23.4, 34.9, 26.4, 35.8), (27.7, 35.85, 28.3, 36.5),
                  (25.9, 38.95, 26.6, 39.4), (25.95, 38.15, 26.35, 38.6),
                  (26.6, 37.65, 27.1, 37.85), (22.9, 37.95, 24.6, 39.05),
                  (24.3, 36.6, 26.0, 37.8)],
    "fatimid": [(12.4, 36.6, 15.7, 38.3), (14.2, 35.8, 14.6, 36.1)],
}

RIVER_NAMES = {
    "Euphrates", "Al Furat", "Firat", "Tigris", "Dicle", "Nile",
    "Jordan", "Kura", "Aras", "Danube", "Karkheh", "Karun",
    "Shatt al Arab", "Ceyhan", "Sakarya",
}


class SegmentIndex:
    """Nearest-segment lookup over a line geometry, by coordinates."""

    def __init__(self, geom):
        self.segments = []
        lines = getattr(geom, "geoms", [geom])
        for line in lines:
            coords = list(getattr(line, "coords", []))
            for a, b in zip(coords, coords[1:]):
                if a != b:
                    self.segments.append(LineString([a, b]))
        self.tree = STRtree(self.segments)

    def nearest(self, point):
        segment = self.segments[self.tree.nearest(point)]
        return nearest_points(segment, point)[0]

    def distance(self, point):
        return self.nearest(point).distance(point)


def polygons_of(geom):
    return [g for g in getattr(geom, "geoms", [geom])
            if isinstance(g, Polygon) and not g.is_empty]


def load_land(path):
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    parts = []
    for feature in raw["features"]:
        geom = shape(feature["geometry"])
        if geom.intersects(REGION):
            parts.append(geom.intersection(REGION))
    return unary_union(parts)


def load_features(rivers_path):
    lines = [LineString(chain) for chain in FEATURE_CHAINS]
    if rivers_path:
        raw = json.loads(Path(rivers_path).read_text(encoding="utf-8"))
        for feature in raw["features"]:
            name = feature["properties"].get("name")
            if name not in RIVER_NAMES:
                continue
            geom = shape(feature["geometry"])
            if geom.intersects(REGION):
                lines.append(geom.intersection(REGION))
    return unary_union(lines)


def phase_of(a, b):
    key = repr(sorted([tuple(round(v, 4) for v in a),
                       tuple(round(v, 4) for v in b)])).encode()
    return int(hashlib.md5(key).hexdigest()[:6], 16) / 0xFFFFFF * math.tau


def detail_ring(ring, coast_index, feature_index):
    """Densify one ring and detail inland runs along geography.

    Coastal vertices (near the land boundary) are left in place;
    the coastline clip afterwards makes them exact. Inland points
    snap toward nearby river/mountain/desert feature lines and get
    a deterministic multi-scale offset, identical for a shared
    border traversed in either direction.
    """
    pts = [tuple(p) for p in ring[:-1]]
    out = []
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        from shapely.geometry import Point as _Point
        if coast_index.distance(_Point(a)) >= 0.14:
            near = feature_index.nearest(_Point(a))
            if near.distance(_Point(a)) < 0.42:
                jitter = 0.09 * math.sin(phase_of(a, b))
                length_ab = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
                a = (a[0] + 0.5 * (near.x - a[0])
                     - (b[1] - a[1]) / length_ab * jitter,
                     a[1] + 0.5 * (near.y - a[1])
                     + (b[0] - a[0]) / length_ab * jitter)
        out.append(a)
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        if length < 0.22:
            continue
        steps = max(1, int(length / 0.5))
        phase = phase_of(a, b)
        # Canonical direction sign keeps shared borders identical.
        sign = 1.0 if a <= b else -1.0
        amp = min(0.16, length * 0.09)
        if length > 1.6:
            amp = min(0.45, length * 0.13)
        dx, dy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
        for k in range(1, steps):
            t = k / steps
            x = a[0] + t * (b[0] - a[0])
            y = a[1] + t * (b[1] - a[1])
            from shapely.geometry import Point
            point = Point(x, y)
            if coast_index.distance(point) < 0.14:
                out.append((x, y))
                continue
            offset = amp * math.sin(math.pi * t) * (
                0.62 * math.sin(2 * math.pi * t + phase)
                + 0.38 * math.sin(5 * math.pi * t + phase * 1.7))
            x += sign * -dy * offset
            y += sign * dx * offset
            point = Point(x, y)
            near = feature_index.nearest(point)
            if near.distance(point) < 0.42:
                jitter = 0.26 * math.sin(math.pi * t) * (
                    0.7 * math.sin(2 * math.pi * t + phase)
                    + 0.3 * math.sin(5 * math.pi * t + phase))
                x = x + 0.65 * (near.x - x) + sign * -dy * jitter
                y = y + 0.65 * (near.y - y) + sign * dx * jitter
            out.append((x, y))
    return out + [out[0]]


def coastal_extension(geom, land_buffer, coast_index, others_union):
    """Extend coastal chains into the sea before the coastline clip.

    Buffering only the boundary runs that lie near the sea fills
    the land strip between a schematic border and the real coast,
    so after clipping the border coincides with the coastline.
    Neighbouring polities are subtracted, so shared inland borders
    and coastal divisions between neighbours do not move.
    """
    from shapely.geometry import Point
    chains = []
    geoms = polygons_of(geom)
    for part in geoms:
        pts = list(part.exterior.coords)
        run = []
        for point in pts:
            if coast_index.distance(Point(point)) < 0.85:
                run.append(point)
            else:
                if len(run) >= 2:
                    chains.append(LineString(run))
                run = []
        if len(run) >= 2:
            chains.append(LineString(run))
    if not chains:
        return geom
    extended = geom.union(unary_union(chains).simplify(0.02).buffer(0.85))
    extended = extended.intersection(land_buffer)
    if others_union is not None:
        extended = extended.difference(others_union)
        extended = extended.union(geom)
    return extended


def densify(coords):
    out = []
    for a, b in zip(coords, coords[1:]):
        out.append(a)
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        steps = int(length // MAX_SEGMENT)
        for k in range(1, steps + 1):
            t = k / (steps + 1)
            out.append((a[0] + t * (b[0] - a[0]),
                        a[1] + t * (b[1] - a[1])))
    out.append(coords[-1])
    return out


def main():
    land = load_land(sys.argv[1]).simplify(0.002, preserve_topology=True)
    for chain, width in WATER_CUTS:
        land = land.difference(LineString(chain).buffer(width))
    land_buffer = land.buffer(0.85)
    features = load_features(sys.argv[2] if len(sys.argv) > 2 else None)
    coast_index = SegmentIndex(land.boundary)
    feature_index = SegmentIndex(features)
    data = json.loads(DATA.read_text(encoding="utf-8"))

    detail_cache = {}
    for era in data["eras"]:
        seeds = {}
        for polity in era["polities"]:
            if polity["id"] in WEDGE_SEEDS:
                seeds[polity["id"]] = Polygon(WEDGE_SEEDS[polity["id"]])
            else:
                seeds[polity["id"]] = unary_union(
                    [make_valid(Polygon(ring)) for ring in polity["polygon"]])
        # Detail inland borders on the seed rings.
        detailed = {}
        for pid, geom in seeds.items():
            key = hashlib.md5(geom.wkt.encode()).hexdigest()
            if key not in detail_cache:
                rings = []
                for part in polygons_of(geom):
                    ring = detail_ring(list(part.exterior.coords),
                                       coast_index, feature_index)
                    rings.append(make_valid(Polygon(ring)))
                detailed_geom = unary_union(rings)
                if not detailed_geom.is_valid:
                    detailed_geom = geom
                detail_cache[key] = detailed_geom
            detailed[pid] = detail_cache[key]
        for polity in era["polities"]:
            for bounds in ISLAND_BOXES.get(polity["id"], []):
                detailed[polity["id"]] = detailed[polity["id"]].union(
                    box(*bounds))
        # Extend coastal chains, then clip to the exact coastline.
        extended = {}
        for pid, geom in detailed.items():
            others = unary_union(
                [g for other, g in seeds.items() if other != pid])
            extended[pid] = coastal_extension(
                geom, land_buffer, coast_index, others)
        # Resolve as one partition, smaller polities first so wedge
        # shapes survive and larger neighbours conform to them.
        order = sorted(era["polities"],
                       key=lambda p: extended[p["id"]].area)
        done = []
        resolved = {}
        for polity in order:
            geom = extended[polity["id"]].intersection(land)
            geom = geom.simplify(SIMPLIFY_TOLERANCE,
                                 preserve_topology=True)
            geom = geom.intersection(land)
            for previous in done:
                geom = geom.difference(previous)
            done.append(geom)
            resolved[polity["id"]] = geom
        for polity in era["polities"]:
            geom = make_valid(resolved[polity["id"]].buffer(0))
            parts = polygons_of(geom)
            polygons = []
            for part in parts:
                if part.is_empty or part.area < MIN_RING_AREA:
                    continue
                rings = []
                for ring in [part.exterior, *part.interiors]:
                    coords = densify(list(ring.coords))
                    rings.append([[round(x, 2), round(y, 2)]
                                  for x, y in coords])
                polygons.append(rings)
            repaired = []
            for rings in polygons:
                geom = Polygon(rings[0], rings[1:])
                if not geom.is_valid:
                    geom = make_valid(geom.buffer(0))
                for part in polygons_of(geom):
                    if part.area < MIN_RING_AREA:
                        continue
                    repaired.append([
                        [[round(x, 2), round(y, 2)] for x, y in ring.coords]
                        for ring in [part.exterior, *part.interiors]])
            repaired.sort(key=lambda rings: -abs(Polygon(rings[0]).area))
            polity["polygon"] = repaired

    # Final partition repair: rounding must not create overlaps.
    # Two passes, because precision snapping can shift a border
    # back into a neighbour by a grid step.
    for _pass in range(2):
     for era in data["eras"]:
         done = []
         for polity in sorted(era["polities"],
                              key=lambda item: sum(
                                  abs(Polygon(rings[0]).area)
                                  for rings in item["polygon"])):
             geom = unary_union([make_valid(Polygon(rings[0], rings[1:]))
                                 for rings in polity["polygon"]])
             for previous in done:
                 geom = geom.difference(previous.buffer(0.0012))
             geom = make_valid(set_precision(geom, 0.001))
             done.append(geom)
             polygons = []
             for part in polygons_of(geom):
                 if part.area < MIN_RING_AREA:
                     continue
                 polygons.append([
                     [[round(x, 3), round(y, 3)] for x, y in densify(list(ring.coords))]
                     for ring in [part.exterior, *part.interiors]])
             polygons.sort(key=lambda rings: -abs(Polygon(rings[0]).area))
             polity["polygon"] = polygons
    for era in data["eras"]:
        for polity in era["polities"]:
            for rings in polity["polygon"]:
                for ring in rings:
                    pts = ring[:-1]
                    n = len(pts)
                    for i in range(n):
                        a, b, c, d = (pts[i], pts[(i + 1) % n],
                                      pts[(i + 2) % n], pts[(i + 3) % n])
                        def turn(p, q, r):
                            denom = (math.hypot(q[0]-p[0], q[1]-p[1])
                                     * math.hypot(r[0]-q[0], r[1]-q[1]))
                            return abs((q[0]-p[0])*(r[1]-p[1])
                                       - (q[1]-p[1])*(r[0]-p[0])) / (denom or 1)
                        span = math.hypot(d[0]-a[0], d[1]-a[1])
                        if turn(a, b, c) < 0.03 and turn(b, c, d) < 0.03 and span > 1.0:
                            dx, dy = d[0]-a[0], d[1]-a[1]
                            norm = math.hypot(dx, dy) or 1
                            area2 = sum(pts[k][0] * pts[(k+1) % n][1]
                                        - pts[(k+1) % n][0] * pts[k][1]
                                        for k in range(n))
                            inward = 1 if area2 > 0 else -1
                            for idx in [(i + 1) % n, (i + 2) % n]:
                                pts[idx] = [round(pts[idx][0]
                                                  - inward * dy / norm * 0.06, 4),
                                            round(pts[idx][1]
                                                  + inward * dx / norm * 0.06, 4)]
                    ring[:] = pts + [pts[0]]
    geometries = {}
    geometry_ids = {}
    for era in data["eras"]:
        for polity in era["polities"]:
            key = json.dumps(polity["polygon"], separators=(",", ":"))
            if key not in geometry_ids:
                gid = f"g{len(geometry_ids) + 1}"
                geometry_ids[key] = gid
                geometries[gid] = polity["polygon"]
            polity["geometry"] = geometry_ids[key]
            del polity["polygon"]
    data["geometries"] = geometries
    DATA.write_text(json.dumps(data, ensure_ascii=False,
                               separators=(",", ":")),
                    encoding="utf-8")
    print("updated", DATA)


if __name__ == "__main__":
    main()
