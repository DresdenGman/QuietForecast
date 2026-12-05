// Scores recorded forecasts against observed outcomes, exactly as written in
// docs/PREREGISTRATION.md (including its dated Amendments). Run: node collector/evaluate.mjs
//
// Inputs
//   data/forecast-log.jsonl  — written by collect.mjs (one line per place per run)
//   data/outcomes.csv        — filled in by hand from utility post-event reports
//                              and pilot participants' answers:
//                              date,place,outage,start,source
//                              2026-12-10,altadena,1,2026-12-10T14:05-08:00,SCE PSPS post-event report
//
// Days are Pacific calendar days (America/Los_Angeles). The counting record for a
// place-day is the first record of that Pacific day. It is a HIT if an outage for
// the same place on day D, D+1 or D+2 began after the record was made.
// Each engine version is scored separately.

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseOutcomes, score } from "./scoring.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOG = join(ROOT, "data", "forecast-log.jsonl");
const OUT = join(ROOT, "data", "outcomes.csv");
const MIN_EVENTS = 10; // pre-registered: no verdict on fewer outage days than this

if (!existsSync(LOG)) { console.log("No forecasts recorded yet (data/forecast-log.jsonl missing)."); process.exit(0); }
const recs = readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
const outages = existsSync(OUT) ? parseOutcomes(readFileSync(OUT, "utf8")) : [];

const pct = (a) => (a.length ? ((100 * a.filter(Boolean).length) / a.length).toFixed(1) + "%" : "—");
const rate = (a) => (a.length ? a.filter(Boolean).length / a.length : null);

for (const engine of [...new Set(recs.map((r) => r.engine))]) {
  const s = score(recs.filter((r) => r.engine === engine), outages);
  console.log(`\n=== Engine ${engine} ===`);
  console.log(`Forecast-days: ${s.daily.length}   outage-days recorded: ${s.outageDays}   outage-days inside a scored window: ${s.events}`);
  if (s.sameDayNoStart) console.log(`Note: ${s.sameDayNoStart} same-day outage(s) without a start time could not be counted (fill in "start").`);
  console.log("Power tier      n     outage within 72h");
  for (const [k, v] of Object.entries(s.groups)) console.log(`${k.padEnd(12)} ${String(v.length).padStart(4)}     ${pct(v)}`);

  const [lo, el, hi] = [rate(s.groups.low), rate(s.groups.elevated), rate(s.groups.high)];
  if (s.events < MIN_EVENTS) {
    console.log(`\nVerdict: NOT YET. Fewer than ${MIN_EVENTS} outage-days fall inside scored windows; the pre-registration forbids a verdict.`);
  } else {
    const ordered = lo != null && el != null && hi != null && lo < el && el < hi;
    const lowOk = lo != null && lo <= 0.05;
    console.log(`\nOrdering low < elevated < high: ${ordered ? "PASS" : "FAIL"}`);
    console.log(`Low-tier outage rate ≤ 5%:      ${lowOk ? "PASS" : "FAIL"}`);
    console.log(ordered && lowOk ? "Verdict: tiers may be published with these observed rates." : "Verdict: REJECTED. Keep tiers unnumbered and revise thresholds as a NEW pre-registered version.");
  }
}
