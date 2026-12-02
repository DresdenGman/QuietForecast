# QuietForecast

**Spoken power-outage and extreme-weather briefings for people who cannot easily check a screen. When it is not sure, it says so.**

QuietForecast reads the National Weather Service forecast and official alerts for a place, decides whether the next 72 hours carry a risk of power outages, dangerous heat, cold, or flooding, and reads a short briefing aloud in English, Spanish or Chinese. A marimba-style sound before each key line tells the listener at once whether things are calm, worth watching, serious, or uncertain.

It applies the rule from [QuietFrame](https://github.com/DresdenGman/QuietFrame): **below a confidence of 0.70 it does not announce a level.** It says "I am not sure", says why, and points to official alerts.

**Try it:** https://dresdengman.github.io/QuietForecast/ · practice scenarios: [calm](https://dresdengman.github.io/QuietForecast/?demo=calm), [watch](https://dresdengman.github.io/QuietForecast/?demo=elevated), [act now](https://dresdengman.github.io/QuietForecast/?demo=high), [not sure](https://dresdengman.github.io/QuietForecast/?demo=uncertain)

![The four states: calm, watch, act now, not sure](screenshots/states.png)

> Status: research prototype, engine v0.1.0. Thresholds are provisional and **not yet calibrated** against real outages. Evaluation is pre-registered in [docs/PREREGISTRATION.md](docs/PREREGISTRATION.md). This is not an official warning service.

## Who it is for

Older adults and people with low vision in the Los Angeles area, especially in places where wind and fire weather lead to outages and planned power shutoffs, and anyone who depends on powered medical devices. The design is meant to be shaped with them in a pilot ([docs/PILOT_PROTOCOL.md](docs/PILOT_PROTOCOL.md)).

## How it decides

| Step | What happens |
|---|---|
| Inputs | NWS gridpoint forecast (gusts, humidity, temperature, feels-like) and active NWS alerts for the point. Free, no key. |
| Hazards | wind, fire weather (dry + gusty), winter storm → **power**; plus **heat**, **cold**, **flood**. |
| Level | The higher of: the official alert level and a provisional rule on the forecast numbers ([`src/risk.js`](src/risk.js), `THRESHOLDS`). |
| Confidence | High when the official alert and the numbers agree (0.92); official alert alone 0.78–0.85; **numbers alone 0.60 (below the gate)**; reduced when data is old, when alerts cannot be read, or when the peak is >48 h away. |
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
npm test                 # 17 tests: engine, gate, wording in 3 languages, live storm fixture
npm run serve            # then open http://localhost:8765
```

Scripted scenarios for pilot sessions: `index.html?demo=calm|elevated|high|uncertain|heat|cold|nodata`.

```bash
npm run collect          # record today's forecasts for the pilot places (data/forecast-log.jsonl)
npm run evaluate         # score records against data/outcomes.csv, per the pre-registration
```

`.github/workflows/collect.yml` runs the collector every morning once the repository is on GitHub, so the record is timestamped by the commit history before outcomes are known.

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
- Its levels are not probabilities. They will only be given numbers if the pre-registered evaluation supports it.
- It is not a medical or emergency service.

## Data and privacy

The app sends only the chosen coordinates to api.weather.gov. The outage log ("Did your power go out?") stays in the browser's local storage until the user downloads it.

## License

MIT
