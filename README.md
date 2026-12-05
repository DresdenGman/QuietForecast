# QuietForecast

**Spoken power-outage and extreme-weather briefings for people who cannot easily check a screen. When it is not sure, it says so.**

QuietForecast reads the National Weather Service forecast and official alerts for a place, decides whether the next 72 hours carry a risk of power outages, dangerous heat, cold, or flooding, and reads a short briefing aloud in English, Spanish or Chinese. A marimba-style sound before each key line tells the listener at once whether things are calm, worth watching, serious, or uncertain.

It applies the rule from [QuietFrame](https://github.com/DresdenGman/QuietFrame): **below a confidence of 0.70 it does not announce a level.** It says "I am not sure", says why, and points to official alerts.

**Try it:** https://dresdengman.github.io/QuietForecast/ · practice scenarios: [calm](https://dresdengman.github.io/QuietForecast/?demo=calm), [watch](https://dresdengman.github.io/QuietForecast/?demo=elevated), [act now](https://dresdengman.github.io/QuietForecast/?demo=high), [not sure](https://dresdengman.github.io/QuietForecast/?demo=uncertain)

![The four states: calm, watch, act now, not sure](screenshots/states.png)

> Status: research prototype, engine v0.1.1. Thresholds are provisional and **not yet calibrated** against real outages. Evaluation is pre-registered in [docs/PREREGISTRATION.md](docs/PREREGISTRATION.md), with a dated amendment of 2026-12-05 made before any outcome was recorded. This is not an official warning service.

## Who it is for

Older adults and people with low vision in the Los Angeles area, especially in places where wind and fire weather lead to outages and planned power shutoffs, and anyone who depends on powered medical devices. The design is meant to be shaped with them in a pilot ([docs/PILOT_PROTOCOL.md](docs/PILOT_PROTOCOL.md)).

## How it decides

| Step | What happens |
|---|---|
| Inputs | NWS gridpoint forecast (gusts, humidity, temperature, feels-like) and active NWS alerts for the point. Free, no key. |
| Hazards | wind, fire weather (dry + gusty), winter storm → **power**; plus **heat**, **cold**, **flood**. |
| Level | The higher of: the official alert level and a provisional rule on the forecast numbers ([`src/risk.js`](src/risk.js), `THRESHOLDS`). |
| Confidence | High when the official alert and the numbers agree (0.92); official alert alone 0.85, or 0.78 when a fresh forecast disagrees; **numbers alone 0.60 (below the gate)**; reduced when data is old, when alerts cannot be read, or when the peak is >48 h away. For the same hazard, forecast data more than 6 hours old (or of unknown age) neither pulls an official alert below 0.85 nor raises it above the alert's own tier. These values are hand-set rules of thumb, not fitted probabilities. |
| Gate | Confidence < 0.70 → the briefing says "not sure" with the reason. A gated driver is never named as a cause. |
| Limits | Every briefing ends by saying it cannot see the utility's shutoff decisions and to call 911 in an emergency. |

### The sounds

| Sound | Meaning |
|---|---|
| Three notes going up | Nothing serious expected |
| Two notes rocking back and forth | Something to watch |
| Three low, strong notes | Take action |
| One note held as a roll | I am not sure |

A marimba cannot hold a note; players sustain it with a roll. A held, unresolved roll is the sound for "not sure".

## Design

Each briefing is drawn as a weather poster: one colour field per state, one huge condensed word, one sign drawn at a single stroke weight. It borrows from Swiss and German typographic posters (type as the image, one colour per sheet) and from weather identities that reduce weather to a circle and a wave.

| State | Field | Word | Sign |
|---|---|---|---|
| Calm | deep blue | Calm. | circle |
| Watch | signal yellow | Watch. | soft wave |
| Act now | red | Act now. | sawtooth |
| Not sure | grey with fine vertical strokes (a roll) | Not sure. | fermata: hold, length unknown |

Colour is never the only carrier: every state also has its word, its sign and its sound. Text contrast is at least 5:1 on every field. Typeface: Archivo (variable width), condensed black for the word, normal width for reading.

## Run it

```bash
npm test                 # engine, gate, wording in 3 languages, live storm fixture, scoring rules, log hash chain
npm run serve            # then open http://localhost:8765
```

Scripted scenarios for pilot sessions: `index.html?demo=calm|elevated|high|uncertain|heat|cold|nodata`.

```bash
npm run collect          # record today's forecasts for the pilot places (data/forecast-log.jsonl)
npm run evaluate         # score records against data/outcomes.csv, per the pre-registration
npm run verify-log       # check the hash chain in data/forecast-log.jsonl
```

`.github/workflows/collect.yml` records forecasts automatically each day (scheduled at 13:17 and 14:00 UTC; GitHub may start scheduled runs late or skip them, so actual record times vary). The first record of each Pacific day is the one that counts; later runs on the same Pacific day skip places already recorded. Record times come from the records and the commit history.

`data/outcomes.csv` has the columns `date,place,outage,start,source`. `start` is when the outage began (ISO 8601 with a UTC offset). An outage counts for a forecast only if it began after the forecast was recorded.

Records written from 2026-12-05 on are hash-chained: each carries `prev_hash` (SHA-256 of the previous line) and `hash` (SHA-256 of the record without `hash`). `npm run verify-log` checks the chain from the first hashed record on. This makes later edits, deletions or insertions detectable when the file is compared with another copy, such as the git history. The 32 records made before 2026-12-05 are not covered. The chain does not prove when a record was made; the commit history does that, as far as it can be trusted.

## Files

```
index.html, style.css      the app (static; works on GitHub Pages)
src/risk.js                risk engine + confidence gate (pure functions)
src/briefing.js            spoken wording, en / es / zh
src/earcons.js             marimba-style sounds (WebAudio, no files)
src/nws.js                 NWS API access (browser + Node)
src/demo.js                scripted scenarios for testing with people
collector/                 daily record + pre-registered evaluation
docs/                      pre-registration, pilot protocol, outreach drafts
```

## What it does not do

- It does not know when a utility will shut off power. It only reads weather conditions linked to outages.
- Its levels are not probabilities, and neither are its confidence values: those are hand-set. Levels will only be given numbers if the pre-registered evaluation supports it.
- It is not a medical or emergency service.

## Data and privacy

The app sends only the chosen coordinates to api.weather.gov. The outage log ("Did your power go out?") stays in the browser's local storage until the user downloads it.

## License

MIT
