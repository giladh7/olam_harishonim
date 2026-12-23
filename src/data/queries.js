// Data layer: pure queries over normalized domain objects.
// No DOM, no MapLibre, no fetching — same inputs, same outputs.

export function activeTenures(tenures, year, periodIds) {
  const selected = periodIds instanceof Set ? periodIds : new Set(periodIds);
  return tenures
    .filter((tenure) =>
      tenure.startYear <= year && tenure.endYear >= year
      && selected.has(tenure.periodId))
    .sort((a, b) => a.generationOrder - b.generationOrder);
}

export function indexById(items) {
  return new Map(items.map((item) => [item.id, item]));
}
