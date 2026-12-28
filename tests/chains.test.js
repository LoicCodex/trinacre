import assert from "node:assert/strict";
import { test } from "node:test";
import { TOKENS, recognize } from "../site/catalog.js";
import { decodeResults, encodeCalls, withoutGap } from "../site/chains.js";
import { addPoints } from "../measure.js";

test("an address is recognized by its shape", () => {
  assert.equal(recognize("0x" + "a".repeat(40)), "ethereum");
  assert.equal(recognize("EQC98_qAmNEptUtPc7W6xdHh_ZHrBUFpw5Ft_IzNU20QAJav"), "ton");
  assert.equal(recognize("0:" + "f".repeat(64)), "ton");
  assert.equal(recognize("J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn"), "solana");
  for (const wrong of ["", "hello", "0x123", "0".repeat(44)]) assert.equal(recognize(wrong), undefined);
});

test("questions to Multicall are made of whole words", () => {
  const text = encodeCalls([TOKENS.stETH.rate, TOKENS.rETH.rate]);
  assert.ok(text.startsWith("0x82ad56cb"));
  assert.equal((text.length - 10) % 64, 0);
});

test("Multicall's answer gives one number per question, or null if it failed", () => {
  const word = (n) => BigInt(n).toString(16).padStart(64, "0");
  const answer = "0x" + [32, 2, 64, 192, 1, 64, 32, 777, 0, 64, 0].map(word).join("");
  assert.deepEqual(decodeResults(answer), [777, null]);
});

test("a history with a gap stops at the gap", () => {
  assert.deepEqual(withoutGap({ 7: [1, 9], 9: [1, 9], 10: [1, 9] }, 10), [9, 10]);
  assert.deepEqual(withoutGap({ 8: [1, 9], 9: [0, 0] }, 10), [8, 9]); // the last one may still be on its way
  assert.deepEqual(withoutGap({}, 10), []);
});

test("a figure already known is not added twice, and the old ones go away", () => {
  const now = Math.floor(Date.now() / 1000);
  assert.deepEqual(addPoints([[now - 40 * 86400, 1], [now - 100, 2]], [[now - 90, 3], [now + 500, 4]], 60), [[now - 100, 2], [now + 500, 4]]);
});
