// Configuration contract: defaults live in src/config.js and stay valid.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { CONFIG } from "../src/config.js";
import { PERIOD_GROUPS } from "../src/data/groups.js";

test("defaults match the agreed site behavior", () => {
  assert.equal(CONFIG.defaults.showPlaceLabels, true);
  assert.equal(CONFIG.defaults.showTransitionArcs, false);
  assert.equal(CONFIG.defaults.showPolities, true);
  assert.ok(CONFIG.polityFillOpacity > 0.3 && CONFIG.polityFillOpacity < 0.45); // deep muted semi-transparent atlas fill
  assert.equal(CONFIG.defaults.activeListOpen, false);
  assert.deepEqual(CONFIG.defaults.periodGroups,
    PERIOD_GROUPS.map((group) => group.id));
  assert.ok(CONFIG.searchMaxResults > 0);
  assert.ok(CONFIG.cityDoubleClickMs >= 500 && CONFIG.cityDoubleClickMs <= 700);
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
  // Phone taps need a generous invisible hit area around the
  // small visible marker, or the second tap misses the city.
  assert.ok(CONFIG.placeHitRadius >= 20);
  assert.ok(CONFIG.placeLabelAllZoom > CONFIG.zoom);
});

test("every period group has a color and a valid default window", () => {
  for (const group of PERIOD_GROUPS) {
    assert.match(CONFIG.groupColors[group.id], /^#[0-9a-f]{6}$/i);
  }
  assert.ok(CONFIG.defaultWindowStart >= CONFIG.yearMin);
  assert.ok(CONFIG.defaultWindowStart + CONFIG.windowSizeYears <= CONFIG.yearMax);
});

test("geography layer is configured and the map is not region-locked", () => {
  assert.equal(CONFIG.maxBounds, undefined);
  assert.equal(CONFIG.regionBounds, undefined);
  // The whole world is reachable: zoom out to the full world,
  // world copies across the seam, no panning limits.
  assert.equal(CONFIG.minZoom, 0);
  assert.ok(CONFIG.maxZoom >= 18);
  assert.equal(CONFIG.renderWorldCopies, true);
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

test("dark lettering stays readable over every territory fill", () => {
  // WCAG contrast of the dark label colors (backed by a strong
  // pale halo) against each deep muted fill blended at the
  // configured opacity over warm sand land and over a darker
  // relief proxy, so daylight phone reading keeps a margin.
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const luminance = (channels) => {
    const [r, g, b] = channels.map((u) =>
      u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const blend = (fg, bg, alpha) =>
    rgb(fg).map((u, i) => alpha * u + (1 - alpha) * rgb(bg)[i]);
  const polities = JSON.parse(readFileSync(
    new URL("../data/polities.json", import.meta.url), "utf8"));
  const colors = new Set(polities.eras.flatMap(
    (era) => era.polities.map((polity) => polity.color)));
  for (const color of colors) {
    for (const [backdrop, polityMin, placeMin] of [
      [CONFIG.basemapColors.land, 7.4, 6.7],
      ["#b9b3a6", 5.3, 4.8], // darker relief proxy under the fill
    ]) {
      const fill = blend(color, backdrop, CONFIG.polityFillOpacity);
      assert.ok(contrast(rgb(CONFIG.polityLabelColor), fill) >= polityMin,
        `${color} over ${backdrop}: polity label contrast`);
      assert.ok(contrast(rgb(CONFIG.placeLabelColor), fill) >= placeMin,
        `${color} over ${backdrop}: place label contrast`);
    }
  }
});

test("timeline reaches the Rishonim centuries, static slider included", () => {
  // Regression: the static slider max stayed at 938 (window ending
  // 1038) while the config already allowed 1492, so a cached or
  // not-yet-scripted page could never show the Rishonim layer.
  assert.equal(CONFIG.yearMax, 1492);
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const slider = html.match(/<input id="year"[^>]*max="(-?\d+)"/);
  assert.ok(slider, "year slider present");
  assert.equal(Number(slider[1]), CONFIG.yearMax - CONFIG.windowSizeYears);
  assert.ok(html.includes("1492"), "1492 tick label present");
  // A deep link year=1150 must not be clamped back to the Geonim.
  const clamp = (year) => Math.max(CONFIG.yearMin,
    Math.min(CONFIG.yearMax - CONFIG.windowSizeYears, year));
  assert.equal(clamp(1150), 1150);
  assert.equal(clamp(1492), CONFIG.yearMax - CONFIG.windowSizeYears);
});
