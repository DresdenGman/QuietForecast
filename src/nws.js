// National Weather Service API (api.weather.gov): free, no key, CORS-enabled.
// Shared by the web app and the Node collector.

const BASE = "https://api.weather.gov";

async function getJSON(url, { timeoutMs = 15000, userAgent, retries = 1 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const headers = { Accept: "application/geo+json" };
      if (userAgent) headers["User-Agent"] = userAgent; // Node only; browsers set their own
      const r = await fetch(url, { headers, signal: ac.signal });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return await r.json();
    } catch (e) {
      if (attempt >= retries) throw e;
      await new Promise((res) => setTimeout(res, 1200));
    } finally {
      clearTimeout(timer);
    }
  }
}

const round4 = (x) => Math.round(x * 1e4) / 1e4;

/**
 * Fetch everything the risk engine needs for one point.
 * Never throws: failures are reported so the engine can lower its confidence.
 */
export async function fetchForecastInputs(lat, lon, opts = {}) {
  const ll = `${round4(lat)},${round4(lon)}`;
  const out = { point: null, grid: null, alerts: [], alertsOk: false, errors: [] };

  const [pointR, alertsR] = await Promise.allSettled([
    opts.point ? Promise.resolve(opts.point) : getJSON(`${BASE}/points/${ll}`, opts),
    getJSON(`${BASE}/alerts/active?point=${ll}`, opts),
  ]);

  if (alertsR.status === "fulfilled") {
    out.alerts = alertsR.value.features || [];
    out.alertsOk = true;
  } else out.errors.push(`alerts: ${alertsR.reason?.message || alertsR.reason}`);

  if (pointR.status === "fulfilled") {
    out.point = pointR.value;
    const gridUrl = out.point?.properties?.forecastGridData;
    if (gridUrl) {
      try {
        out.grid = (await getJSON(gridUrl, opts)).properties;
      } catch (e) {
        out.errors.push(`grid: ${e.message}`);
      }
    }
  } else out.errors.push(`point: ${pointR.reason?.message || pointR.reason}`);

  return out;
}

export function placeFromPoint(point) {
  const r = point?.properties?.relativeLocation?.properties;
  return r ? `${r.city}, ${r.state}` : null;
}
export function tzFromPoint(point) {
  return point?.properties?.timeZone || "America/Los_Angeles";
}
