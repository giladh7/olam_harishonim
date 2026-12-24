// Rishonim preparation scaffold: the candidate list under data/ is
// unapproved working data (see docs/rishonim-preparation.md). These
// tests pin its shape and, just as importantly, that it stays out of
// the live app: no loading code, no presentation code, and no change
// to the live links or periods.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

function read(relPath) {
  return readFileSync(join(root, relPath), "utf8");
}

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [relative(root, path)];
  });
}

const candidates = JSON.parse(read("data/rishonim-candidates.json"));

const REQUIRED_FIELDS = [
  "name_he", "name_latin", "birth_year", "death_year", "floruit",
  "places", "beit_midrash", "teachers", "students", "works",
  "source", "source_url",
  "confidence_identity", "confidence_years", "confidence_place",
  "fit", "notes", "region", "region_slug",
];

// Fields every row must actually fill in; the rest may stay empty
// when the research found nothing (a documented gap beats a guess).
const NON_EMPTY_FIELDS = [
  "name_he", "name_latin", "places", "source", "source_url",
  "confidence_identity", "confidence_years", "confidence_place",
  "fit", "region", "region_slug",
];

test("rishonim candidates: 486 rows with the required fields", () => {
  assert.ok(Array.isArray(candidates), "candidate file must be a JSON array");
  assert.equal(candidates.length, 486);
  for (const [index, row] of candidates.entries()) {
    for (const field of REQUIRED_FIELDS) {
      assert.ok(field in row, `row ${index} is missing field ${field}`);
      assert.equal(typeof row[field], "string",
        `row ${index} field ${field} must be a string`);
    }
    for (const field of NON_EMPTY_FIELDS) {
      assert.notEqual(row[field].trim(), "",
        `row ${index} field ${field} must not be empty`);
    }
  }
});

test("rishonim candidates: every row carries a source URL", () => {
  for (const [index, row] of candidates.entries()) {
    assert.match(row.source_url, /^https?:\/\/\S+$/,
      `row ${index} (${row.name_latin}) has no usable source_url`);
  }
});

test("rishonim candidates: region counts match the preparation summary", () => {
  const counts = {};
  for (const row of candidates) {
    counts[row.region_slug] = (counts[row.region_slug] ?? 0) + 1;
  }
  assert.deepEqual(counts, {
    "spain-provence": 95,
    "france-ashkenaz": 141,
    "italy-byzantium-ey": 139,
    "east-egypt-maghreb-yemen": 111,
  });
});

test("rishonim preparation does not change the live links or periods", () => {
  const graph = JSON.parse(read("data/graph.json"));
  assert.equal(graph.nodes.length, 308, "live link count must stay 308");
  assert.equal(graph.periods.length, 7, "live period count must stay 7");
  assert.deepEqual(graph.periods.map((p) => p.id), [
    "period_01", "period_02", "period_03", "period_04",
    "period_05", "period_06", "period_07",
  ]);
  const periodRows = read("data/periods.csv").trim().split(/\r?\n/);
  assert.equal(periodRows.length, 8, "periods.csv: header plus 7 periods");
});

test("rishonim candidates feed only the simulation, never the live pages", () => {
  // The separate simulation page may load the unapproved candidate
  // list through the data layer; the live map and graph must not.
  const allowed = new Set(["src/data/load.js", "src/data/rishonim.js", "src/data/rishonim-load.js"]);
  const codeFiles = [
    ...walk(join(root, "src")),
    "index.html",
    "graph.html",
  ];
  for (const relPath of codeFiles) {
    if (allowed.has(relPath)) continue;
    assert.ok(!read(relPath).includes("rishonim-candidates"),
      `${relPath} must not reference the unapproved candidate list`);
  }
  assert.doesNotMatch(read("src/main.js"), /rishonim/);
  assert.doesNotMatch(read("src/graph.js"), /rishonim/);
});
