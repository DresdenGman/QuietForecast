// QuietForecast risk engine.
// Pure functions only: no network, no DOM. Runs in the browser and in Node.
//
// Design rule borrowed from QuietFrame: below a confidence gate of 0.70 the
// engine does not issue a level. It says "uncertain" and explains why.
//
// The thresholds below are PROVISIONAL rules of thumb. They are not calibrated
// against outage outcomes yet. See docs/PREREGISTRATION.md for how they will be
// tested and when they are allowed to change.

export const CONFIDENCE_GATE = 0.70;
export const HORIZON_HOURS = 72;
export const ENGINE_VERSION = "0.1.1"; // 0.1.1: stale-grid rule, see docs/PREREGISTRATION.md "Amendments"

// Confidence for an official alert with no usable gridpoint numbers. Hand-set, like
// every confidence value in this file; none of them is a fitted probability.
const OFFICIAL_ONLY = 0.85;

export const TIERS = ["low", "elevated", "high"];
const rank = (t) => (t == null ? -1 : TIERS.indexOf(t));
const maxTier = (...ts) => ts.reduce((a, b) => (rank(b) > rank(a) ? b : a), null);

// Provisional thresholds (imperial units, because the spoken briefing is for US users).
export const THRESHOLDS = {
  windGustMph: { elevated: 46, high: 58 },          // NWS-style advisory / warning gust levels
  fireWeather: { gustMph: 25, rhMax: 15 },           // dry + gusty: conditions linked to shutoffs
  fireWeatherHigh: { gustMph: 40, rhMax: 10 },
  heatApparentF: { elevated: 95, high: 105 },       // lower than NWS criteria on purpose: older adults
  coldMinF: { elevated: 36, high: 28 },             // matters most if heating fails in an outage
};

// Official NWS alert names -> hazard + tier.
export const ALERT_MAP = {
  "Extreme Wind Warning": ["wind", "high"],
  "High Wind Warning": ["wind", "high"],
  "High Wind Watch": ["wind", "elevated"],
  "Wind Advisory": ["wind", "elevated"],
  "Red Flag Warning": ["fire", "high"],
  "Fire Weather Watch": ["fire", "elevated"],
  "Extreme Heat Warning": ["heat", "high"],
  "Excessive Heat Warning": ["heat", "high"],
  "Extreme Heat Watch": ["heat", "elevated"],
  "Excessive Heat Watch": ["heat", "elevated"],
  "Heat Advisory": ["heat", "elevated"],
  "Extreme Cold Warning": ["cold", "high"],
  "Hard Freeze Warning": ["cold", "high"],
  "Freeze Warning": ["cold", "high"],
  "Wind Chill Warning": ["cold", "high"],
  "Extreme Cold Watch": ["cold", "elevated"],
  "Freeze Watch": ["cold", "elevated"],
  "Hard Freeze Watch": ["cold", "elevated"],
  "Frost Advisory": ["cold", "elevated"],
  "Cold Weather Advisory": ["cold", "elevated"],
  "Wind Chill Advisory": ["cold", "elevated"],
  "Flash Flood Warning": ["flood", "high"],
  "Flood Warning": ["flood", "high"],
  "Flash Flood Watch": ["flood", "elevated"],
  "Flood Watch": ["flood", "elevated"],
  "Flood Advisory": ["flood", "elevated"],
  "Winter Storm Warning": ["winter", "high"],
  "Blizzard Warning": ["winter", "high"],
  "Ice Storm Warning": ["winter", "high"],
  "Winter Storm Watch": ["winter", "elevated"],
  "Winter Weather Advisory": ["winter", "elevated"],
};

// ---------- time helpers ----------

// ISO 8601 duration ("PT3H", "P1D", "P7DT11H") -> hours.
export function durationHours(d) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(d || "");
  if (!m) return 1;
  return (+m[1] || 0) * 24 + (+m[2] || 0) + (+m[3] || 0) / 60;
}

// Expand an NWS gridpoint layer into hourly points inside [from, from + hours).
export function expandSeries(layer, from, hours = HORIZON_HOURS) {
  if (!layer || !Array.isArray(layer.values)) return [];
  const start = from.getTime();
  const end = start + hours * 3600e3;
  const out = [];
  for (const v of layer.values) {
    if (v.value == null) continue;
    const [iso, dur] = String(v.validTime).split("/");
    const t0 = Date.parse(iso);
    const n = Math.max(1, Math.round(durationHours(dur)));
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 3600e3;
      if (t >= start - 3600e3 && t < end) out.push({ t, v: v.value });
    }
  }
  return out;
}

const kmhToMph = (x) => x * 0.621371;
const cToF = (x) => (x * 9) / 5 + 32;

function convert(series, uom) {
  if (!uom) return series;
  if (uom.includes("km_h-1")) return series.map((p) => ({ t: p.t, v: kmhToMph(p.v) }));
  if (uom.includes("degC")) return series.map((p) => ({ t: p.t, v: cToF(p.v) }));
  if (uom.includes("m_s-1")) return series.map((p) => ({ t: p.t, v: p.v * 2.23694 }));
  return series;
}

function peak(series, cmp) {
  let best = null;
  for (const p of series) if (best == null || cmp(p.v, best.v)) best = p;
  return best;
}

// Hourly series for drawing (gusts in mph, feels-like in °F), one point per hour.
export function hourlySeries(grid, now, hours = HORIZON_HOURS) {
  if (!grid) return null;
  const s = (k) => convert(expandSeries(grid[k], now, hours), grid[k]?.uom);
  const byHour = (series) => {
    const m = new Map();
    for (const p of series) m.set(Math.floor((p.t - now.getTime()) / 3600e3), p.v);
    return Array.from({ length: hours }, (_, i) => m.get(i) ?? null);
  };
  const app = s("apparentTemperature");
  return { start: now.getTime(), gust: byHour(s("windGust")), feels: byHour(app.length ? app : s("temperature")) };
}

// ---------- metrics from gridpoint data ----------

export function gridMetrics(grid, now) {
  if (!grid) return null;
  const s = (k) => convert(expandSeries(grid[k], now), grid[k]?.uom);
  const gust = s("windGust");
  const rh = s("relativeHumidity");
  const temp = s("temperature");
  const app = s("apparentTemperature");

  // Fire-weather hours: gusty AND dry in the same hour.
  const rhAt = new Map(rh.map((p) => [p.t, p.v]));
  let fireHours = 0, fireHighHours = 0, firstFire = null;
  for (const g of gust) {
    const h = rhAt.get(g.t);
    if (h == null) continue;
    if (g.v >= THRESHOLDS.fireWeather.gustMph && h <= THRESHOLDS.fireWeather.rhMax) {
      fireHours++; firstFire ??= g.t;
    }
    if (g.v >= THRESHOLDS.fireWeatherHigh.gustMph && h <= THRESHOLDS.fireWeatherHigh.rhMax) fireHighHours++;
  }

  return {
    updateTime: grid.updateTime || null,
    maxGust: peak(gust, (a, b) => a > b),
    minRH: peak(rh, (a, b) => a < b),
    maxTemp: peak(temp, (a, b) => a > b),
    minTemp: peak(temp, (a, b) => a < b),
    maxApparent: peak(app.length ? app : temp, (a, b) => a > b),
    fireHours, fireHighHours, firstFire,
    hoursCovered: Math.max(gust.length, temp.length),
  };
}

// ---------- alerts ----------

export function classifyAlerts(features, now) {
  const out = [];
  const horizonEnd = now.getTime() + HORIZON_HOURS * 3600e3;
  for (const f of features || []) {
    const p = f.properties || f;
    const map = ALERT_MAP[p.event];
    if (!map) continue;
    const ends = Date.parse(p.ends || p.expires || "") || Infinity;
    const onset = Date.parse(p.onset || p.effective || "") || now.getTime();
    if (ends < now.getTime() || onset > horizonEnd) continue;
    out.push({ hazard: map[0], tier: map[1], event: p.event, onset, ends: isFinite(ends) ? ends : null, headline: p.headline || "" });
  }
  return out;
}

// ---------- hazard assessment ----------

function gridTierFor(hazard, m) {
  if (!m) return { tier: null, at: null };
  const T = THRESHOLDS;
  switch (hazard) {
    case "wind": {
      const g = m.maxGust?.v;
      if (g == null) return { tier: null, at: null };
      return { tier: g >= T.windGustMph.high ? "high" : g >= T.windGustMph.elevated ? "elevated" : "low", at: m.maxGust.t };
    }
    case "fire": {
      if (m.maxGust == null || m.minRH == null) return { tier: null, at: null };
      return { tier: m.fireHighHours > 0 ? "high" : m.fireHours > 0 ? "elevated" : "low", at: m.firstFire };
    }
    case "heat": {
      const a = m.maxApparent?.v;
      if (a == null) return { tier: null, at: null };
      return { tier: a >= T.heatApparentF.high ? "high" : a >= T.heatApparentF.elevated ? "elevated" : "low", at: m.maxApparent.t };
    }
    case "cold": {
      const c = m.minTemp?.v;
      if (c == null) return { tier: null, at: null };
      return { tier: c <= T.coldMinF.high ? "high" : c <= T.coldMinF.elevated ? "elevated" : "low", at: m.minTemp.t };
    }
    default:
      return { tier: null, at: null }; // flood, winter: alerts only
  }
}

// How much do we trust the gridpoint forecast right now?
export function freshness(updateTime, now) {
  if (!updateTime) return 0.6;
  const ageH = (now.getTime() - Date.parse(updateTime)) / 3600e3;
  if (ageH <= 6) return 1;
  if (ageH <= 12) return 0.9;
  if (ageH <= 24) return 0.8;
  return 0.6;
}

/**
 * Score one hazard.
 * Confidence comes from three things: do the official alert and the raw
 * forecast numbers agree, how fresh is the data, and how far ahead is the peak.
 */
export function assessHazard(hazard, { alerts, metrics, alertsOk, now }) {
  const mine = alerts.filter((a) => a.hazard === hazard);
  const alertTier = mine.length ? maxTier(...mine.map((a) => a.tier)) : alertsOk ? "low" : null;
  const g = gridTierFor(hazard, metrics);
  const gridTier = g.tier;
  let tier = maxTier(alertTier, gridTier) ?? "low";

  let c;
  let basis;
  const officialSaysSomething = rank(alertTier) >= 1;
  const gridSaysSomething = rank(gridTier) >= 1;

  // These confidence values are hand-set rules of thumb, not fitted
  // probabilities. They only rank how much the inputs support a statement.
  if (alertTier == null && gridTier == null) { c = 0.3; basis = "no-data"; }
  else if (rank(tier) === 0) { c = 0.9; basis = "both-quiet"; }
  else if (officialSaysSomething && gridSaysSomething) { c = 0.92; basis = "agree"; }
  else if (officialSaysSomething) { c = gridTier == null ? OFFICIAL_ONLY : 0.78; basis = "official-only"; }
  else { c = 0.6; basis = "numbers-only"; } // raw numbers only, no official alert: stay below the gate

  if (gridTier != null || basis === "both-quiet") {
    const f = freshness(metrics?.updateTime, now);
    c *= f;
    // Amended 2026-12-05 (engine 0.1.1): when an official alert says something
    // and the grid is not fresh (freshness < 1: older than 6 h, or of unknown
    // age), the stale grid is not used for this hazard. It may not pull
    // confidence below the official-only value, and it may not raise the tier
    // above the alert's own tier. Only a fresh grid may downgrade or escalate.
    // So, for the same hazard, adding old data never turns a confident official
    // reading into "not sure" and never turns it into a more severe one.
    // (Another hazard's own numbers can still set the power tier; see the
    // amendment.)
    if (officialSaysSomething && f < 1) {
      if (rank(gridTier) > rank(alertTier)) { tier = alertTier; basis = "official-only"; }
      c = Math.max(c, OFFICIAL_ONLY);
    }
  }
  if (!alertsOk) c *= 0.6; // could not read official alerts at all

  const peakAt = (officialSaysSomething ? Math.min(...mine.map((a) => a.onset)) : null) ?? g.at;
  const leadH = peakAt ? (peakAt - now.getTime()) / 3600e3 : 0;
  if (rank(tier) >= 1 && leadH > 48) c *= 0.9;

  c = Math.round(c * 100) / 100;
  return {
    hazard,
    tier,
    confidence: c,
    gated: c < CONFIDENCE_GATE, // true -> say "uncertain" instead of the tier
    basis,
    alertTier,
    gridTier,
    alerts: mine.map((a) => a.event),
    peakAt: peakAt || null,
  };
}

/**
 * Full briefing model for one location.
 * Power-outage risk is derived from wind, fire weather and winter storms,
 * because those are the drivers of storm outages and of wildfire-related shutoffs.
 */
export function assess({ grid, alerts: rawAlerts, alertsOk = true, now = new Date(), place = null }) {
  const metrics = gridMetrics(grid, now);
  const alerts = classifyAlerts(rawAlerts, now);
  const ctx = { alerts, metrics, alertsOk, now };
  const parts = {};
  for (const h of ["wind", "fire", "winter", "heat", "cold", "flood"]) parts[h] = assessHazard(h, ctx);

  // Power = the most serious of its drivers. Its confidence is the confidence of
  // the driver that set the tier (ties -> the most confident one).
  const drivers = [parts.wind, parts.fire, parts.winter];
  const top = Math.max(...drivers.map((d) => rank(d.tier)));
  const setting = drivers.filter((d) => rank(d.tier) === top).sort((a, b) => b.confidence - a.confidence)[0];
  const power = {
    hazard: "power",
    tier: setting.tier,
    confidence: top === 0 ? Math.min(...drivers.map((d) => d.confidence)) : setting.confidence,
    // Only name causes we are confident about; a gated driver is not a stated cause.
    drivers: drivers.filter((d) => rank(d.tier) >= 1 && d.confidence >= CONFIDENCE_GATE).map((d) => d.hazard),
    peakAt: setting.peakAt,
    basis: setting.basis,
    alerts: drivers.flatMap((d) => d.alerts),
  };
  power.gated = power.confidence < CONFIDENCE_GATE;

  const spoken = [power, parts.heat, parts.cold, parts.flood];
  const confident = spoken.filter((h) => !h.gated);
  const headline =
    confident.some((h) => h.tier === "high") ? "high"
    : confident.some((h) => h.tier === "elevated") ? "elevated"
    : spoken.some((h) => h.gated) ? "uncertain"
    : "calm";

  return {
    engine: ENGINE_VERSION,
    generatedAt: now.toISOString(),
    place,
    headline,
    hazards: { power, heat: parts.heat, cold: parts.cold, flood: parts.flood },
    drivers: { wind: parts.wind, fire: parts.fire, winter: parts.winter },
    metrics: metrics && {
      updateTime: metrics.updateTime,
      maxGustMph: metrics.maxGust ? Math.round(metrics.maxGust.v) : null,
      maxGustAt: metrics.maxGust?.t ?? null,
      minRH: metrics.minRH ? Math.round(metrics.minRH.v) : null,
      maxTempF: metrics.maxTemp ? Math.round(metrics.maxTemp.v) : null,
      minTempF: metrics.minTemp ? Math.round(metrics.minTemp.v) : null,
      minTempAt: metrics.minTemp?.t ?? null,
      maxApparentF: metrics.maxApparent ? Math.round(metrics.maxApparent.v) : null,
      maxApparentAt: metrics.maxApparent?.t ?? null,
      fireHours: metrics.fireHours,
    },
    alerts: alerts.map((a) => ({ event: a.event, onset: a.onset, ends: a.ends })),
    alertsOk,
  };
}
