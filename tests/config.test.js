// Configuration contract: defaults live in src/config.js and stay valid.

import { test } from "node:test";
import assert from "node:assert/strict";

import { CONFIG } from "../src/config.js";
import { PERIOD_GROUPS } from "../src/data/groups.js";

test("defaults match the agreed site behavior", () => {
  assert.equal(CONFIG.defaults.showPlaceLabels, true);
  assert.equal(CONFIG.defaults.showTransitionArcs, false);
  assert.equal(CONFIG.defaults.showPolities, true);
  assert.ok(CONFIG.polityFillOpacity > 0 && CONFIG.polityFillOpacity < 0.3);
  assert.equal(CONFIG.defaults.activeListOpen, false);
  assert.deepEqual(CONFIG.defaults.periodGroups,
    PERIOD_GROUPS.map((group) => group.id));
  assert.ok(CONFIG.searchMaxResults > 0);
  assert.ok(CONFIG.selectedZoom > CONFIG.zoom);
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
