// Configuration contract: defaults live in src/config.js and stay valid.

import { test } from "node:test";
import assert from "node:assert/strict";

import { CONFIG } from "../src/config.js";
import { PERIOD_GROUPS } from "../src/data/groups.js";

test("defaults match the agreed site behavior", () => {
  assert.equal(CONFIG.defaults.showPlaceLabels, true);
  assert.equal(CONFIG.defaults.showTransitionArcs, false);
  assert.equal(CONFIG.defaults.showPolities, true);
  assert.ok(CONFIG.polityFillOpacity > 0.2 && CONFIG.polityFillOpacity < 0.5);
  assert.equal(CONFIG.defaults.activeListOpen, false);
  assert.deepEqual(CONFIG.defaults.periodGroups,
    PERIOD_GROUPS.map((group) => group.id));
  assert.ok(CONFIG.searchMaxResults > 0);
  assert.ok(CONFIG.selectedZoom > CONFIG.zoom);
});

test("historical-atlas basemap colors are configured", () => {
  for (const key of ["land", "water", "waterway", "green"]) {
    assert.match(CONFIG.basemapColors[key], /^#[0-9a-f]{6}$/i);
  }
  assert.ok(Array.isArray(CONFIG.basemapColors.reliefOpacity));
  assert.ok(Array.isArray(CONFIG.polityLabelSize));
  assert.ok(Array.isArray(CONFIG.polityLabelOpacity));
});

test("marker hierarchy stays quiet: polity dot smallest, ring invisible", () => {
  assert.ok(CONFIG.polityMarkerRadius < CONFIG.clusterRadiusSingle);
  assert.ok(CONFIG.clusterRadiusSingle < CONFIG.clusterRadiusFew);
  assert.ok(CONFIG.clusterRadiusFew < CONFIG.clusterRadiusMany);
  assert.ok(CONFIG.sageHitRadius < CONFIG.placeHitRadius);
  assert.ok(CONFIG.placeLabelAllZoom > CONFIG.zoom);
});

test("every period group has a color and a valid default window", () => {
  for (const group of PERIOD_GROUPS) {
    assert.match(CONFIG.groupColors[group.id], /^#[0-9a-f]{6}$/i);
  }
  assert.ok(CONFIG.defaultWindowStart >= CONFIG.yearMin);
  assert.ok(CONFIG.defaultWindowStart + CONFIG.windowSizeYears <= CONFIG.yearMax);
});

test("mesopotamia framing and geography layer are configured", () => {
  const [[west, south], [east, north]] = CONFIG.regionBounds;
  assert.ok(west < 35 && east > 48 && south < 31 && north > 38,
    "region bounds span the Land of Israel to Babylonia");
  const [[maxWest, maxSouth], [maxEast, maxNorth]] = CONFIG.maxBounds;
  assert.ok(maxWest < west && maxEast > east
    && maxSouth < south && maxNorth > north);
  assert.ok(CONFIG.regionFitMaxZoom > CONFIG.zoom);
  assert.match(CONFIG.riverColor, /^#[0-9a-f]{6}$/i);
  assert.ok(Array.isArray(CONFIG.riverWidth));
  assert.ok(Array.isArray(CONFIG.regionLabelOpacity));
  // Crowded Babylonian labels fan out; offsets stay modest.
  for (const placeId of ["place_pumbedita", "place_nehardea",
      "place_piruz-shapur", "place_baghdad", "place_mahoza"]) {
    const offset = CONFIG.placeLabelOffsets[placeId];
    assert.ok(offset && Math.abs(offset[0]) <= 1.2
      && Math.abs(offset[1]) <= 1.2, placeId);
  }
});
