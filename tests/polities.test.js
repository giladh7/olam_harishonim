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

const ringOf = (polity) => polity.polygon.slice(0, -1);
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
      const blocked = ring.some((point) => point !== prev && point !== curr
        && point !== next && pointInRing(point, ear));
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
      const ring = ringOf(polity);
      assert.ok(!selfIntersects(ring),
        `${era.start_year} ${polity.id}: ring must not self-intersect`);
      assert.ok(pointInRing(polity.marker, ring),
        `${era.start_year} ${polity.id}: marker must sit inside its territory`);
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
        const area = overlapArea(ringOf(polities[i]), ringOf(polities[j]));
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
        .filter((polity) => pointInRing(points[city], ringOf(polity)))
        .map((polity) => polity.id);
      assert.deepEqual(owners, [polityId], `${city} in ${year}`);
    }
  }
});
