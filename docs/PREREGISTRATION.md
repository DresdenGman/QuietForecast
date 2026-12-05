# Pre-registration: does QuietForecast's power-outage level mean anything?

Written 2026-12-02, **before** any outcome data was collected. The engine version, thresholds, and scoring rules below are frozen. Any change creates a new version with its own pre-registration; records made under v0.1.0 are kept and scored as v0.1.0.

## What is being tested

QuietForecast says the power-outage risk for the next 72 hours is **low**, **elevated**, **high**, or **not sure** (gated). The levels are provisional rules on NWS forecasts and alerts, not probabilities. This study asks whether they sort days the way they claim to.

## Frozen setup

- Engine: `src/risk.js` v0.1.0, confidence gate 0.70, thresholds as in `THRESHOLDS`.
- Places: the eight pilot places in `src/places.js`.
- Unit: one place-day. The record is the first collector run of the day (06:00 Pacific, `collector/collect.mjs`). Records are committed to the repository by the daily workflow, so their timestamps precede outcomes.
- Period: 2026-12-02 until **10 outage-days** have been recorded, or 2027-05-31, whichever is later.

## Outcome

An outage-day for a place is a calendar day (Pacific time) on which customers in that place lost power, as recorded in `data/outcomes.csv` with a source. Accepted sources, in order of preference:

1. Utility post-event reports for planned shutoffs (for example the public safety power shutoff reports utilities file with the California Public Utilities Commission), when they name the community.
2. Utility outage notices or news reports that name the community and the date.
3. Pilot participants' answers to "Did your power go out in the last 24 hours?" (marked as participant reports).

A forecast on day D is a **hit** if an outage-day is recorded for the same place on D, D+1 or D+2.

Known weakness: places are whole cities, and outages are often local. This makes hits more likely for large places and is reported, not corrected.

## Hypotheses and pass rules

| # | Claim | Pass rule |
|---|---|---|
| H1 | Levels are ordered | Observed hit rate: low < elevated < high |
| H2 | "Low" is safe to say | Hit rate on low days ≤ 5% |
| H3 (exploratory) | "Not sure" is used where it should be | Hit rate on gated days lies between low and high. Reported, not a pass/fail rule. |

**No verdict is allowed with fewer than 10 outage-days.** `collector/evaluate.mjs` enforces this.

## What happens next

- **Both H1 and H2 pass:** the levels may be described with their observed hit rates (for example, "on days like this, outages followed about 1 time in N"), always with the sample size.
- **Either fails:** the levels stay unnumbered, the result is published in this repository as a rejection, and any new thresholds are pre-registered as v0.2.0 and tested on new days only.

## What will not be claimed

- That QuietForecast predicts planned shutoffs. It cannot see utility decisions.
- Any probability before the evaluation passes.
- Any result from days recorded after an outcome was already known.

## Amendments

The text above is the original pre-registration of 2026-12-02 and is not edited. Changes are added here, dated, and take precedence over the text above where they differ.

### Amendment 1 — 2026-12-05

Made on 2026-12-05. At that time `data/outcomes.csv` held only its header: **no outcome had been recorded**, so none of these changes could be chosen to suit a result. All 32 records in `data/forecast-log.jsonl` at that time (engine 0.1.0) are kept unchanged.

**Why.** A review of the code against the text above found that `collector/evaluate.mjs` did not do what the pre-registration says in several places, that the "06:00 Pacific" record time was not what actually happened, and that one confidence rule behaved inconsistently.

1. **Pacific days.** The evaluation grouped records by UTC date, but the outcome is defined on Pacific calendar days. Records made in the Pacific evening were counted as the next day (for example, the records at 2026-12-02 05:55 UTC were made at 21:55 on 2026-12-01 Pacific time). From now on every day in the evaluation (the record's day D, D+1, D+2, and outcome dates) is a calendar day in `America/Los_Angeles`. Records whose Pacific day is before the period start (2026-12-02) are not scored; this excludes the 16 records made on the evening of 2026-12-01 Pacific time.

2. **Counting record.** The text above says the record is "the first collector run of the day (06:00 Pacific)". No record so far was made at the 06:00 Pacific (14:00 UTC) slot: the records were made at 05:55 and 06:24 UTC on 2026-12-02 (the evening of 2026-12-01 in Pacific time), 16:10 UTC on 2026-12-03 and 21:43 UTC on 2026-12-04. Some may have been late scheduled runs or manual runs; the log does not say which. The rule is now: **the counting record for a place-day is the first record of that Pacific day**, whatever time it was made. Later records of the same day are kept but not scored. A second, earlier scheduled run was added (13:17 UTC) to make a morning record more likely; it does not change this rule.

3. **Outage must begin after the record.** The text above counts an outage on day D, D+1 or D+2. An outage on day D that had already started when the record was made is not a forecast of anything. From now on an outage counts for a record only if it **began after the record's `recordedAt`**. `data/outcomes.csv` gains a `start` column (`date,place,outage,start,source`), the time the outage began, in ISO 8601 with a UTC offset; for an outage that runs across several days, it is the time it first began, so `start` may fall on an earlier Pacific day than `date` but never on a later one (the evaluation rejects such a row). If `start` is left blank, the outage is taken to begin at the start of its date: it can then count for D+1 and D+2 but not for day D, and the evaluation reports how many day-D outages it could not count for this reason.

4. **Minimum number of outage-days.** The rule "no verdict with fewer than 10 outage-days" was enforced by counting every outage row, including rows no scored forecast could ever be compared against (a place or date no counting record covers). From now on it counts only **distinct outage place-days that count for at least one counting record** under rules 1–3.

5. **Engine versions are scored separately.** As the text above already says, records are scored by engine version. `collector/evaluate.mjs` now prints a separate table and verdict, with its own 10-outage-day minimum, for each engine version in the log.

6. **Confidence rule for stale data (engine 0.1.1).** In engine 0.1.0, an official alert with no gridpoint numbers scored 0.85 (announced), but the same alert with a gridpoint forecast that disagreed and was 20 hours old scored 0.78 × 0.8 = 0.62, below the 0.70 gate, so it was announced as "not sure". Adding old data turned a confident reading into "not sure", which is the opposite of what the gate is for. The rule is now: when an official alert says something for a hazard, a grid that is not fresh (freshness below 1, i.e. more than 6 hours old, or of unknown age) is not used for that hazard. It **cannot lower confidence below the official-only value (0.85)**, and it **cannot raise the tier above the alert's own tier**; the reading is then the alert's tier at 0.85, before the usual reductions for unreadable alerts or a peak more than 48 h away. Only a fresh grid can lower the confidence (to 0.78 when it disagrees, as before) or raise the tier. The second half matters as much as the first: in engine 0.1.0 a Wind Advisory plus a stale grid with 65 mph gusts gave "high" at 0.92 × 0.6 = 0.55, gated as "not sure"; flooring only the confidence would have made that a confident "high" from old numbers alone. Under this rule it is "elevated" at 0.85. The property holds per hazard: for the same hazard, adding stale data never turns a confident official reading into "not sure" or into a more severe one. It does not cover other hazards: the spoken power reading is set by its most severe driver, so a driver with no official alert of its own (for example fire weather from stale numbers alone, at 0.6 or less, gated) can still set the power tier and make it "not sure" while a confident Wind Advisory is in effect. That behaviour is unchanged from 0.1.0. No other constant or threshold changed. Records made with this rule carry `"engine": "0.1.1"` and are scored separately from 0.1.0 records. None of the 32 existing 0.1.0 records is in the affected case (an official alert plus gridpoint numbers for the same hazard): their only alerts were flood alerts, for which the engine uses no gridpoint numbers, so the new rule would have given them the same values.

7. **Tamper evidence.** New records carry a SHA-256 hash chain (`prev_hash`, `hash`; see `collector/chain.mjs`), checked by `collector/verify-log.mjs`. The 32 earlier records have no hashes; for them the git history is the only record of when they were made.

The confidence values (0.92, 0.85, 0.78, 0.6 and the multipliers) are hand-set rules, not fitted probabilities. This amendment does not change that.
