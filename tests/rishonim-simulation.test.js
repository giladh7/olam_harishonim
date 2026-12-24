// Rishonim simulation page: separate from the live map and graph,
// clearly labeled as an unapproved simulation, fed only by the
// candidate list and the simulation center list.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseRishonimSimulation, simulationAtYear,
} from "../src/data/rishonim.js";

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

test("simulation page is labeled and separate from the live pages", () => {
  const page = read("rishonim-simulation.html");
  assert.match(page, /rishonim-simulation\.js/);
  assert.doesNotMatch(read("index.html"), /rishonim-simulation/);
  assert.doesNotMatch(read("graph.html"), /rishonim-simulation/);
  assert.doesNotMatch(read("src/main.js"), /rishonim/);
  assert.doesNotMatch(read("src/graph.js"), /rishonim/);
  const strings = read("src/ui/strings.js");
  assert.match(strings, /SIM_STRINGS/);
});

test("simulation page never renders blank when modules are stale", () => {
  const page = read("rishonim-simulation.html");
  // Static fallback text is visible even if no script runs.
  assert.match(page, /Simulation for review only/);
  assert.match(page, /Loading simulation/);
  assert.match(page, /id="fallback-list"/);
  const script = read("src/rishonim-simulation.js");
  // No static named imports from shared modules that a preview host
  // may serve stale without the simulation exports.
  assert.doesNotMatch(script, /^import .*from "\.\/config\.js/m);
  assert.doesNotMatch(script, /^import .*from "\.\/ui\/strings\.js/m);
  assert.doesNotMatch(script, /^import .*from "\.\/data\/load\.js/m);
  // Shared config is optional, and a missing map falls back to a list.
  assert.match(script, /await import\("\.\/config\.js/);
  assert.match(script, /renderFallbackList/);
  assert.match(script, /map unavailable, showing list fallback/);
  // Hebrew UI strings ship as data values in their own new file.
  const strings = JSON.parse(read("data/rishonim-simulation-strings.json"));
  for (const key of ["banner", "heading", "loading", "loadError", "fallbackList"]) {
    assert.ok(strings[key], key);
  }
});
