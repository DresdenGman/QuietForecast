import { test } from "node:test";
import assert from "node:assert/strict";
import { pacificDay, parseOutcomes, countingRecords, counts, score } from "../collector/scoring.mjs";

const rec = (recordedAt, place = "altadena", tier = "low", gated = false) => ({ recordedAt, place, engine: "0.1.0", power: { tier, gated } });

test("days are Pacific calendar days, not UTC days", () => {
  assert.equal(pacificDay("2026-12-02T05:55:21.721Z"), "2026-12-01"); // 21:55 PST on Dec 1
  assert.equal(pacificDay("2026-12-03T16:10:04.570Z"), "2026-12-03");
  assert.equal(pacificDay("2027-07-01T06:30:00Z"), "2027-06-30"); // daylight time: 23:30 PDT
  assert.equal(pacificDay("2027-07-01T07:30:00Z"), "2027-07-01");
});

test("the counting record is the first record of each Pacific day, from the period start", () => {
  const recs = [rec("2026-12-04T21:43:56Z"), rec("2026-12-04T13:17:00Z"), rec("2026-12-02T05:55:21Z"), rec("2026-12-05T07:00:00Z")];
  const d = countingRecords(recs).map((r) => r.recordedAt);
  // 2026-12-02T05:55Z is Dec 1 Pacific: before the period. 2026-12-05T07:00Z is Dec 4 23:00 PST: a later Dec 4 record.
  assert.deepEqual(d, ["2026-12-04T13:17:00Z"]);
});

test("an outage that began before the record does not count, even on day D", () => {
  const r = rec("2026-12-10T14:00:00Z"); // 06:00 PST Dec 10
  const o = (date, start) => ({ date, place: "altadena", start });
  assert.equal(counts(o("2026-12-10", "2026-12-10T05:00:00-08:00"), r), false);
  assert.equal(counts(o("2026-12-10", "2026-12-10T07:00:00-08:00"), r), true);
  assert.equal(counts(o("2026-12-11", "2026-12-10T05:00:00-08:00"), r), false); // ongoing outage that began earlier
  assert.equal(counts(o("2026-12-10", null), r), false); // day D without a start time: unknown, not counted
  assert.equal(counts(o("2026-12-11", null), r), true);
  assert.equal(counts(o("2026-12-12", null), r), true);
  assert.equal(counts(o("2026-12-13", null), r), false); // outside D..D+2
  assert.equal(counts({ ...o("2026-12-11", null), place: "malibu" }, r), false);
});

test("only outage-days inside a scored window count toward the minimum", () => {
  const recs = [rec("2026-12-10T14:00:00Z")];
  const outages = parseOutcomes(
    "date,place,outage,start,source\n" +
    "2026-12-11,altadena,1,,report A\n" +
    "2026-12-20,altadena,1,,no forecast window covers this\n" +
    "2026-12-11,nowhere,1,,place without records\n" +
    "2026-12-12,altadena,0,,no outage\n"
  );
  const s = score(recs, outages);
  assert.equal(s.outageDays, 3);
  assert.equal(s.events, 1);
  assert.deepEqual(s.groups.low, [true]);
});

test("outcomes.csv: start column required, sources may contain commas", () => {
  assert.throws(() => parseOutcomes("date,place,outage,source\n"), /header/);
  const [o] = parseOutcomes("date,place,outage,start,source\n2026-12-10,la,1,2026-12-10T14:05-08:00,SCE report, page 3\n");
  assert.equal(o.source, "SCE report, page 3");
  assert.equal(o.start, "2026-12-10T14:05-08:00");
  assert.throws(() => parseOutcomes("date,place,outage,start,source\n2026-12-10,la,1,yesterday,x\n"), /bad start/);
  assert.throws(() => parseOutcomes("date,place,outage,start,source\n2026-12-10,la,1,2026-12-13T09:00-08:00,x\n"), /after its date/);
  assert.equal(parseOutcomes("date,place,outage,start,source\n2026-12-11,la,1,2026-12-10T23:00-08:00,x\n").length, 1); // multi-day outage
});
