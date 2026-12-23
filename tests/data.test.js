// Data layer tests: parse the real files under data/ and check the
// normalized domain objects, referential integrity, and pure queries.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { parseDataset, parseTenures, parseCityImagesScript, resolveCityImages } from "../src/data/parse.js";
import { activeTenures, tenuresInWindow } from "../src/data/queries.js";
import { PERIOD_GROUPS, groupIdForPeriod } from "../src/data/groups.js";
import { loadDataset, DATA_URLS } from "../src/data/load.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const readJson = (relPath) => JSON.parse(readFileSync(join(root, relPath), "utf8"));

const raw = {
  periodsCsv: readFileSync(join(root, "data/periods.csv"), "utf8"),
  places: readJson("data/places.geojson"),
  tenures: readJson("data/tenures.geojson"),
  transitions: readJson("data/transitions.geojson"),
  cities: readJson("data/cities.json"),
  cityImages: { place_jerusalem_50: "data:image/webp;base64,AAAA" },
};
const dataset = parseDataset(raw);

test("parses the real dataset with expected counts", () => {
  assert.equal(dataset.periods.length, 7);
  assert.equal(dataset.places.length, 21);
  assert.equal(dataset.tenures.length, 248);
  assert.equal(dataset.transitions.length, 62);
  assert.equal(Object.keys(dataset.cities).length, 21);
});

test("domain objects expose no raw snake_case keys", () => {
  const objects = [
    ...dataset.periods, ...dataset.places,
    ...dataset.tenures, ...dataset.transitions,
    ...Object.values(dataset.cities),
  ];
  for (const object of objects) {
    for (const key of Object.keys(object)) {
      assert.ok(!key.includes("_"), `raw-style key leaked into domain object: ${key}`);
    }
  }
});

test("referential integrity: periods and places resolve", () => {
  const periodIds = new Set(dataset.periods.map((p) => p.id));
  const placeIds = new Set(dataset.places.map((p) => p.id));
  for (const tenure of dataset.tenures) {
    assert.ok(periodIds.has(tenure.periodId), `${tenure.id}: bad periodId`);
    assert.ok(placeIds.has(tenure.placeId), `${tenure.id}: bad placeId`);
    assert.ok(tenure.startYear <= tenure.endYear, `${tenure.id}: inverted years`);
  }
  for (const transition of dataset.transitions) {
    assert.ok(periodIds.has(transition.periodId), `${transition.id}: bad periodId`);
    assert.ok(placeIds.has(transition.fromPlaceId), `${transition.id}: bad fromPlaceId`);
    assert.ok(placeIds.has(transition.toPlaceId), `${transition.id}: bad toPlaceId`);
  }
  for (const placeId of Object.keys(dataset.cities)) {
    assert.ok(placeIds.has(placeId), `city card for unknown place ${placeId}`);
  }
});

test("period tenure counts match the parsed tenures", () => {
  for (const period of dataset.periods) {
    const count = dataset.tenures.filter((t) => t.periodId === period.id).length;
    assert.equal(count, period.tenureCount, `period ${period.id}`);
  }
});

test("city illustrations resolve through the injected image map", () => {
  const jerusalem = dataset.cities.place_jerusalem;
  assert.equal(jerusalem.illustrations.length, 2);
  assert.equal(jerusalem.illustrations[0].src, "data:image/webp;base64,AAAA");
  const withImages = Object.values(dataset.cities)
    .filter((city) => city.illustrations.length > 0);
  assert.equal(withImages.length, 16);
  const total = Object.values(dataset.cities)
    .reduce((sum, city) => sum + city.illustrations.length, 0);
  assert.equal(total, 17);
});

test("three period groups cover every tenure exactly once", () => {
  assert.deepEqual(PERIOD_GROUPS.map((g) => g.id),
    ["tannaim", "amoraim", "savoraim-geonim"]);
  const counts = {};
  for (const tenure of dataset.tenures) {
    counts[tenure.groupId] = (counts[tenure.groupId] || 0) + 1;
  }
  assert.deepEqual(counts, { tannaim: 73, amoraim: 66, "savoraim-geonim": 109 });
});

test("exilarchs join the group of their own years", () => {
  assert.equal(groupIdForPeriod("period_05", 199.5), "tannaim");
  assert.equal(groupIdForPeriod("period_05", 235), "amoraim");
  assert.equal(groupIdForPeriod("period_05", 504), "savoraim-geonim");
  const exilarchs = dataset.tenures.filter((t) => t.periodId === "period_05");
  assert.equal(exilarchs.length, 13);
  assert.deepEqual(
    exilarchs.map((t) => t.groupId).sort(),
    ["amoraim", "amoraim", "amoraim", "amoraim", "amoraim",
     "savoraim-geonim", "savoraim-geonim", "savoraim-geonim", "savoraim-geonim",
     "savoraim-geonim", "savoraim-geonim", "savoraim-geonim", "tannaim"]);
});

test("tenuresInWindow matches a direct scan of the raw data", () => {
  const allGroupIds = PERIOD_GROUPS.map((g) => g.id);
  for (const start of [-60, 150, 440, 740, 938]) {
    const end = start + 100;
    const expectedIds = raw.tenures.features
      .filter((f) => f.properties.year_start_ce <= end
        && f.properties.year_end_ce >= start)
      .sort((a, b) => a.properties.generation_order - b.properties.generation_order)
      .map((f) => f.properties.tenure_id);
    const actualIds = tenuresInWindow(dataset.tenures, start, end, allGroupIds)
      .map((t) => t.id);
    assert.deepEqual(actualIds, expectedIds, `window ${start}-${end}`);
  }
  assert.equal(tenuresInWindow(dataset.tenures, 150, 250, allGroupIds).length, 58);
  assert.equal(tenuresInWindow(dataset.tenures, 150, 250, []).length, 0);
  const oneGroup = tenuresInWindow(dataset.tenures, 150, 250, ["tannaim"]);
  assert.ok(oneGroup.length > 0 && oneGroup.every((t) => t.groupId === "tannaim"));
});

test("activeTenures is a one-year window", () => {
  const allGroupIds = PERIOD_GROUPS.map((g) => g.id);
  assert.equal(activeTenures(dataset.tenures, 200, allGroupIds).length, 10);
  assert.deepEqual(
    activeTenures(dataset.tenures, 200, allGroupIds).map((t) => t.id),
    tenuresInWindow(dataset.tenures, 200, 200, allGroupIds).map((t) => t.id));
});

test("unknown period label in raw data is a loud error, not a silent drop", () => {
  const broken = structuredClone(raw.tenures);
  broken.features[0].properties.period_he = "no such period";
  assert.throws(() => parseTenures(broken, dataset.periods), /unknown period/);
});

test("loadDataset fetches through the injected fetch and parses", async () => {
  const files = {
    [DATA_URLS.periods]: raw.periodsCsv,
    [DATA_URLS.places]: raw.places,
    [DATA_URLS.tenures]: raw.tenures,
    [DATA_URLS.transitions]: raw.transitions,
    [DATA_URLS.cities]: raw.cities,
  };
  const fetchFn = async (url) => ({
    text: async () => files[url],
    json: async () => files[url],
  });
  const loaded = await loadDataset({ fetchFn });
  assert.equal(loaded.tenures.length, 248);
  assert.equal(Object.keys(loaded.cities).length, 21);
});

test("loadDataset survives a cities.json failure", async () => {
  const fetchFn = async (url) => {
    if (url === DATA_URLS.cities) throw new Error("boom");
    const files = {
      [DATA_URLS.periods]: raw.periodsCsv,
      [DATA_URLS.places]: raw.places,
      [DATA_URLS.tenures]: raw.tenures,
      [DATA_URLS.transitions]: raw.transitions,
    };
    return { text: async () => files[url], json: async () => files[url] };
  };
  const loaded = await loadDataset({ fetchFn });
  assert.equal(loaded.tenures.length, 248);
  assert.deepEqual(loaded.cities, {});
});

test("city images parse from the script format and resolve lazily", () => {
  const script = '// comment\nwindow.CITY_IMAGES = {"place_x": "data:image/webp;base64,AAAA"};\n';
  assert.deepEqual(parseCityImagesScript(script),
    { place_x: "data:image/webp;base64,AAAA" });
  assert.throws(() => parseCityImagesScript("no object here"), /no object/);
  const before = dataset.cities.place_jerusalem.illustrations[0].src;
  const resolved = resolveCityImages(dataset.cities,
    { place_jerusalem_50: "data:image/webp;base64,ZZZZ" });
  assert.equal(resolved.place_jerusalem.illustrations[0].src,
    "data:image/webp;base64,ZZZZ");
  assert.equal(dataset.cities.place_jerusalem.illustrations[0].src, before,
    "resolving must not mutate the parsed dataset");
});
