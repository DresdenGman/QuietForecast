// Scripted scenarios for pilot sessions (docs/PILOT_PROTOCOL.md).
// Open index.html?demo=high (or calm / elevated / uncertain / heat / cold / nodata).
// The engine runs normally; only the inputs are made up, so testers hear
// exactly what the real service would say in that situation.

function layer(uom, values, start) {
  return { uom, values: values.map((v, i) => ({ validTime: new Date(start + i * 3600e3).toISOString().replace(".000Z", "+00:00") + "/PT1H", value: v })) };
}
function grid(now, { gust = 10, rh = 50, temp = 65, app = null }) {
  const s = now.getTime();
  const n = 72;
  const kmh = (m) => m / 0.621371, c = (f) => ((f - 32) * 5) / 9;
  // Shape the peak to arrive tomorrow afternoon.
  const shape = (base, peakVal) => Array.from({ length: n }, (_, i) => (i >= 30 && i <= 36 ? peakVal : base));
  return {
    updateTime: new Date(s - 2 * 3600e3).toISOString(),
    windGust: layer("wmoUnit:km_h-1", shape(12, gust).map(kmh), s),
    relativeHumidity: layer("wmoUnit:percent", shape(50, rh), s),
    temperature: layer("wmoUnit:degC", shape(65, temp).map(c), s),
    apparentTemperature: layer("wmoUnit:degC", shape(65, app ?? temp).map(c), s),
  };
}
const alert = (event, now, h = 30) => ({ properties: { event, onset: new Date(now.getTime() + h * 3600e3).toISOString(), ends: new Date(now.getTime() + (h + 12) * 3600e3).toISOString() } });

export const SCENARIOS = {
  calm: (now) => ({ grid: grid(now, {}), alerts: [], alertsOk: true }),
  elevated: (now) => ({ grid: grid(now, { gust: 48, rh: 35 }), alerts: [alert("Wind Advisory", now)], alertsOk: true }),
  high: (now) => ({ grid: grid(now, { gust: 55, rh: 7 }), alerts: [alert("Red Flag Warning", now)], alertsOk: true }),
  uncertain: (now) => ({ grid: grid(now, { gust: 50, rh: 40 }), alerts: [], alertsOk: true }),
  heat: (now) => ({ grid: grid(now, { temp: 103, app: 108 }), alerts: [alert("Extreme Heat Warning", now)], alertsOk: true }),
  cold: (now) => ({ grid: grid(now, { temp: 27 }), alerts: [alert("Freeze Warning", now)], alertsOk: true }),
  nodata: () => ({ grid: null, alerts: [], alertsOk: false }),
};
