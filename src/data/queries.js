// Data layer: pure queries over normalized domain objects.
// No DOM, no MapLibre, no fetching — same inputs, same outputs.

// Tenures overlapping a year window [windowStart, windowEnd], restricted to
// the selected period groups, in generation order. A tenure counts when
// any part of it falls inside the window.
export function tenuresInWindow(tenures, windowStart, windowEnd, groupIds) {
  const selected = groupIds instanceof Set ? groupIds : new Set(groupIds);
  return tenures
    .filter((tenure) =>
      (tenure.placementStartYear ?? tenure.startYear) <= windowEnd
      && (tenure.placementEndYear ?? tenure.endYear) >= windowStart
      && selected.has(tenure.groupId))
    .sort((a, b) => a.generationOrder - b.generationOrder);
}

// Tenures active in a single year: a one-year window.
export function activeTenures(tenures, year, groupIds) {
  return tenuresInWindow(tenures, year, year, groupIds);
}

// Search text normalization: ignore quote marks and extra spaces, so a
// name typed with or without gershayim still matches.
export function normalizeSearchText(text) {
  return String(text || "").replace(/[\u05F3\u05F4"'`]/g, "").replace(/\s+/g, " ").trim();
}

// Sage and city search over the parsed dataset. Exact and prefix matches
// rank before substring matches; sages keep generation order within a
// rank, so duplicates stay distinguishable by place and years in the UI.
export function searchDataset(dataset, query, maxResults = 8) {
  const q = normalizeSearchText(query);
  if (!q) return [];
  const rank = (nameHe) => {
    const name = normalizeSearchText(nameHe);
    if (name === q) return 0;
    if (name.startsWith(q)) return 1;
    if (name.includes(q)) return 2;
    return -1;
  };
  const sages = dataset.tenures
    .map((tenure) => ({ kind: "sage", tenure, rank: rank(tenure.nameHe) }))
    .filter((result) => result.rank >= 0)
    .sort((a, b) => a.rank - b.rank
      || a.tenure.generationOrder - b.tenure.generationOrder);
  const cities = Object.values(dataset.cities)
    .map((city) => ({ kind: "city", city, rank: rank(city.nameHe) }))
    .filter((result) => result.rank >= 0)
    .sort((a, b) => a.rank - b.rank);
  return [...sages, ...cities]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, maxResults)
    .map(({ rank: _rank, ...result }) => result);
}

// Sages of one city active in the selected year window, in
// chronological order: the single-click city list. The full
// all-generations list stays inside the city details card.
export function citySagesInWindow(tenures, placeId, windowStart, windowEnd, groupIds) {
  return tenuresInWindow(tenures, windowStart, windowEnd, groupIds)
    .filter((tenure) => tenure.placeId === placeId)
    .sort((a, b) => (a.placementStartYear ?? a.startYear) - (b.placementStartYear ?? b.startYear)
      || a.generationOrder - b.generationOrder);
}

// Every sage of one city, in chronological order, for the city card.
export function citySages(tenures, placeId) {
  return tenures
    .filter((tenure) => tenure.placeId === placeId)
    .sort((a, b) => (a.placementStartYear ?? a.startYear) - (b.placementStartYear ?? b.startYear)
      || a.generationOrder - b.generationOrder);
}

// The schematic polity era covering a year, or null outside the data.
// The map asks for the window start year, so the territories match the
// first year of the selected window.
export function politiesForYear(polities, year) {
  return polities?.eras.find(
    (era) => year >= era.startYear && year <= era.endYear) || null;
}

export function indexById(items) {
  return new Map(items.map((item) => [item.id, item]));
}

// Deep-link resolution: a sage is addressed by its readable slug; the
// legacy person_XX_YYY id and the raw tenure id keep working forever.
export function resolveSage(tenures, key) {
  if (!key) return null;
  return tenures.find((t) => t.slug === key || t.personId === key
    || t.id === key) || null;
}

// Places already have readable ids (place_pumbedita); the bare slug
// (pumbedita) resolves too.
export function resolvePlaceId(dataset, key) {
  if (!key) return null;
  if (dataset.cities[key]) return key;
  const withPrefix = `place_${key}`;
  return dataset.cities[withPrefix] ? withPrefix : null;
}
