import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chainLine, verifyLines, sha256 } from "../collector/chain.mjs";

const LOG = readFileSync(new URL("../data/forecast-log.jsonl", import.meta.url), "utf8");
const oldLines = LOG.split("\n").filter(Boolean);
const rec = (i) => ({ recordedAt: `2026-12-06T13:17:0${i}.000Z`, place: `p${i}`, engine: "0.1.1", power: { tier: "low", confidence: 0.9, gated: false } });

function appendN(lines, n) {
  const out = [...lines];
  for (let i = 0; i < n; i++) out.push(chainLine(rec(i), out.at(-1) ?? null));
  return out;
}
const text = (lines) => lines.join("\n") + "\n";

test("the committed log verifies (records before the chain are not covered)", () => {
  const r = verifyLines(LOG);
  assert.equal(r.ok, true, r.errors.join("; "));
});

test("new records chain onto the existing log without changing old lines", () => {
  const lines = appendN(oldLines, 3);
  assert.deepEqual(lines.slice(0, oldLines.length), oldLines);
  const first = JSON.parse(lines[oldLines.length]);
  assert.equal(first.prev_hash, sha256(oldLines.at(-1)));
  const r = verifyLines(text(lines));
  assert.equal(r.ok, true, r.errors.join("; "));
  assert.equal(r.hashed, 3);
  assert.equal(r.unhashed, oldLines.length);
});

test("a chain can start on an empty log", () => {
  const r = verifyLines(text(appendN([], 2)));
  assert.equal(r.ok, true, r.errors.join("; "));
});

test("edits, deletions, insertions and reordering are detected", () => {
  const lines = appendN(oldLines, 4);
  const n = oldLines.length;
  const edited = [...lines];
  edited[n + 1] = edited[n + 1].replace('"tier":"low"', '"tier":"high"');
  assert.equal(verifyLines(text(edited)).ok, false);

  const deleted = lines.filter((_, i) => i !== n + 1);
  assert.equal(verifyLines(text(deleted)).ok, false);

  const inserted = [...lines.slice(0, n + 2), JSON.stringify(rec(9)), ...lines.slice(n + 2)];
  assert.equal(verifyLines(text(inserted)).ok, false);

  const swapped = [...lines];
  [swapped[n + 1], swapped[n + 2]] = [swapped[n + 2], swapped[n + 1]];
  assert.equal(verifyLines(text(swapped)).ok, false);

  const oldEdited = [...lines];
  const last = JSON.parse(oldEdited[n - 1]);
  last.recordedAt = "2000-01-01T00:00:00.000Z";
  oldEdited[n - 1] = JSON.stringify(last);
  assert.notEqual(oldEdited[n - 1], lines[n - 1]);
  assert.equal(verifyLines(text(oldEdited)).ok, false, "editing the last pre-chain line breaks the first link");
});
