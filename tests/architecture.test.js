// Architecture tests: enforce the permanent rules in AGENTS.md.
// Rule 1: English code and documentation; Hebrew only in UI strings and data.
// Rule 2: strict separation between the data layer and presentation.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const HEBREW = /[\u0590-\u05FF]/;
const HEBREW_ALLOWED = new Set(["index.html", "src/ui/strings.js"]);
const SKIPPED_DIRS = new Set([".git", "vendor", "data", "node_modules"]);

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      return SKIPPED_DIRS.has(entry) ? [] : walk(path);
    }
    return [relative(root, path)];
  });
}

function read(relPath) {
  return readFileSync(join(root, relPath), "utf8");
}

test("rule 1: Hebrew only in UI strings and data values", () => {
  const offenders = walk(root).filter((relPath) =>
    !HEBREW_ALLOWED.has(relPath) && HEBREW.test(read(relPath)));
  assert.deepEqual(offenders, [],
    `Hebrew found outside src/ui/strings.js, index.html and data/: ${offenders.join(", ")}`);
});

test("rule 2: data layer has no presentation dependencies", () => {
  for (const relPath of walk(root).filter((p) => p.startsWith("src/data/"))) {
    const source = read(relPath);
    assert.doesNotMatch(source, /\b(document|window|maplibregl|localStorage)\b/,
      `${relPath} must not touch the DOM, window, or MapLibre`);
    assert.doesNotMatch(source, /from\s+["']\.\.\//,
      `${relPath} must not import from outside the data layer`);
  }
});

const RAW_SCHEMA_FIELDS = [
  "period_he", "name_he", "role_he", "place_he", "region_he",
  "year_start_ce", "year_end_ce", "year_mid_ce",
  "place_id", "tenure_id", "person_id", "transition_id",
  "generation_order", "source_paragraph",
  "date_confidence", "location_confidence",
  "illustration_caption_he", "jewish_presence", "torah_center_years",
  "summary_he", "key_facts", "uncertainty_note",
  "from_year_start_ce", "to_year_end_ce", "period_label",
  "period_id", "period_order", "year_start", "year_end", "year_mid",
  "generation_band", "yeshiva_he", "yeshiva_confidence",
  "capital_he", "years_he", "note_he", "source_he", "start_year", "end_year", "label_he",
  "source_paragraph_he", "source_ref",
];

test("rule 2: presentation layer never references raw schema fields", () => {
  const presentationFiles = [
    "src/main.js", "src/graph.js", "src/config.js", "src/ui/strings.js",
    "src/ui/html.js", "src/ui/active-list.js", "src/ui/city-card.js",
    "index.html", "graph.html",
  ];
  for (const relPath of presentationFiles) {
    const source = read(relPath);
    for (const field of RAW_SCHEMA_FIELDS) {
      assert.ok(!source.includes(field),
        `${relPath} references raw schema field ${field}; use the data layer`);
    }
  }
});

test("rule 2: presentation layer does not fetch or parse raw data files", () => {
  for (const relPath of ["src/main.js", "src/graph.js", "src/config.js",
    "src/ui/strings.js", "src/ui/html.js", "src/ui/active-list.js",
    "src/ui/city-card.js"]) {
    const source = read(relPath);
    assert.doesNotMatch(source, /\bfetch\s*\(/,
      `${relPath} must not fetch; loading belongs to src/data/load.js`);
    assert.doesNotMatch(source, /["']data\//,
      `${relPath} must not reference raw data paths (importing ./data/ is fine)`);
    assert.doesNotMatch(source, /\.geojson|\.csv/,
      `${relPath} must not reference raw data file formats`);
  }
});

test("agent instructions exist and state the five rules", () => {
  const agents = read("AGENTS.md");
  assert.match(agents, /English/);
  assert.match(agents, /separation between data and presentation/i);
  assert.match(agents, /tests/i);
  assert.match(agents, /no unrequested features/i);
  assert.match(agents, /ask for clarification/i);
  assert.match(agents, /phone and desktop/i);
  assert.match(read("README.md"), /AGENTS\.md/);
});

test("asset version is consistent across index.html and module imports", () => {
  // GitHub Pages caches aggressively; a new index.html with a cached old
  // module (or vice versa) breaks the site. Every asset reference carries
  // the same ?v= version, bumped together on each front-end change.
  const versions = new Set();
  const collect = (text) => {
    for (const match of text.matchAll(/\?v=(\d+)/g)) versions.add(match[1]);
  };
  collect(read("index.html"));
  collect(read("graph.html"));
  for (const relPath of walk(join(root, "src")).filter((f) => f.endsWith(".js"))) {
    collect(read(relPath));
  }
  assert.equal(versions.size, 1, `mixed asset versions: ${[...versions]}`);
});

test("place markers carry no count number", () => {
  assert.doesNotMatch(read("src/main.js"), /place-cluster-counts/);
});

test("double click is manual: city details, zoom elsewhere", () => {
  const main = read("src/main.js");
  assert.match(main, /doubleClickZoom: false/);
  // Pointer events on the whole map container, not MapLibre click
  // events: the library suppresses clicks after 3px of movement
  // and misses clicks landing on the popup over the marker.
  assert.match(main, /addEventListener\("pointerup"/);
  assert.match(main, /addEventListener\("dblclick"/);
  assert.doesNotMatch(main, /map\.on\("(click|dblclick)"/);
  assert.match(main, /openPlaceDetails\(place\)/);
});
