// Pure single/double city-click decision.
//
// One click on a city shows its sages in the selected year window;
// a second click on the same city within the double-click window
// opens the full city details instead. The caller owns the timer:
// on "schedule" it waits, on "details" it cancels the wait. A click
// on a different city starts a fresh wait for that city.
export function nextCityClick(previous, placeId, nowMs, delayMs) {
  if (previous && previous.placeId === placeId
      && nowMs - previous.atMs <= delayMs) {
    return { action: "details", pending: null };
  }
  return { action: "schedule", pending: { placeId, atMs: nowMs } };
}
