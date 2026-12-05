// Daily collector: records what QuietForecast WOULD have said for each pilot
// place. The first record of each Pacific day is what the pre-registered
// evaluation (docs/PREREGISTRATION.md) scores for that day.
//
// Usage: node collector/collect.mjs            (appends to data/forecast-log.jsonl)
//        node collector/collect.mjs --dry-run  (prints, writes nothing)
//        node collector/collect.mjs --force    (record even if today is already recorded)
//
// Idempotent: a place that already has a record for the current Pacific day is
// skipped, so extra or repeated runs do not change which record counts.
// New records are hash-chained (collector/chain.mjs); existing lines are never rewritten.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assess } from "../src/risk.js";
import { buildBriefing } from "../src/briefing.js";
import { fetchForecastInputs, tzFromPoint } from "../src/nws.js";
import { PLACES } from "../src/places.js";
import { chainLine } from "./chain.mjs";
import { pacificDay } from "./scoring.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data", "forecast-log.jsonl");
const DRY = process.argv.includes("--dry-run");
const UA = "QuietForecast research prototype (student project; see repository README)";

const FORCE = process.argv.includes("--force");

const now = new Date();
const today = pacificDay(now.toISOString());
const existing = existsSync(OUT) ? readFileSync(OUT, "utf8").split("\n").filter((l) => l.length) : [];
let lastLine = existing.at(-1) ?? null;
const done = new Set(existing.map((l) => JSON.parse(l)).filter((r) => pacificDay(r.recordedAt) === today).map((r) => r.place));

let ok = 0;
let skipped = 0;
for (const p of PLACES) {
  if (done.has(p.id) && !FORCE) { console.error(`${p.id}: already recorded for ${today} (Pacific), skipped`); skipped++; ok++; continue; }
  const inp = await fetchForecastInputs(p.lat, p.lon, { userAgent: UA });
  const a = assess({ grid: inp.grid, alerts: inp.alerts, alertsOk: inp.alertsOk, now, place: { id: p.id, name: p.name, lat: p.lat, lon: p.lon } });
  const lines = buildBriefing(a, { lang: "en", placeName: p.name, tz: tzFromPoint(inp.point) });
  const rec = {
    recordedAt: now.toISOString(),
    place: p.id,
    engine: a.engine,
    headline: a.headline,
    power: { tier: a.hazards.power.tier, confidence: a.hazards.power.confidence, gated: a.hazards.power.gated, drivers: a.hazards.power.drivers },
    heat: { tier: a.hazards.heat.tier, confidence: a.hazards.heat.confidence, gated: a.hazards.heat.gated },
    cold: { tier: a.hazards.cold.tier, confidence: a.hazards.cold.confidence, gated: a.hazards.cold.gated },
    flood: { tier: a.hazards.flood.tier, confidence: a.hazards.flood.confidence, gated: a.hazards.flood.gated },
    metrics: a.metrics,
    alerts: a.alerts.map((x) => x.event),
    alertsOk: a.alertsOk,
    errors: inp.errors,
    spoken: lines.map((l) => l.text),
  };
  if (DRY) console.log(JSON.stringify(rec, null, 1).slice(0, 1200) + "\n…");
  else {
    mkdirSync(dirname(OUT), { recursive: true });
    const line = chainLine(rec, lastLine);
    appendFileSync(OUT, line + "\n");
    lastLine = line;
  }
  console.error(`${p.id}: headline=${rec.headline} power=${rec.power.tier}${rec.power.gated ? "(gated)" : ""} errors=${inp.errors.length}`);
  if (!inp.errors.length) ok++;
  await new Promise((r) => setTimeout(r, 800)); // be polite to the API
}
console.error(`${ok - skipped}/${PLACES.length - skipped} places fetched without errors, ${skipped} already recorded today`);
if (ok === 0) process.exit(1);
