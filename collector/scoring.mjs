// Pure scoring rules for collector/evaluate.mjs, kept separate so they can be tested.
// The rules are those of docs/PREREGISTRATION.md, including its dated Amendments.

export const TZ = "America/Los_Angeles";
export const PERIOD_START = "2026-12-02"; // first Pacific day of the study period

const pacificFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

// Calendar day (YYYY-MM-DD) in Pacific time for an ISO timestamp.
export function pacificDay(iso) {
  const parts = Object.fromEntries(pacificFmt.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// YYYY-MM-DD plus k calendar days.
export function addDays(ymd, k) {
  return new Date(Date.parse(ymd + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10);
}

// outcomes.csv: date,place,outage,start,source
//   start = when the outage began, ISO 8601 with a UTC offset (for an outage that
//           continues across days, the time it first began). May be left blank.
// The source is the last column, so it may itself contain commas.
export function parseOutcomes(text) {
  const lines = text.trim().split("\n").filter((l) => l.trim());
  if (!lines.length) return [];
  const header = lines[0].split(",").map((h) => h.trim());
  const want = ["date", "place", "outage", "start", "source"];
  if (want.some((h, i) => header[i] !== h)) throw new Error(`outcomes.csv header must be: ${want.join(",")}`);
  const out = [];
  for (const [i, l] of lines.slice(1).entries()) {
    const cols = l.split(",");
    const [date, place, outage, start] = cols.slice(0, 4).map((x) => (x ?? "").trim());
    const source = cols.slice(4).join(",").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`outcomes.csv line ${i + 2}: bad date "${date}"`);
    if (start && !Number.isFinite(Date.parse(start))) throw new Error(`outcomes.csv line ${i + 2}: bad start "${start}"`);
    // An outage cannot begin after the day it is recorded on.
    if (start && pacificDay(start) > date) throw new Error(`outcomes.csv line ${i + 2}: start "${start}" is after its date ${date} (Pacific)`);
    if (outage === "1") out.push({ date, place, start: start || null, source });
  }
  return out;
}

// The counting record for a place-day is the FIRST record of that Pacific day.
export function countingRecords(recs) {
  const seen = new Set();
  const sorted = [...recs].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
  return sorted.filter((r) => {
    const d = pacificDay(r.recordedAt);
    if (d < PERIOD_START) return false;
    const k = r.place + "|" + d;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Does this outage count for this record? Same place, Pacific day D..D+2, and it
// began after the record was made. With no start time, the outage is taken to
// begin at the start of its date, so it can count on D+1 and D+2 but not on D.
export function counts(o, r) {
  if (o.place !== r.place) return false;
  const D = pacificDay(r.recordedAt);
  if (o.date < D || o.date > addDays(D, 2)) return false;
  if (o.start) return Date.parse(o.start) > Date.parse(r.recordedAt);
  return o.date > D;
}

export function score(recs, outages) {
  const daily = countingRecords(recs);
  const groups = { low: [], elevated: [], high: [], uncertain: [] };
  const inWindow = new Set(); // outage place-days that count for at least one counting record
  let sameDayNoStart = 0; // outages on D without a start time: cannot be counted for D
  for (const r of daily) {
    let hit = false;
    for (const o of outages) {
      if (counts(o, r)) { hit = true; inWindow.add(o.place + "|" + o.date); }
      else if (o.place === r.place && !o.start && o.date === pacificDay(r.recordedAt)) sameDayNoStart++;
    }
    const g = r.power.gated ? "uncertain" : r.power.tier;
    groups[g].push(hit);
  }
  return { daily, groups, events: inWindow.size, outageDays: new Set(outages.map((o) => o.place + "|" + o.date)).size, sameDayNoStart };
}
