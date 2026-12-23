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

// Stateful tracker around nextCityClick, owning the wait timer.
// The browser reports a desktop double click as click, click,
// dblclick; both the second click and the dblclick mean "details",
// so repeats for the same city inside dedupeMs are ignored. A
// dblclick that arrives without usable clicks (for example when
// the sages popup covered the marker) still opens the details.
export function createCityClickTracker({
  delayMs, graceMs, dedupeMs, onSages, onDetails,
  nowFn = () => performance.now(),
  setTimeoutFn = (fn, ms) => setTimeout(fn, ms),
  clearTimeoutFn = (id) => clearTimeout(id),
}) {
  let pending = null;
  let timer = null;
  let lastDetails = null;
  const clearTimer = () => {
    if (timer !== null) clearTimeoutFn(timer);
    timer = null;
  };
  const openDetails = (placeId) => {
    const now = nowFn();
    if (lastDetails && lastDetails.placeId === placeId
        && now - lastDetails.atMs < dedupeMs) {
      return "ignored";
    }
    clearTimer();
    pending = null;
    lastDetails = { placeId, atMs: now };
    onDetails(placeId);
    return "details";
  };
  return {
    click(placeId) {
      const now = nowFn();
      if (lastDetails && lastDetails.placeId === placeId
          && now - lastDetails.atMs < dedupeMs) {
        return "ignored";
      }
      const decision = nextCityClick(pending, placeId, now, delayMs);
      clearTimer();
      pending = decision.pending;
      if (decision.action === "details") return openDetails(placeId);
      timer = setTimeoutFn(() => {
        timer = null;
        // Keep the pending city briefly after the list opens: a
        // slower second click on the same city still opens the
        // details instead of restarting the single click.
        if (pending?.placeId === placeId) {
          pending = { ...pending, detailsUntilMs: nowFn() + graceMs };
        }
        onSages(placeId);
      }, delayMs);
      return "schedule";
    },
    doubleClick(placeId) {
      return openDetails(placeId);
    },
    cancel() {
      clearTimer();
      pending = null;
    },
  };
}
