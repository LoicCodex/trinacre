import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY, YEAR, compound, futureValue, groupByDay, layerRadii, measuredApy, median, perSecond, realYield, rewardsFromRates } from "../site/math.js";

const close = (a, b, margin = 1e-9) => assert.ok(Math.abs(a - b) < margin, `${a} is not close to ${b}`);

test("compound interest beats simple addition", () => {
  close(compound(.01, 12), .12682503, 1e-8);
  close(futureValue(100, .05, 2), 110.25);
});

test("the real yield takes inflation out", () => close(realYield(.05, .05), 0));

test("an amount earns exactly its yield in a year", () => {
  close(futureValue(100, .05, 1) - 100, 5);
  close(100 * Math.exp((perSecond(100, .05) * YEAR) / 100), 105, 1e-9);
});

test("the median ignores extremes", () => {
  assert.equal(median([3, 1, 900]), 3);
  assert.equal(median([4, 1, 2, 3]), 2.5);
});

test("a token's yield is found from its value", () => {
  const points = Array.from({ length: 31 }, (_, i) => [i * DAY, 1.2 * 1.04 ** ((i * DAY) / YEAR)]);
  close(measuredApy(points), .04);
  assert.equal(measuredApy([[0, 1]]), null);
});

test("a token's rewards come from its value, and those of the same day add up", () => {
  const rewards = rewardsFromRates(10, [[0, 1], [DAY, 1.1], [DAY + 60, 1.2]]);
  const [only, ...rest] = groupByDay(rewards);
  close(only.amount, 2);
  assert.equal(only.date, DAY + 60);
  assert.equal(rest.length, 0);
});

test("layers go from the core to the surface, the biggest reward being the thickest", () => {
  const radii = layerRadii([{ amount: 1 }, { amount: 4 }], .4);
  close(radii[0], .4);
  close(radii[1], .6);
  close(radii[2], 1);
});
