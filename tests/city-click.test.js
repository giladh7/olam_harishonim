import { test } from "node:test";
import assert from "node:assert/strict";
import { nextCityClick, createCityClickTracker } from "../src/ui/city-click.js";

test("first city click schedules the window sages list", () => {
  const result = nextCityClick(null, "place_pumbedita", 1000, 350);
  assert.equal(result.action, "schedule");
  assert.deepEqual(result.pending, { placeId: "place_pumbedita", atMs: 1000 });
});

test("second click on the same city in time opens city details", () => {
  const first = nextCityClick(null, "place_pumbedita", 1000, 350);
  const second = nextCityClick(first.pending, "place_pumbedita", 1250, 350);
  assert.equal(second.action, "details");
  assert.equal(second.pending, null);
});

test("slow second click is a fresh single click, not details", () => {
  const first = nextCityClick(null, "place_pumbedita", 1000, 350);
  const second = nextCityClick(first.pending, "place_pumbedita", 1400, 350);
  assert.equal(second.action, "schedule");
  assert.equal(second.pending.atMs, 1400);
});

test("click on a different city starts a fresh wait for that city", () => {
  const first = nextCityClick(null, "place_pumbedita", 1000, 350);
  const second = nextCityClick(first.pending, "place_sura-mata-mehasia", 1100, 350);
  assert.equal(second.action, "schedule");
  assert.equal(second.pending.placeId, "place_sura-mata-mehasia");
});

test("second tap after the sages list opened still opens details", () => {
  const first = nextCityClick(null, "place_pumbedita", 1000, 600);
  const pending = { ...first.pending, detailsUntilMs: 4100 };
  const second = nextCityClick(pending, "place_pumbedita", 3000, 600);
  assert.equal(second.action, "details");
  const tooLate = nextCityClick(pending, "place_pumbedita", 5000, 600);
  assert.equal(tooLate.action, "schedule");
});


// Faithful desktop event sequences through the tracker, with fake
// timers: the browser fires click, click, dblclick for one double
// click, and the sages popup can swallow clicks entirely.
function fakeTracker() {
  let now = 0;
  let timer = null;
  const events = [];
  const tracker = createCityClickTracker({
    delayMs: 600, graceMs: 2500, dedupeMs: 900,
    nowFn: () => now,
    setTimeoutFn: (fn, ms) => { timer = { fn, at: now + ms }; return 1; },
    clearTimeoutFn: () => { timer = null; },
    onSages: (placeId) => events.push(["sages", placeId]),
    onDetails: (placeId) => events.push(["details", placeId]),
  });
  return {
    tracker, events,
    advance(ms) {
      now += ms;
      if (timer && now >= timer.at) { const fn = timer.fn; timer = null; fn(); }
    },
  };
}

test("click, click, dblclick opens details exactly once, no sages list", () => {
  const { tracker, events, advance } = fakeTracker();
  tracker.click("place_pumbedita");
  advance(220);
  tracker.click("place_pumbedita");
  tracker.doubleClick("place_pumbedita");
  advance(2000);
  assert.deepEqual(events, [["details", "place_pumbedita"]]);
});

test("single click opens the sages list after the delay", () => {
  const { tracker, events, advance } = fakeTracker();
  tracker.click("place_pumbedita");
  advance(599);
  assert.deepEqual(events, []);
  advance(1);
  assert.deepEqual(events, [["sages", "place_pumbedita"]]);
});

test("click after the sages list opened still opens details in the grace", () => {
  const { tracker, events, advance } = fakeTracker();
  tracker.click("place_pumbedita");
  advance(600);
  advance(1500);
  tracker.click("place_pumbedita");
  assert.deepEqual(events,
    [["sages", "place_pumbedita"], ["details", "place_pumbedita"]]);
});

test("dblclick alone opens details when clicks were swallowed", () => {
  const { tracker, events } = fakeTracker();
  tracker.doubleClick("place_sura-mata-mehasia");
  assert.deepEqual(events, [["details", "place_sura-mata-mehasia"]]);
});

test("double click on a different city is not deduplicated", () => {
  const { tracker, events, advance } = fakeTracker();
  tracker.doubleClick("place_pumbedita");
  advance(300);
  tracker.doubleClick("place_sura-mata-mehasia");
  assert.deepEqual(events, [["details", "place_pumbedita"],
    ["details", "place_sura-mata-mehasia"]]);
});

test("cancel drops a pending single click", () => {
  const { tracker, events, advance } = fakeTracker();
  tracker.click("place_pumbedita");
  tracker.cancel();
  advance(2000);
  assert.deepEqual(events, []);
});
