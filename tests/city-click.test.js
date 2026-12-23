import { test } from "node:test";
import assert from "node:assert/strict";
import { nextCityClick } from "../src/ui/city-click.js";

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
