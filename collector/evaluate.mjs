// Scores recorded forecasts against observed outcomes, exactly as written in
// docs/PREREGISTRATION.md. Run: node collector/evaluate.mjs
//
// Inputs
//   data/forecast-log.jsonl  — written by collect.mjs (one line per place per day)
//   data/outcomes.csv        — filled in by hand from utility post-event reports
//                              and pilot participants' answers:
//                              date,place,outage,source
//                              2026-12-10,altadena,1,SCE PSPS post-event report
//
// A forecast recorded on day D counts as a HIT if an outage is recorded for the
// same place on day D, D+1 or D+2 (the 72-hour horizon).

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOG = join(ROOT, "data", "forecast-log.jsonl");
const OUT = join(ROOT, "data", "outcomes.csv");
const MIN_EVENTS = 10; // pre-registered: no verdict on fewer outage days than this

if (!existsSync(LOG)) { console.log("No forecasts recorded yet (data/forecast-log.jsonl missing)."); process.exit(0); }
const recs = readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));

const outages = new Set();
if (existsSync(OUT)) {
  const rows = readFileSync(OUT, "utf8").trim().split("\n").slice(1);
  for (const r of rows) {
    const [date, place, outage] = r.split(",");
    if (outage?.trim() === "1") outages.add(`${place.trim()}|${date.trim()}`);
  }
}

const day = (iso, plus = 0) => new Date(Date.parse(iso.slice(0, 10) + "T12:00:00Z") + plus * 864e5).toISOString().slice(0, 10);
const hit = (r) => [0, 1, 2].some((k) => outages.has(`${r.place}|${day(r.recordedAt, k)}`));

// One forecast per place per day (keep the first of the day).
const seen = new Set();
const daily = recs.filter((r) => { const k = r.place + "|" + day(r.recordedAt); if (seen.has(k)) return false; seen.add(k); return true; });

const groups = { low: [], elevated: [], high: [], uncertain: [] };
for (const r of daily) groups[r.power.gated ? "uncertain" : r.power.tier].push(hit(r));

const pct = (a) => (a.length ? ((100 * a.filter(Boolean).length) / a.length).toFixed(1) + "%" : "—");
console.log(`Forecast-days: ${daily.length}   outage-days recorded: ${outages.size}`);
console.log("Power tier      n     outage within 72h");
for (const [k, v] of Object.entries(groups)) console.log(`${k.padEnd(12)} ${String(v.length).padStart(4)}     ${pct(v)}`);

const rate = (a) => (a.length ? a.filter(Boolean).length / a.length : null);
const [lo, el, hi] = [rate(groups.low), rate(groups.elevated), rate(groups.high)];
if (outages.size < MIN_EVENTS) {
  console.log(`\nVerdict: NOT YET. Fewer than ${MIN_EVENTS} outage-days recorded; the pre-registration forbids a verdict.`);
} else {
  const ordered = lo != null && el != null && hi != null && lo < el && el < hi;
  const lowOk = lo != null && lo <= 0.05;
  console.log(`\nOrdering low < elevated < high: ${ordered ? "PASS" : "FAIL"}`);
  console.log(`Low-tier outage rate ≤ 5%:      ${lowOk ? "PASS" : "FAIL"}`);
  console.log(ordered && lowOk ? "Verdict: tiers may be published with these observed rates." : "Verdict: REJECTED. Keep tiers unnumbered and revise thresholds as a NEW pre-registered version.");
}
