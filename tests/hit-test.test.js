import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseMapHit } from "../src/ui/hit-test.js";

const radii = { sageHitRadius: 9, placeHitRadius: 15, polityHitRadius: 14 };
const none = {
  clusterDistance: null, placeDistance: null,
  labelHit: false, polityDistance: null,
};

test("click on the place marker center selects the sages", () => {
  assert.equal(chooseMapHit(
    { ...none, clusterDistance: 2, placeDistance: 2 }, radii), "sages");
});

test("click on the invisible ring around the marker selects the place", () => {
  assert.equal(chooseMapHit(
    { ...none, clusterDistance: 12, placeDistance: 12 }, radii), "place");
});

test("click on the place label selects the place over a polity dot", () => {
  assert.equal(chooseMapHit(
    { ...none, placeDistance: 30, labelHit: true, polityDistance: 3 },
    radii), "place");
});

test("place without active sages is clickable across its hit area", () => {
  assert.equal(chooseMapHit(
    { ...none, placeDistance: 12 }, radii), "place");
});

test("polity dot is selected only when no sage or place was hit", () => {
  assert.equal(chooseMapHit(
    { ...none, clusterDistance: 40, placeDistance: 40, polityDistance: 5 },
    radii), "polity");
  assert.equal(chooseMapHit(
    { ...none, clusterDistance: 5, polityDistance: 5 }, radii), "sages");
});

test("polity name label opens the polity, below sages and place", () => {
  assert.equal(chooseMapHit(
    { ...none, clusterDistance: 40, placeDistance: 40,
      polityLabelHit: true }, radii), "polity");
  assert.equal(chooseMapHit(
    { ...none, clusterDistance: 5, polityLabelHit: true }, radii), "sages");
  assert.equal(chooseMapHit(
    { ...none, placeDistance: 12, polityLabelHit: true }, radii), "place");
});

test("click far from every marker selects nothing", () => {
  assert.equal(chooseMapHit(
    { ...none, clusterDistance: 40, placeDistance: 40, polityDistance: 40 },
    radii), null);
});
