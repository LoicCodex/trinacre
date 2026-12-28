import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { FR } from "../site/language.js";

const read = (name) => readFile(new URL(`../site/${name}`, import.meta.url), "utf8");

test("every sentence of the site has its French version, with the same {values}", async () => {
  const [html, app] = [await read("index.html"), await read("app.js")];
  const sentences = new Set([
    html.match(/<title>(.+)<\/title>/)[1],
    ...[...html.matchAll(/data-t(?: [^>]*)?>([^<]+)</g)].map((m) => m[1]),
    ...[...html.matchAll(/<[^>]+data-t="([^"]+)"[^>]*>/g)].flatMap(([tag, names]) =>
      names.split(" ").map((name) => tag.match(new RegExp(` ${name}="([^"]+)"`))[1])),
    ...[...app.matchAll(/\bt\("([^"]+)"/g)].map((m) => m[1]),
  ]);
  assert.ok(sentences.size > 60);
  for (const sentence of sentences) {
    assert.ok(FR[sentence], `No translation: ${sentence}`);
    const values = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
    assert.deepEqual(values(FR[sentence]), values(sentence));
  }
  for (const sentence of Object.keys(FR)) assert.ok(sentences.has(sentence), `Useless: ${sentence}`);
});
