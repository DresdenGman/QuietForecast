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
