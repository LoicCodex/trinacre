import assert from "node:assert/strict";
import { test } from "node:test";

test("notes written by the first version, under French names, are moved without losing anything", async () => {
  const notes = new Map(Object.entries({
    adresses: '[{"reseau":"ton","adresse":"EQabc"}]', "recompenses:EQabc": '{"7":[1,9]}', prive: "true", langue: "fr", theme: "dark",
  }));
  globalThis.localStorage = {
    getItem: (key) => notes.get(key) ?? null, setItem: (key, value) => notes.set(key, value), removeItem: (key) => notes.delete(key),
  };
  const { forget, recall } = await import("../site/storage.js");
  assert.deepEqual(recall("addresses"), [{ chain: "ton", address: "EQabc" }]);
  assert.deepEqual(recall("rewards:EQabc"), { 7: [1, 9] });
  assert.equal(recall("private"), true);
  assert.equal(recall("language"), "fr");
  for (const old of ["adresses", "recompenses:EQabc", "prive"]) assert.ok(!notes.has(old), old);
  assert.equal(notes.get("langue"), "fr"); // these two belong to Stakelith
  assert.equal(notes.get("theme"), "dark");
  forget("addresses");
  assert.equal(recall("addresses"), null);
});
