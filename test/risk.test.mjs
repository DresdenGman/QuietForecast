import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assess, durationHours, expandSeries, freshness, CONFIDENCE_GATE } from "../src/risk.js";
import { buildBriefing, LANGS } from "../src/briefing.js";

const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));

// ---- synthetic gridpoint builder ----
function layer(uom, values, start, stepH = 1) {
  return {
    uom,
    values: values.map((v, i) => ({ validTime: new Date(start + i * stepH * 3600e3).toISOString().replace(".000Z", "+00:00") + `/PT${stepH}H`, value: v })),
  };
}
function grid({ now, gustMph = 10, rh = 50, tempF = 65, appF = null, ageH = 1, hours = 72 }) {
  const s = now.getTime();
  const arr = (x) => (Array.isArray(x) ? x : Array(hours).fill(x));
  const kmh = (m) => m / 0.621371;
  const c = (f) => ((f - 32) * 5) / 9;
  return {
    updateTime: new Date(s - ageH * 3600e3).toISOString(),
    windGust: layer("wmoUnit:km_h-1", arr(gustMph).map(kmh), s),
    relativeHumidity: layer("wmoUnit:percent", arr(rh), s),
    temperature: layer("wmoUnit:degC", arr(tempF).map(c), s),
    apparentTemperature: layer("wmoUnit:degC", arr(appF ?? tempF).map(c), s),
  };
}
const alert = (event, now, hFromNow = 2, durH = 12) => ({
  properties: { event, onset: new Date(now.getTime() + hFromNow * 3600e3).toISOString(), ends: new Date(now.getTime() + (hFromNow + durH) * 3600e3).toISOString() },
});
const NOW = new Date("2026-12-02T16:00:00Z");

test("duration parser handles NWS forms", () => {
  assert.equal(durationHours("PT1H"), 1);
  assert.equal(durationHours("PT16H"), 16);
  assert.equal(durationHours("P1D"), 24);
  assert.equal(durationHours("P7DT11H"), 179);
});

test("series expansion stays inside the 72h window", () => {
  const l = layer("x", [1, 2, 3], NOW.getTime() - 5 * 3600e3, 24);
  const pts = expandSeries(l, NOW);
  assert.ok(pts.every((p) => p.t >= NOW.getTime() - 3600e3 && p.t < NOW.getTime() + 72 * 3600e3));
});

test("quiet weather -> calm, confident, nothing gated", () => {
  const a = assess({ grid: grid({ now: NOW }), alerts: [], now: NOW });
  assert.equal(a.headline, "calm");
  for (const h of Object.values(a.hazards)) {
    assert.equal(h.tier, "low");
    assert.ok(h.confidence >= CONFIDENCE_GATE);
  }
});

test("Red Flag Warning + dry gusty numbers -> high power risk, confident", () => {
  const a = assess({ grid: grid({ now: NOW, gustMph: 45, rh: 8 }), alerts: [alert("Red Flag Warning", NOW)], now: NOW });
  assert.equal(a.hazards.power.tier, "high");
  assert.equal(a.hazards.power.gated, false);
  assert.ok(a.hazards.power.drivers.includes("fire"));
  assert.equal(a.headline, "high");
});

test("strong gusts in the numbers but NO official alert -> uncertain (gate)", () => {
  const a = assess({ grid: grid({ now: NOW, gustMph: 50, rh: 60 }), alerts: [], now: NOW });
  assert.equal(a.hazards.power.tier, "elevated");
  assert.equal(a.hazards.power.gated, true, "numbers alone must not be announced as fact");
  assert.equal(a.headline, "uncertain");
  const text = buildBriefing(a, { lang: "en", placeName: "Test" }).map((l) => l.text).join(" ");
  assert.match(text, /not sure/);
  assert.match(text, /no official warning/);
});

test("official alert alone is trusted (above gate)", () => {
  const a = assess({ grid: grid({ now: NOW }), alerts: [alert("Wind Advisory", NOW)], now: NOW });
  assert.equal(a.hazards.power.tier, "elevated");
  assert.equal(a.hazards.power.gated, false);
});

test("alerts could not be loaded -> every non-quiet statement is gated", () => {
  const a = assess({ grid: grid({ now: NOW, appF: 108, tempF: 100 }), alerts: [], alertsOk: false, now: NOW });
  assert.equal(a.hazards.heat.gated, true);
  const text = buildBriefing(a).map((l) => l.text).join(" ");
  assert.match(text, /could not read the official alerts/);
});

test("stale forecast lowers confidence", () => {
  assert.ok(freshness(new Date(NOW - 30 * 3600e3).toISOString(), NOW) < freshness(new Date(NOW - 2 * 3600e3).toISOString(), NOW));
  // With no official alert, the grid is the whole basis, so its age counts in full.
  const fresh = assess({ grid: grid({ now: NOW, ageH: 2 }), alerts: [], now: NOW });
  const stale = assess({ grid: grid({ now: NOW, ageH: 30 }), alerts: [], now: NOW });
  assert.ok(stale.hazards.heat.confidence < fresh.hazards.heat.confidence);
});

// Amendment 2026-12-05 (engine 0.1.1): a stale grid never lowers an official
// alert below the confidence the alert alone would get.
// Each case pairs the alert with a grid that disagrees (quiet) and one that agrees.
// (A grid that raises a DIFFERENT power driver above the alert's tier is a
// separate case: that driver's own numbers-only rule applies, fresh or stale.)
const STALE_CASES = [
  ["Heat Advisory", "heat", { appF: 100, tempF: 90 }],
  ["Wind Advisory", "power", { gustMph: 50, rh: 60 }],
  ["Red Flag Warning", "power", { gustMph: 45, rh: 8 }],
  ["Flood Watch", "flood", {}],
];
for (const [event, hazard, agreeing] of STALE_CASES) {
  test(`adding stale data never turns a confident ${event} into 'not sure'`, () => {
    const alone = assess({ grid: null, alerts: [alert(event, NOW)], now: NOW });
    assert.equal(alone.hazards[hazard].gated, false);
    for (const ageH of [7, 13, 20, 30, 100]) {
      for (const g of [grid({ now: NOW, ageH }), grid({ now: NOW, ageH, ...agreeing })]) {
        const a = assess({ grid: g, alerts: [alert(event, NOW)], now: NOW });
        assert.equal(a.hazards[hazard].gated, false, `${event}, grid ${ageH} h old`);
        assert.ok(a.hazards[hazard].confidence >= alone.hazards[hazard].confidence, `${event}, grid ${ageH} h old`);
      }
    }
  });
}

test("a stale grid cannot escalate an official alert into a confident higher tier", () => {
  for (const ageH of [7, 13, 30, 100]) {
    const a = assess({ grid: grid({ now: NOW, ageH, gustMph: 65, rh: 60 }), alerts: [alert("Wind Advisory", NOW)], now: NOW });
    assert.equal(a.drivers.wind.tier, "elevated", `grid ${ageH} h old`);
    assert.equal(a.drivers.wind.confidence, 0.85, `grid ${ageH} h old`);
    assert.equal(a.hazards.power.tier, "elevated", `grid ${ageH} h old`);
    assert.notEqual(a.headline, "high", `grid ${ageH} h old`);
  }
  const noAge = grid({ now: NOW, gustMph: 65, rh: 60 });
  delete noAge.updateTime;
  assert.equal(assess({ grid: noAge, alerts: [alert("Wind Advisory", NOW)], now: NOW }).drivers.wind.tier, "elevated");
});

test("a fresh grid may still escalate an official alert", () => {
  const a = assess({ grid: grid({ now: NOW, ageH: 2, gustMph: 65, rh: 60 }), alerts: [alert("Wind Advisory", NOW)], now: NOW });
  assert.equal(a.drivers.wind.tier, "high");
  assert.equal(a.drivers.wind.basis, "agree");
  assert.equal(a.drivers.wind.gated, false);
});

test("a 20-hour-old disagreeing grid keeps the official-only confidence", () => {
  const a = assess({ grid: grid({ now: NOW, ageH: 20 }), alerts: [alert("Heat Advisory", NOW)], now: NOW });
  assert.equal(a.hazards.heat.confidence, 0.85);
  assert.equal(a.hazards.heat.gated, false);
});

test("only a fresh disagreeing grid may lower an official alert's confidence", () => {
  const a = assess({ grid: grid({ now: NOW, ageH: 2 }), alerts: [alert("Heat Advisory", NOW)], now: NOW });
  assert.equal(a.hazards.heat.basis, "official-only");
  assert.equal(a.hazards.heat.confidence, 0.78);
});

test("extreme heat warning -> high heat line with a temperature", () => {
  const a = assess({ grid: grid({ now: NOW, tempF: 104, appF: 110 }), alerts: [alert("Extreme Heat Warning", NOW)], now: NOW });
  assert.equal(a.hazards.heat.tier, "high");
  const lines = buildBriefing(a, { lang: "en" });
  assert.ok(lines.some((l) => l.kind === "heat" && /110/.test(l.text)));
});

test("no data at all -> never claims safety", () => {
  const a = assess({ grid: null, alerts: [], alertsOk: false, now: NOW });
  assert.notEqual(a.headline, "calm");
  assert.equal(a.hazards.power.gated, true);
});

test("expired alerts are ignored", () => {
  const old = { properties: { event: "Red Flag Warning", onset: "2026-11-01T00:00:00Z", ends: "2026-11-02T00:00:00Z" } };
  const a = assess({ grid: grid({ now: NOW }), alerts: [old], now: NOW });
  assert.equal(a.hazards.power.tier, "low");
});

test("live storm fixture (Santa Clarita, 2026-12-01) produces a sane briefing in all languages", () => {
  const g = fx("storm-2026-12-01-grid.json").properties;
  const al = fx("storm-2026-12-01-alerts.json").features;
  const now = new Date("2026-12-02T06:00:00Z");
  const a = assess({ grid: g, alerts: al, now });
  assert.equal(a.hazards.flood.tier, "elevated"); // Flood Watch / Flood Advisory were active
  assert.equal(a.hazards.flood.gated, false);
  for (const lang of LANGS) {
    const lines = buildBriefing(a, { lang, placeName: "Santa Clarita" });
    assert.ok(lines.length >= 3);
    assert.ok(lines.at(-1).kind === "limits", "always ends with what the service cannot see");
    for (const l of lines) assert.ok(!/undefined|NaN|null/.test(l.text), `${lang}: ${l.text}`);
  }
});

test("an alert already in effect is spoken as 'now', not a past time", () => {
  const a = assess({ grid: grid({ now: NOW }), alerts: [alert("Flood Watch", NOW, -3, 12)], now: NOW });
  const line = buildBriefing(a, { lang: "en" }).find((l) => l.kind === "flood");
  assert.match(line.text, /flooding now/);
});

test("future peaks get a day word", () => {
  const a = assess({ grid: grid({ now: NOW }), alerts: [alert("Wind Advisory", NOW, 26, 6)], now: NOW });
  const line = buildBriefing(a, { lang: "en" }).find((l) => l.kind === "power");
  assert.match(line.text, /tomorrow|tonight|day/);
});

test("every language says 'not sure' when gated", () => {
  const a = assess({ grid: grid({ now: NOW, gustMph: 50 }), alerts: [], now: NOW });
  const want = { en: /not sure/, es: /no estoy seguro/, zh: /不确定/ };
  for (const lang of LANGS) assert.match(buildBriefing(a, { lang }).map((l) => l.text).join(" "), want[lang]);
});

test("a gated driver is never named as a cause", () => {
  // Red Flag (official) + gusts 50 mph with no wind alert: fire is a cause, wind is not.
  const a = assess({ grid: grid({ now: NOW, gustMph: 50, rh: 8 }), alerts: [alert("Red Flag Warning", NOW)], now: NOW });
  assert.deepEqual(a.hazards.power.drivers, ["fire"]);
});

test("early-morning hours are described as the previous night", async () => {
  const { when } = await import("../src/briefing.js");
  const now = new Date("2026-12-02T16:00:00Z"); // 8 a.m. Pacific, Wednesday
  assert.equal(when(Date.parse("2026-12-03T12:00:00Z"), now, "America/Los_Angeles", "en"), "tonight"); // 4 a.m. Thu
  assert.equal(when(Date.parse("2026-12-04T12:00:00Z"), now, "America/Los_Angeles", "en"), "tomorrow night"); // 4 a.m. Fri
  assert.equal(when(Date.parse("2026-12-03T21:00:00Z"), now, "America/Los_Angeles", "en"), "tomorrow afternoon"); // 1 p.m. Thu
});
