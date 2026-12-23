import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateActivePlaces } from "../src/ui/place-clusters.js";

const sage = (placeId, groupId, start, nameHe = "x") => ({
  placeId, groupId, nameHe,
  coordinates: [35, 32],
  placementStartYear: start, placementEndYear: start + 20,
});

test("many sages at one place become one marker with a count", () => {
  const clusters = aggregateActivePlaces([
    sage("place_galilee", "amoraim", 250),
    sage("place_galilee", "amoraim", 230),
    sage("place_galilee", "tannaim", 210),
    sage("place_lod", "amoraim", 240),
  ]);
  assert.equal(clusters.length, 2);
  assert.equal(clusters[0].placeId, "place_galilee");
  assert.equal(clusters[0].count, 3);
  assert.equal(clusters[0].groupId, "amoraim");
  // Picker order is chronological.
  assert.deepEqual(clusters[0].sages.map((s) => s.placementStartYear),
    [210, 230, 250]);
  assert.equal(clusters[1].count, 1);
});

test("marker color tie goes to the latest sage group", () => {
  const clusters = aggregateActivePlaces([
    sage("place_lod", "tannaim", 180),
    sage("place_lod", "amoraim", 240),
  ]);
  assert.equal(clusters[0].groupId, "amoraim");
});

test("no active sages means no markers", () => {
  assert.deepEqual(aggregateActivePlaces([]), []);
});
