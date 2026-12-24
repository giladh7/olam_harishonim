// Data layer tests: parse the real files under data/ and check the
// normalized domain objects, referential integrity, and pure queries.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { parseDataset, parseTenures, parseCityImagesScript, parseCityImageScript, parseGraph, resolveCityImages } from "../src/data/parse.js";
import { activeTenures, tenuresInWindow, searchDataset, citySages, citySagesInWindow, resolveSage, resolvePlaceId, politiesForYear } from "../src/data/queries.js";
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
  polities: readJson("data/polities.json"),
  geography: readJson("data/geography.json"),
  rishonimCandidates: readJson("data/rishonim-candidates.json"),
  rishonimCenters: readJson("data/rishonim-centers.json"),
  cityImages: { place_jerusalem_50: "data:image/webp;base64,AAAA" },
};
const dataset = parseDataset(raw);

test("parses the real dataset with expected counts", () => {
  assert.equal(dataset.periods.length, 8);
  assert.equal(dataset.places.length, 21 + 56);
  // 308 earlier links plus 167 Rishonim core candidates.
  assert.equal(dataset.tenures.length, 308 + 167);
  assert.equal(dataset.tenures.filter((t) => !t.candidate).length, 308);
  assert.equal(dataset.tenures.filter((t) => t.candidate).length, 167);
  assert.equal(dataset.transitions.length, 67);
  assert.equal(Object.keys(dataset.cities).length, 21 + 56);
});

test("domain objects expose no raw snake_case keys", () => {
  const objects = [
    ...dataset.periods, ...dataset.places,
    ...dataset.tenures, ...dataset.transitions,
    ...Object.values(dataset.cities),
    ...dataset.polities.eras.flatMap((era) => era.polities),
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
    assert.ok(!tenure.placeId || placeIds.has(tenure.placeId), `${tenure.id}: bad placeId`);
    if (tenure.startYear != null && tenure.endYear != null) {
      assert.ok(tenure.startYear <= tenure.endYear, `${tenure.id}: inverted years`);
    }
    assert.ok(tenure.placementStartYear <= tenure.placementEndYear,
      `${tenure.id}: inverted placement window`);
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

test("period groups cover every tenure exactly once", () => {
  assert.deepEqual(PERIOD_GROUPS.map((g) => g.id),
    ["tannaim", "amoraim", "savoraim-geonim", "rishonim"]);
  const counts = {};
  for (const tenure of dataset.tenures) {
    counts[tenure.groupId] = (counts[tenure.groupId] || 0) + 1;
  }
  assert.deepEqual(counts,
    { tannaim: 74, amoraim: 120, "savoraim-geonim": 114, rishonim: 167 });
});

test("exilarchs join the group of their own years", () => {
  assert.equal(groupIdForPeriod("period_05", 199.5), "tannaim");
  assert.equal(groupIdForPeriod("period_05", 235), "amoraim");
  assert.equal(groupIdForPeriod("period_05", 504), "savoraim-geonim");
  const exilarchs = dataset.tenures.filter((t) => t.periodId === "period_05");
  assert.equal(exilarchs.length, 17);
  assert.deepEqual(
    exilarchs.map((t) => t.groupId).sort(),
    ["amoraim", "amoraim", "amoraim", "amoraim", "amoraim",
     "savoraim-geonim", "savoraim-geonim", "savoraim-geonim", "savoraim-geonim",
     "savoraim-geonim", "savoraim-geonim", "savoraim-geonim", "savoraim-geonim",
     "savoraim-geonim", "savoraim-geonim", "savoraim-geonim", "tannaim"]);
});

test("tenuresInWindow matches a direct scan of the raw data", () => {
  const allGroupIds = PERIOD_GROUPS.map((g) => g.id);
  for (const start of [-60, 150, 440, 740]) {
    const end = start + 100;
    const expectedIds = raw.tenures.features
      .filter((f) => f.properties.placement_year_start_ce <= end
        && f.properties.placement_year_end_ce >= start)
      .sort((a, b) => a.properties.generation_order - b.properties.generation_order)
      .map((f) => f.properties.tenure_id);
    const actualIds = tenuresInWindow(dataset.tenures, start, end, allGroupIds)
      .map((t) => t.id);
    assert.deepEqual(actualIds, expectedIds, `window ${start}-${end}`);
  }
  assert.equal(tenuresInWindow(dataset.tenures, 150, 250, allGroupIds).length, 76);
  assert.equal(tenuresInWindow(dataset.tenures, 150, 250, []).length, 0);
  const oneGroup = tenuresInWindow(dataset.tenures, 150, 250, ["tannaim"]);
  assert.ok(oneGroup.length > 0 && oneGroup.every((t) => t.groupId === "tannaim"));
});

test("activeTenures is a one-year window", () => {
  const allGroupIds = PERIOD_GROUPS.map((g) => g.id);
  assert.equal(activeTenures(dataset.tenures, 200, allGroupIds).length, 12);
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
    [DATA_URLS.polities]: raw.polities,
    [DATA_URLS.geography]: raw.geography,
    [DATA_URLS.rishonimCandidates]: raw.rishonimCandidates,
    [DATA_URLS.rishonimCenters]: raw.rishonimCenters,
  };
  const fetchFn = async (url) => ({
    text: async () => files[url],
    json: async () => files[url],
  });
  const loaded = await loadDataset({ fetchFn });
  assert.equal(loaded.tenures.length, 308 + 167);
  assert.equal(Object.keys(loaded.cities).length, 21 + 56);
});

test("loadDataset survives a cities.json failure", async () => {
  const fetchFn = async (url) => {
    if (url === DATA_URLS.cities) throw new Error("boom");
    const files = {
      [DATA_URLS.periods]: raw.periodsCsv,
      [DATA_URLS.places]: raw.places,
      [DATA_URLS.tenures]: raw.tenures,
      [DATA_URLS.transitions]: raw.transitions,
      [DATA_URLS.polities]: raw.polities,
      [DATA_URLS.geography]: raw.geography,
      [DATA_URLS.rishonimCandidates]: raw.rishonimCandidates,
      [DATA_URLS.rishonimCenters]: raw.rishonimCenters,
    };
    return { text: async () => files[url], json: async () => files[url] };
  };
  const loaded = await loadDataset({ fetchFn });
  assert.equal(loaded.tenures.length, 308 + 167);
  // Earlier city cards are gone, candidate center cards remain.
  assert.equal(Object.keys(loaded.cities).length, 56);
  assert.ok(Object.values(loaded.cities).every((city) => city.candidate));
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

test("search finds sages and cities, exact matches first", () => {
  const sageResults = searchDataset(dataset, dataset.tenures
    .find((t) => t.personId === "person_03_010").nameHe.split(" ").slice(0, 2).join(" "));
  assert.ok(sageResults.length > 0);
  assert.equal(sageResults[0].kind, "sage");
  assert.equal(sageResults[0].tenure.personId, "person_03_010");
  const cityResults = searchDataset(dataset, dataset.cities.place_pumbedita.nameHe);
  assert.equal(cityResults[0].kind, "city");
  assert.equal(cityResults[0].city.placeId, "place_pumbedita");
  assert.deepEqual(searchDataset(dataset, "  "), []);
  assert.ok(searchDataset(dataset, dataset.tenures[0].nameHe, 3).length <= 3);
});

test("citySages lists every sage of a city in chronological order", () => {
  const sages = citySages(dataset.tenures, "place_pumbedita");
  assert.equal(sages.length, 70);
  assert.ok(sages.every((t) => t.placeId === "place_pumbedita"));
  for (let i = 1; i < sages.length; i++) {
    assert.ok(sages[i - 1].placementStartYear <= sages[i].placementStartYear);
  }
});

test("citySagesInWindow lists only the city sages of the window", () => {
  const groups = ["tannaim", "amoraim", "savoraim-geonim"];
  const sages = citySagesInWindow(
    dataset.tenures, "place_pumbedita", 250, 350, groups);
  assert.ok(sages.length > 0);
  assert.ok(sages.length < citySages(dataset.tenures, "place_pumbedita").length);
  assert.ok(sages.every((t) => t.placeId === "place_pumbedita"
    && t.placementStartYear <= 350 && t.placementEndYear >= 250));
  for (let i = 1; i < sages.length; i++) {
    assert.ok(sages[i - 1].placementStartYear <= sages[i].placementStartYear);
  }
  assert.deepEqual(citySagesInWindow(
    dataset.tenures, "place_pumbedita", -60, 0, groups), []);
});

test("graph data parses to normalized domain objects", () => {
  const graph = parseGraph(readJson("data/graph.json"));
  assert.equal(graph.nodes.length, 308);
  assert.equal(graph.edges.length, 588);
  assert.equal(graph.periods.length, 7);
  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  for (const edge of graph.edges) {
    assert.ok(nodeIds.has(edge.fromId) && nodeIds.has(edge.toId));
  }
  for (const object of [...graph.nodes, ...graph.edges, ...graph.periods]) {
    for (const key of Object.keys(object)) {
      assert.ok(!key.includes("_"), `raw-style key leaked: ${key}`);
    }
  }
});

test("single city image script parses to its data URI", () => {
  const script = 'window.CITY_IMAGES=window.CITY_IMAGES||{};'
    + 'window.CITY_IMAGES["place_x"]="data:image/webp;base64,AAAA";';
  assert.equal(parseCityImageScript(script), "data:image/webp;base64,AAAA");
  assert.throws(() => parseCityImageScript("nothing"), /no data URI/);
});

test("deep links resolve by slug and by legacy id", () => {
  const yehuda = dataset.tenures.find((t) => t.personId === "person_03_010");
  assert.ok(yehuda.slug && !yehuda.slug.startsWith("person_"));
  assert.equal(resolveSage(dataset.tenures, yehuda.slug).personId, "person_03_010");
  assert.equal(resolveSage(dataset.tenures, "person_03_010").slug, yehuda.slug);
  assert.equal(resolveSage(dataset.tenures, "no-such-sage"), null);
  const slugs = dataset.tenures.map((t) => t.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  assert.equal(resolvePlaceId(dataset, "pumbedita"), "place_pumbedita");
  assert.equal(resolvePlaceId(dataset, "place_pumbedita"), "place_pumbedita");
});

test("unknown years stay unknown, placement comes from the band", () => {
  const unknown = dataset.tenures.filter((t) => t.dateConfidence === "unknown");
  assert.equal(unknown.length, 46);
  for (const tenure of unknown) {
    assert.equal(tenure.startYear, null);
    assert.ok(tenure.placementStartYear <= tenure.placementEndYear);
    assert.ok(tenure.notes.length > 0 && tenure.yearsSource.length > 0);
  }
});

test("transmission and colleague edges exist and are explicit", () => {
  const graph = parseGraph(readJson("data/graph.json"));
  const transmission = graph.edges.filter((e) => e.type === "transmission");
  const colleague = graph.edges.filter((e) => e.type === "colleague_pair");
  assert.equal(transmission.length, 19);
  assert.equal(colleague.length, 15);
  assert.ok([...transmission, ...colleague].every((e) => e.basis === "explicit" && e.sourceRef));
});


test("schematic polities cover the whole timeline without gaps", () => {
  const eras = dataset.polities.eras;
  assert.ok(eras.length >= 15);
  assert.equal(eras[0].startYear, -60);
  assert.equal(eras.at(-1).endYear, 1038);
  for (let i = 1; i < eras.length; i++) {
    assert.equal(eras[i].startYear, eras[i - 1].endYear + 1,
      `gap or overlap before era starting ${eras[i].startYear}`);
  }
  assert.equal(dataset.polities.noteHe, raw.polities.note_he);
  assert.ok(dataset.polities.noteHe.length > 20);
  for (const era of eras) {
    assert.ok(era.polities.length >= 2 && era.polities.length <= 4);
    const ids = era.polities.map((polity) => polity.id);
    assert.equal(new Set(ids).size, ids.length, "one marker per polity");
    for (const polity of era.polities) {
      assert.match(polity.color, /^#[0-9a-f]{6}$/i);
      assert.equal(polity.marker.length, 2);
      assert.ok(polity.polygons.length >= 1,
        `${polity.id}: at least one landmass polygon`);
      for (const polygon of polity.polygons) {
        for (const ring of polygon) {
          assert.ok(ring.length >= 4);
          assert.deepEqual(ring[0], ring.at(-1),
            `${polity.id}: polygon ring must close`);
        }
      }
      assert.ok(polity.nameHe && polity.capitalHe && polity.yearsHe
        && polity.summaryHe);
      // Short atlas label for the large in-territory name.
      assert.ok(polity.labelHe && polity.labelHe.length <= 12,
        `${polity.id}: short label`);
    }
  }
});

test("politiesForYear picks the ruling powers of representative years", () => {
  const idsAt = (year) => politiesForYear(dataset.polities, year)
    .polities.map((polity) => polity.id);
  assert.deepEqual(idsAt(0), ["rome", "parthia", "nabataea", "armenia"]);
  assert.deepEqual(idsAt(200), ["rome", "parthia", "armenia"]);
  assert.deepEqual(idsAt(400), ["byzantine", "sasanian", "lakhmid"]);
  assert.deepEqual(idsAt(600), ["byzantine", "sasanian", "ghassanid", "lakhmid"]);
  assert.deepEqual(idsAt(620), ["byzantine", "sasanian"]);
  assert.deepEqual(idsAt(700), ["umayyad", "byzantine"]);
  assert.deepEqual(idsAt(900), ["tulunid", "abbasid", "byzantine"]);
  assert.deepEqual(idsAt(1038), ["fatimid", "buyid", "mirdasid", "byzantine"]);
  assert.equal(politiesForYear(dataset.polities, -61), null);
  assert.equal(politiesForYear(dataset.polities, 1039), null);
});

test("mesopotamia geography: both rivers and ancient region names", () => {
  const geography = dataset.geography;
  assert.deepEqual(geography.rivers.map((river) => river.id),
    ["euphrates", "tigris"]);
  for (const river of geography.rivers) {
    assert.ok(river.nameHe.length > 0);
    assert.ok(river.line.length >= 15, `${river.id}: course points`);
    for (const [lng, lat] of river.line) {
      assert.ok(lng > 33 && lng < 50 && lat > 28 && lat < 40,
        `${river.id}: point inside the region`);
    }
    // Both rivers run from the north-west down to the gulf.
    assert.ok(river.line[0][1] > river.line.at(-1)[1]);
    assert.ok(river.line.at(-1)[0] > 47);
  }
  assert.deepEqual(geography.regions.map((region) => region.id),
    ["aram-naharaim", "assyria", "babylonia"]);
  assert.ok(geography.noteHe.length > 20);
});

test("Rishonim candidates are active in the 1150-1250 window", () => {
  const groups = new Set(PERIOD_GROUPS.map((group) => group.id));
  const active = tenuresInWindow(dataset.tenures, 1150, 1250, groups);
  const candidates = active.filter((tenure) => tenure.candidate);
  assert.ok(candidates.length >= 50,
    `expected many Rishonim candidates, got ${candidates.length}`);
  const places = new Set(candidates.map((tenure) => tenure.placeId));
  assert.ok(places.size >= 20, `expected many centers, got ${places.size}`);
});
