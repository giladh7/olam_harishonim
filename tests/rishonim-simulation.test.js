// Rishonim candidate layer: core candidates integrated into the
// live map as a marked candidate period; the old simulation page
// redirects to the integrated map.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseRishonimSimulation, simulationAtYear,
} from "../src/data/rishonim.js";
import {
  fetchJsonWithTimeout, loadRishonimSimulationPage,
} from "../src/data/rishonim-load.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (relPath) => readFileSync(join(root, relPath), "utf8");
const candidates = JSON.parse(read("data/rishonim-candidates.json"));
const centers = JSON.parse(read("data/rishonim-centers.json"));
const dataset = parseRishonimSimulation(candidates, centers);

test("simulation centers carry sane coordinates and aliases", () => {
  assert.ok(centers.length >= 60);
  for (const center of centers) {
    assert.ok(center.lon >= -180 && center.lon <= 180, center.id);
    assert.ok(center.lat >= -90 && center.lat <= 90, center.id);
    assert.ok(center.aliases.length >= 1, center.id);
  }
});

test("simulation keeps core candidates inside 1038-1492 only", () => {
  assert.ok(dataset.sages.length > 100);
  for (const sage of dataset.sages) {
    assert.ok(sage.end >= 1038 && sage.start <= 1492, sage.name);
    assert.ok(dataset.centers.some((center) => center.id === sage.centerId));
  }
});

test("simulation sample years each show centers across the world", () => {
  for (const year of [1050, 1150, 1250, 1350, 1450]) {
    const snapshot = simulationAtYear(dataset, year);
    assert.ok(snapshot.byCenter.size >= 8, `${year}: ${snapshot.byCenter.size} centers`);
    assert.ok(snapshot.active.length >= 9, `${year}: ${snapshot.active.length} sages`);
    const lons = [...snapshot.byCenter.keys()].map(
      (id) => dataset.centers.find((center) => center.id === id).lon);
    assert.ok(Math.min(...lons) < 5, `${year}: western centers present`);
    assert.ok(Math.max(...lons) > 30, `${year}: eastern centers present`);
  }
});

test("simulation page redirects to the integrated map", () => {
  const page = read("rishonim-simulation.html");
  assert.match(page, /url=index\.html\?year=1150/);
  assert.doesNotMatch(read("index.html"), /rishonim-simulation/);
  assert.doesNotMatch(read("graph.html"), /rishonim-simulation/);
  assert.doesNotMatch(read("src/graph.js"), /rishonim/);
  const strings = read("src/ui/strings.js");
  assert.match(strings, /rishonimCandidateNote/);
});

test("integrated layer: candidate tenures on world centers", async () => {
  const { parseRishonimLayer } = await import("../src/data/rishonim.js");
  const layer = parseRishonimLayer(candidates, centers, "label");
  assert.equal(layer.tenures.length, 167);
  assert.equal(layer.places.length, 56);
  assert.equal(Object.keys(layer.cities).length, 56);
  const placeIds = new Set(layer.places.map((place) => place.id));
  const slugs = new Set();
  for (const tenure of layer.tenures) {
    assert.equal(tenure.periodId, "period_08");
    assert.equal(tenure.groupId, "rishonim");
    assert.equal(tenure.candidate, true);
    assert.ok(placeIds.has(tenure.placeId), tenure.id);
    assert.ok(tenure.placementStartYear <= tenure.placementEndYear);
    assert.ok(!slugs.has(tenure.slug), `duplicate slug ${tenure.slug}`);
    slugs.add(tenure.slug);
    // Display years are sourced only: never the activity estimate.
    if (tenure.startYear != null && tenure.endYear != null) {
      assert.ok(tenure.startYear <= tenure.endYear, tenure.id);
    }
  }
  const lons = layer.places.map((place) => place.coordinates[0]);
  assert.ok(Math.min(...lons) < -5, "western centers present");
  assert.ok(Math.max(...lons) > 40, "eastern centers present");
});

test("integrated layer: sample years and windows", async () => {
  const { parseRishonimLayer } = await import("../src/data/rishonim.js");
  const { tenuresInWindow } = await import("../src/data/queries.js");
  const layer = parseRishonimLayer(candidates, centers, "label");
  // At the sample year itself, and in the map's 100-year window
  // starting at that year: [centers, sages, windowCenters, windowSages].
  const expected = {
    1050: [12, 21, 28, 60],
    1150: [18, 28, 34, 83],
    1250: [17, 29, 29, 54],
    1350: [8, 9, 24, 33],
    1450: [13, 16, 14, 19],
  };
  for (const [year, [centersAtYear, sagesAtYear, windowCenters,
      windowSages]] of Object.entries(expected)) {
    const snapshot = simulationAtYear(dataset, Number(year));
    assert.equal(snapshot.byCenter.size, centersAtYear, `${year} centers`);
    assert.equal(snapshot.active.length, sagesAtYear, `${year} sages`);
    const inWindow = tenuresInWindow(layer.tenures,
      Number(year), Number(year) + 100, ["rishonim"]);
    assert.equal(new Set(inWindow.map((t) => t.placeId)).size,
      windowCenters, `${year} window centers`);
    assert.equal(inWindow.length, windowSages, `${year} window sages`);
  }
});

test("simulation data loading times out instead of hanging forever", async () => {
  const hanging = () => new Promise(() => {});
  await assert.rejects(
    fetchJsonWithTimeout(hanging, "data/x.json", 20), /timeout/);
  await assert.rejects(
    loadRishonimSimulationPage({ fetchFn: hanging, timeoutMs: 20 }), /timeout/);
  const ok = async () => ({ ok: true, json: async () => ({ a: 1 }) });
  assert.deepEqual(await fetchJsonWithTimeout(ok, "data/x.json", 1000), { a: 1 });
});
