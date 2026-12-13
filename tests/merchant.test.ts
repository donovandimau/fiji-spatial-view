import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the optional journal destination carries no user or workspace data", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const tags = html.match(/<a [^>]*class="merchant-journal"[^>]*>/g);
  assert.deepEqual(tags, [
    '<a class="merchant-journal" href="https://tap.dimau-fintech.com/soundbox#journal=spatial" target="_blank" rel="noopener noreferrer">',
  ]);
});
