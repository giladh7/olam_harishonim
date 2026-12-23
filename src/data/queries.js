// Data layer: pure queries over normalized domain objects.
// No DOM, no MapLibre, no fetching — same inputs, same outputs.

// Tenures overlapping a year window [windowStart, windowEnd], restricted to
// the selected period groups, in generation order. A tenure counts when
// any part of it falls inside the window.
export function tenuresInWindow(tenures, windowStart, windowEnd, groupIds) {
  const selected = groupIds instanceof Set ? groupIds : new Set(groupIds);
  return tenures
    .filter((tenure) =>
      tenure.startYear <= windowEnd && tenure.endYear >= windowStart
      && selected.has(tenure.groupId))
    .sort((a, b) => a.generationOrder - b.generationOrder);
}

// Tenures active in a single year: a one-year window.
export function activeTenures(tenures, year, groupIds) {
  return tenuresInWindow(tenures, year, year, groupIds);
}

export function indexById(items) {
  return new Map(items.map((item) => [item.id, item]));
}
