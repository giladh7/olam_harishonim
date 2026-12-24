// Geometry tests for the schematic polity layer.
//
// The territories are drawn as one partition: neighbouring polities
// share a single border line, so their fills must never overlap.
// These tests enforce that with real polygon geometry (ear-clipping
// triangulation plus convex clipping), not with bounding boxes.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const data = JSON.parse(readFileSync(join(root, "data/polities.json"), "utf8"));

// Each polity is one or more closed rings (mainland plus islands).
const ringsOf = (polity) => polity.polygon.map((ring) => ring.slice(0, -1));
const cross = (a, b, c) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function signedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

function pointInRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y)
      && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentsCross(a, b, c, d) {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0))
    && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function selfIntersects(ring) {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) {
        return true;
      }
    }
  }
  return false;
}

// Ear-clipping triangulation of a simple polygon.
function triangulate(ringInput) {
  const ring = signedArea(ringInput) < 0 ? [...ringInput].reverse() : [...ringInput];
  const triangles = [];
  let guard = ring.length * ring.length * 4;
  while (ring.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < ring.length; i++) {
      const prev = ring[(i + ring.length - 1) % ring.length];
      const curr = ring[i];
      const next = ring[(i + 1) % ring.length];
      if (cross(prev, curr, next) <= 0) continue;
      const ear = [prev, curr, next];
      // A vertex inside the ear or on its boundary blocks the clip;
      // ray casting alone is ambiguous on the boundary and let
      // concave notches triangulate across the outside.
      const inEar = (point) => cross(prev, curr, point) >= -1e-12
        && cross(curr, next, point) >= -1e-12
        && cross(next, prev, point) >= -1e-12;
      const blocked = ring.some((point) => point !== prev && point !== curr
        && point !== next && inEar(point));
      if (blocked) continue;
      triangles.push(ear);
      ring.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (ring.length === 3) triangles.push(ring);
  return triangles;
}

// Sutherland-Hodgman clip of a polygon by one convex triangle.
function clipByTriangle(subject, triangle) {
  let output = subject;
  for (let i = 0; i < 3; i++) {
    const a = triangle[i];
    const b = triangle[(i + 1) % 3];
    const input = output;
    output = [];
    for (let j = 0; j < input.length; j++) {
      const curr = input[j];
      const prev = input[(j + input.length - 1) % input.length];
      const currIn = cross(a, b, curr) >= -1e-12;
      const prevIn = cross(a, b, prev) >= -1e-12;
      if (currIn !== prevIn) {
        const t = cross(a, b, prev) / (cross(a, b, prev) - cross(a, b, curr));
        output.push([prev[0] + t * (curr[0] - prev[0]),
          prev[1] + t * (curr[1] - prev[1])]);
      }
      if (currIn) output.push(curr);
    }
    if (output.length === 0) break;
  }
  return output;
}

function overlapArea(ringA, ringB) {
  let area = 0;
  for (const triangle of triangulate(ringB)) {
    const clipped = clipByTriangle(ringA, triangle);
    if (clipped.length >= 3) area += Math.abs(signedArea(clipped));
  }
  return area;
}

test("polity eras cover the timeline with no gaps", () => {
  assert.equal(data.eras[0].start_year, -60);
  assert.equal(data.eras.at(-1).end_year, 1038);
  for (let i = 1; i < data.eras.length; i++) {
    assert.equal(data.eras[i].start_year, data.eras[i - 1].end_year + 1,
      `era starting ${data.eras[i].start_year} must follow the previous era`);
  }
});

test("polity polygons are simple rings with the marker inside", () => {
  for (const era of data.eras) {
    for (const polity of era.polities) {
      const rings = ringsOf(polity);
      for (const ring of rings) {
        assert.ok(!selfIntersects(ring),
          `${era.start_year} ${polity.id}: ring must not self-intersect`);
      }
      assert.ok(rings.some((ring) => pointInRing(polity.marker, ring)),
        `${era.start_year} ${polity.id}: marker must sit inside its territory`);
    }
  }
});

test("no polity fill covers the sea", () => {
  // Known open-water points around the region. The territories are
  // clipped to the coastline, so none of them may be coloured in
  // any era; islands are separate rings, never a bridge of fill.
  const seaPoints = {
    mediterraneanSouthOfCyprus: [33.0, 34.0],
    mediterraneanOffBeirut: [35.0, 33.9],
    mediterraneanOffAntalya: [31.0, 35.9],
    mediterraneanOffEgypt: [29.0, 32.3],
    aegean: [25.3, 38.6],
    redSea: [38.5, 20.5],
    persianGulf: [51.5, 26.8],
    blackSea: [35.0, 43.0],
    caspianSea: [51.0, 40.0],
    // Straits and gulfs named in the geography pass: borders are
    // clipped to the Natural Earth coastline by coordinates, so
    // these waters must stay uncolored in every era.
    bosphorus: [29.05, 41.15],
    dardanelles: [26.4, 40.15],
    seaOfMarmara: [28.2, 40.75],
    northAegean: [24.5, 40.2],
    ionianSea: [20.0, 38.0],
    adriaticSea: [18.0, 42.0],
    westBlackSea: [28.5, 43.5],
    southCaspian: [50.8, 37.2],
    gulfOfSuez: [32.9, 28.9],
    gulfOfAqaba: [34.95, 28.9],
    headOfPersianGulf: [48.9, 29.9],
    gulfOfOman: [57.0, 25.5],
  };
  for (const era of data.eras) {
    for (const polity of era.polities) {
      for (const [name, point] of Object.entries(seaPoints)) {
        assert.ok(!ringsOf(polity).some((ring) => pointInRing(point, ring)),
          `${era.start_year} ${polity.id} must not cover ${name}`);
      }
    }
  }
});

test("no long straight border runs", () => {
  // A single straight segment longer than 1.6 degrees (roughly
  // 160 km) reads as a rectangular frame edge on screen, not as a
  // historical border. Coast, river, and desert borders are drawn
  // as chains of shorter segments; outer extents undulate.
  for (const era of data.eras) {
    for (const polity of era.polities) {
      for (const ring of ringsOf(polity)) {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i];
          const b = ring[(i + 1) % ring.length];
          const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          assert.ok(length <= 1.6,
            `${era.start_year} ${polity.id}: segment ${a} -> ${b} `
            + `is ${length.toFixed(2)} degrees`);
        }
      }
    }
  }
});

test("no two polity fills overlap in any era", () => {
  // Tolerance: 1e-4 square degrees is about 1 km2, far below anything
  // visible; it only absorbs coordinate rounding on shared borders.
  for (const era of data.eras) {
    const polities = era.polities;
    for (let i = 0; i < polities.length; i++) {
      for (let j = i + 1; j < polities.length; j++) {
        let area = 0;
        for (const ringA of ringsOf(polities[i])) {
          for (const ringB of ringsOf(polities[j])) {
            area += overlapArea(ringA, ringB);
          }
        }
        assert.ok(area < 1e-4,
          `${era.start_year}: ${polities[i].id} overlaps ${polities[j].id} `
          + `by ${area.toFixed(6)} square degrees`);
      }
    }
  }
});

test("anchor cities fall in the right polity", () => {
  const anchors = {
    0: { jerusalem: "rome", petra: "nabataea", pumbedita: "parthia" },
    250: { jerusalem: "rome", nisibis: "rome", pumbedita: "sasanian" },
    600: { jerusalem: "byzantine", nisibis: "sasanian", pumbedita: "sasanian" },
    620: { jerusalem: "sasanian", antioch: "sasanian" },
    700: { jerusalem: "umayyad", baghdad: "umayyad", antioch: "umayyad" },
    900: { jerusalem: "tulunid", aleppo: "tulunid", baghdad: "abbasid" },
    1000: { jerusalem: "fatimid", aleppo: "hamdanid", antioch: "byzantine", baghdad: "buyid" },
    1038: { aleppo: "mirdasid", damascus: "fatimid", antioch: "byzantine" },
  };
  const points = {
    jerusalem: [35.2137, 31.7683], petra: [35.44, 30.33],
    pumbedita: [43.784, 33.359], nisibis: [41.215, 37.075],
    antioch: [36.16, 36.20], baghdad: [44.366, 33.315],
    aleppo: [37.15, 36.2], damascus: [36.29, 33.51],
  };
  for (const [year, expected] of Object.entries(anchors)) {
    const era = data.eras.find(
      (candidate) => candidate.start_year <= year && year <= candidate.end_year);
    assert.ok(era, `era for ${year}`);
    for (const [city, polityId] of Object.entries(expected)) {
      const owners = era.polities
        .filter((polity) => ringsOf(polity)
          .some((ring) => pointInRing(points[city], ring)))
        .map((polity) => polity.id);
      assert.deepEqual(owners, [polityId], `${city} in ${year}`);
    }
  }
});
