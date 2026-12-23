import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseMapHit } from "../src/ui/hit-test.js";

const radii = { sageHitRadius: 10, placeHitRadius: 18 };

test("click on the sage marker center selects the sage", () => {
  assert.equal(chooseMapHit(
    { sageDistance: 2, placeDistance: 2, labelHit: false }, radii), "sage");
});

test("click on the place ring around the sage selects the place", () => {
  assert.equal(chooseMapHit(
    { sageDistance: 14, placeDistance: 14, labelHit: false }, radii), "place");
});

test("click on the place label selects the place", () => {
  assert.equal(chooseMapHit(
    { sageDistance: 30, placeDistance: 30, labelHit: true }, radii), "place");
});

test("place without an active sage is clickable across its hit area", () => {
  assert.equal(chooseMapHit(
    { sageDistance: null, placeDistance: 12, labelHit: false }, radii), "place");
});

test("click far from every marker selects nothing", () => {
  assert.equal(chooseMapHit(
    { sageDistance: 40, placeDistance: 40, labelHit: false }, radii), null);
});
