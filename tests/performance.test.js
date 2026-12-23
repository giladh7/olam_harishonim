// Latency budget tests: the interface must stay light.
//
// Budgets are deliberately generous (roughly 10-50x the measured cost on a
// laptop) so CI noise does not flake them, while still catching real
// regressions such as quadratic scans, per-frame reparsing, or rendering
// the whole dataset on every slider tick. If a budget fails, profile
// first; raising a budget needs a reason in the commit message.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { parseDataset } from "../src/data/parse.js";
import { tenuresInWindow } from "../src/data/queries.js";
import { PERIOD_GROUPS } from "../src/data/groups.js";
import { activeListHtml } from "../src/ui/active-list.js";
import { cityCardHtml } from "../src/ui/city-card.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const readJson = (relPath) => JSON.parse(readFileSync(join(root, relPath), "utf8"));
const raw = {
  periodsCsv: readFileSync(join(root, "data/periods.csv"), "utf8"),
  places: readJson("data/places.geojson"),
  tenures: readJson("data/tenures.geojson"),
  transitions: readJson("data/transitions.geojson"),
  cities: readJson("data/cities.json"),
};
const dataset = parseDataset(raw);
const allGroupIds = PERIOD_GROUPS.map((g) => g.id);

function timeMs(fn, iterations = 1) {
  const start = performance.now();
  for (let i = 0; i < iterations; i++) fn(i);
  return performance.now() - start;
}

test("parsing the full dataset stays within budget", () => {
  parseDataset(raw); // warm up JIT before measuring
  const elapsed = timeMs(() => parseDataset(raw), 20) / 20;
  assert.ok(elapsed < 50, `parseDataset took ${elapsed.toFixed(1)}ms, budget 50ms`);
});

test("window queries stay within budget at slider-drag rates", () => {
  // 1000 queries simulate far more slider ticks than a drag produces.
  const elapsed = timeMs(
    (i) => tenuresInWindow(dataset.tenures, -60 + i, 40 + i, allGroupIds), 1000);
  assert.ok(elapsed < 200, `1000 window queries took ${elapsed.toFixed(1)}ms, budget 200ms`);
});

test("rendering the busiest active list stays within budget", () => {
  const busiest = tenuresInWindow(dataset.tenures, 150, 250, allGroupIds);
  assert.ok(busiest.length > 50, "expected a busy window for this test");
  const elapsed = timeMs(() => activeListHtml(busiest, () => "#000"), 200) / 200;
  assert.ok(elapsed < 5, `activeListHtml took ${elapsed.toFixed(2)}ms, budget 5ms`);
});

test("rendering a city card stays within budget", () => {
  const city = dataset.cities.place_jerusalem;
  const elapsed = timeMs(() => cityCardHtml(city), 200) / 200;
  assert.ok(elapsed < 5, `cityCardHtml took ${elapsed.toFixed(2)}ms, budget 5ms`);
});

test("data payload stays within budget", () => {
  const size = (relPath) => statSync(join(root, relPath)).size;
  const coreData = ["data/periods.csv", "data/places.geojson", "data/tenures.geojson",
    "data/transitions.geojson", "data/cities.json"]
    .reduce((sum, relPath) => sum + size(relPath), 0);
  assert.ok(coreData < 1024 * 1024,
    `core data is ${(coreData / 1024).toFixed(0)}KB, budget 1024KB`);
  // Embedded illustrations dominate the page weight and load lazily, only
  // when a city card opens. The budget guards against growth.
  const images = size("data/city-images.js");
  assert.ok(images < 3.5 * 1024 * 1024,
    `city-images.js is ${(images / 1024 / 1024).toFixed(2)}MB, budget 3.5MB`);
});

test("initial page load excludes the illustration payload", () => {
  const indexHtml = readFileSync(join(root, "index.html"), "utf8");
  assert.ok(!indexHtml.includes("city-images"),
    "index.html must not load city-images.js up front");
});
