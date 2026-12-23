// Pure single/double city-click decision.
//
// One click on a city shows its sages in the selected year window;
// a second click on the same city within the double-click window
// opens the full city details instead. The caller owns the timer:
// on "schedule" it waits, on "details" it cancels the wait. A click
// on a different city starts a fresh wait for that city.
export function nextCityClick(previous, placeId, nowMs, delayMs) {
  // detailsUntilMs extends the window after the sages list has
  // opened, so a slower second tap on the same city still counts
  // as the double click instead of starting over.
  if (previous && previous.placeId === placeId
      && (nowMs - previous.atMs <= delayMs
        || (previous.detailsUntilMs != null
          && nowMs <= previous.detailsUntilMs))) {
    return { action: "details", pending: null };
  }
  return { action: "schedule", pending: { placeId, atMs: nowMs } };
}
