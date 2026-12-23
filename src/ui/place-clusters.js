// Pure aggregation of active sages by place for the map markers.
//
// Dozens of active sages can share one place point (for example 42 in
// the generic Galilee point in the 150-250 window). Drawing one circle
// per sage stacks them all on the same pixel, so the map draws one
// marker per place instead, with the active count on it. Clicking the
// marker center opens the single sage, or a short picker when several
// sages are active at the place.
export function aggregateActivePlaces(tenures) {
  const byPlace = new Map();
  for (const tenure of tenures) {
    if (!byPlace.has(tenure.placeId)) byPlace.set(tenure.placeId, []);
    byPlace.get(tenure.placeId).push(tenure);
  }
  return [...byPlace.entries()].map(([placeId, sages]) => {
    const sorted = [...sages].sort((a, b) =>
      a.placementStartYear - b.placementStartYear
      || a.placementEndYear - b.placementEndYear
      || a.nameHe.localeCompare(b.nameHe));
    // Marker color: the period group with the most active sages here;
    // ties go to the group of the latest sage, so the color follows
    // the window as it moves forward.
    const counts = new Map();
    for (const sage of sorted) {
      counts.set(sage.groupId, (counts.get(sage.groupId) || 0) + 1);
    }
    let groupId = sorted[sorted.length - 1].groupId;
    let best = 0;
    for (const sage of sorted) {
      if (counts.get(sage.groupId) >= best) {
        best = counts.get(sage.groupId);
        groupId = sage.groupId;
      }
    }
    return {
      placeId,
      coordinates: sorted[0].coordinates,
      count: sorted.length,
      groupId,
      sages: sorted,
    };
  }).sort((a, b) => b.count - a.count);
}
