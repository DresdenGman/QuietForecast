import { assess, hourlySeries, CONFIDENCE_GATE, ENGINE_VERSION, THRESHOLDS } from "./risk.js";
import { buildBriefing } from "./briefing.js";
import { fetchForecastInputs, placeFromPoint, tzFromPoint } from "./nws.js";
import { playCue } from "./earcons.js";
import { PLACES } from "./places.js";
import { SCENARIOS } from "./demo.js";

// ---------- storage (may be unavailable) ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem("qf:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("qf:" + k, JSON.stringify(v)); } catch { /* ignore */ } },
};

// ---------- words ----------
const WORD = {
  en: { calm: "Calm.", elevated: "Watch.", high: "Act now.", uncertain: "Not sure.", loading: "…", error: "No data." },
  es: { calm: "Tranquilo.", elevated: "Atención.", high: "Actúe ya.", uncertain: "No sé.", loading: "…", error: "Sin datos." },
  zh: { calm: "平稳", elevated: "留意", high: "行动", uncertain: "不确定", loading: "…", error: "无数据" },
};
const CUE = {
  en: { calm: ["Calm", "Three notes going up. Nothing serious expected."], elevated: ["Watch", "Two notes rocking back and forth. Something to keep an eye on."], high: ["Act now", "Three low, strong notes. Prepare now."], uncertain: ["Not sure", "One note held as a roll, and the fermata sign: hold, length unknown."] },
  es: { calm: ["Tranquilo", "Tres notas que suben. No se espera nada grave."], elevated: ["Atención", "Dos notas que se alternan. Algo a vigilar."], high: ["Actúe ya", "Tres notas graves y fuertes. Prepárese ahora."], uncertain: ["No sé", "Una nota sostenida en trémolo y el calderón: espera de duración desconocida."] },
  zh: { calm: ["平稳", "三个上行的音：没有需要特别注意的。"], elevated: ["留意", "两个音来回摆动：有情况需要留意。"], high: ["行动", "三个低沉有力的音：现在就做准备。"], uncertain: ["不确定", "一个音被持续滚奏，配延长记号：停住，长度未知。"] },
};
const UI = {
  en: { place: "Place", lang: "Language", play: "Listen", stop: "Stop", rate: "Speed", next72: "The next 72 hours", sounds: "What the sounds and signs mean", why: "Why it says this", logq: "Did your power go out in the last 24 hours?", loghint: "Your answer stays on this device and helps check whether the briefings were right.", yes: "Yes", no: "No", unsure: "Not sure", export: "Download my answers", foot: "A student research prototype, not an official warning service. Keep using alerts from the National Weather Service, your utility and emergency services. Forecast data: National Weather Service.", here: "Use my location", loading: "Getting the latest forecast…", saved: (h) => `No connection. Showing the forecast saved about ${h} hours ago.`, failed: "Could not reach the National Weather Service. Check the connection and press Listen to try again.", thanks: "Saved on this device.", noSpeech: "This browser cannot read aloud. The briefing is written above.", gusts: "Wind gusts, mph", feels: "Feels like, °F", demo: (d) => `Practice scenario: ${d}` },
  es: { place: "Lugar", lang: "Idioma", play: "Escuchar", stop: "Parar", rate: "Velocidad", next72: "Las próximas 72 horas", sounds: "Qué significan los sonidos y signos", why: "Por qué dice esto", logq: "¿Se le fue la luz en las últimas 24 horas?", loghint: "Su respuesta se queda en este aparato y ayuda a comprobar si los avisos acertaron.", yes: "Sí", no: "No", unsure: "No sé", export: "Descargar mis respuestas", foot: "Prototipo de investigación estudiantil, no es un servicio oficial de alertas. Siga usando las alertas del Servicio Meteorológico Nacional, de su compañía de luz y de emergencias. Datos: National Weather Service.", here: "Usar mi ubicación", loading: "Buscando el pronóstico más reciente…", saved: (h) => `Sin conexión. Pronóstico guardado hace unas ${h} horas.`, failed: "No se pudo contactar al Servicio Meteorológico Nacional. Revise la conexión y pulse Escuchar para intentar de nuevo.", thanks: "Guardado en este aparato.", noSpeech: "Este navegador no puede leer en voz alta. El aviso está escrito arriba.", gusts: "Ráfagas, mph", feels: "Sensación, °F", demo: (d) => `Escenario de práctica: ${d}` },
  zh: { place: "地点", lang: "语言", play: "播放", stop: "停止", rate: "语速", next72: "未来 72 小时", sounds: "声音和符号的含义", why: "为什么这样播报", logq: "过去 24 小时你家停过电吗？", loghint: "答案只保存在这台设备上，用来检验播报准不准。", yes: "停过", no: "没停", unsure: "不确定", export: "下载我的回答", foot: "学生研究原型，不是官方预警服务。请继续关注美国国家气象局、电力公司和急救部门的通知。预报数据：National Weather Service。", here: "使用我的位置", loading: "正在获取最新预报……", saved: (h) => `没有网络。显示约 ${h} 小时前保存的预报。`, failed: "连不上美国国家气象局。请检查网络后再按“播放”重试。", thanks: "已保存在这台设备上。", noSpeech: "这个浏览器不能朗读，播报内容写在上方。", gusts: "阵风（英里/小时）", feels: "体感温度（华氏度）", demo: (d) => `练习场景：${d}` },
};

const $ = (s) => document.querySelector(s);
const state = {
  lang: store.get("lang", (navigator.language || "en").slice(0, 2) in UI ? (navigator.language || "en").slice(0, 2) : "en"),
  placeId: store.get("place", "la"),
  rate: store.get("rate", 0.9),
  custom: store.get("custom", null),
  lines: [], assessment: null, series: null, speaking: false, visual: "loading",
};
const demo = new URLSearchParams(location.search).get("demo");
const t = (k, ...a) => { const v = UI[state.lang][k]; return typeof v === "function" ? v(...a) : v; };

// ---------- poster ----------
function setVisual(v) {
  const changed = state.visual !== v;
  state.visual = v;
  document.body.dataset.state = v === "error" ? "uncertain" : v;
  $("#glyph-use").setAttribute("href", "#g-" + (v === "error" ? "uncertain" : v));
  const w = $("#word");
  w.textContent = WORD[state.lang][v];
  w.lang = state.lang === "zh" ? "zh-CN" : state.lang;
  if (changed) { w.classList.remove("arrive"); void w.offsetWidth; w.classList.add("arrive"); }
}

function renderI18n() {
  document.documentElement.lang = state.lang === "zh" ? "zh-CN" : state.lang;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  renderPlaces();
  renderCues();
  setVisual(state.visual);
}

function renderPlaces() {
  const sel = $("#place");
  sel.innerHTML = "";
  for (const p of PLACES) sel.add(new Option(p.name, p.id));
  if (state.custom) sel.add(new Option(state.custom.name, "custom"));
  sel.add(new Option(t("here"), "here"));
  sel.value = state.placeId === "custom" && !state.custom ? "la" : state.placeId;
}

const SW = { calm: "var(--calm)", elevated: "var(--watch)", high: "var(--act)", uncertain: "var(--unsure)" };
const SWFG = { calm: "#fff", elevated: "#000", high: "#fff", uncertain: "#000" };
function renderCues() {
  const ul = $("#cues");
  ul.innerHTML = "";
  for (const k of ["calm", "elevated", "high", "uncertain"]) {
    const [name, desc] = CUE[state.lang][k];
    const li = document.createElement("li");
    li.innerHTML = `<button type="button"><span class="sw" style="background:${SW[k]};color:${SWFG[k]}"><svg viewBox="0 0 120 120" aria-hidden="true"><use href="#g-${k}"></use></svg></span><span><b>${name}</b>${desc}</span></button>`;
    li.querySelector("button").addEventListener("click", () => playCue(k));
    ul.append(li);
  }
}

function renderLines() {
  const ol = $("#lines");
  ol.innerHTML = "";
  state.lines.forEach((l, i) => {
    if (l.kind === "intro") return; // the poster already says where and what
    const li = document.createElement("li");
    li.textContent = l.text;
    li.id = "line-" + i;
    if (l.kind === "age" || l.kind === "limits") li.className = "minor";
    ol.append(li);
  });
}

// ---------- 72-hour chart ----------
function renderChart() {
  const svg = $("#chart");
  const s = state.series;
  if (!s) { svg.innerHTML = ""; svg.setAttribute("aria-label", ""); $("#chart-cap").textContent = ""; return; }
  // Layout, top to bottom: title, day row, gust bars, feels-like title, feels-like line.
  const W = 960, L = 0, R = 40, dayY = 52, top = 72, gustH = 130, feelsTop = top + gustH + 58, feelsH = 46, H = feelsTop + feelsH + 8;
  const n = s.gust.length, bw = (W - L - R) / n;
  const maxG = Math.max(70, ...s.gust.filter((x) => x != null));
  const y = (v) => top + gustH - (v / maxG) * gustH;
  const T = THRESHOLDS.windGustMph;
  const tz = state.assessment?.tz || "America/Los_Angeles";
  const hourAt = (i) => +new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date(s.start + i * 3600e3));
  const dayName = (i) => new Intl.DateTimeFormat(state.lang === "zh" ? "zh-CN" : state.lang, { timeZone: tz, weekday: "short" }).format(new Date(s.start + i * 3600e3));
  let out = `<text class="lab" x="${L + 10}" y="18">${t("gusts")}</text>`;
  // day boundaries; label the first partial day only if it has room
  const firstMidnight = Array.from({ length: n }, (_, i) => i).find((i) => i > 0 && hourAt(i) === 0) ?? n;
  if (firstMidnight >= 8) out += `<text class="lab" x="${L + 10}" y="${dayY}">${dayName(0)}</text>`;
  for (let i = 1; i < n; i++) {
    if (hourAt(i) !== 0) continue;
    const x = L + i * bw;
    out += `<line class="day" x1="${x}" x2="${x}" y1="${dayY - 16}" y2="${feelsTop + feelsH}"/><text class="lab" x="${x + 6}" y="${dayY}">${dayName(i)}</text>`;
  }
  // gust bars: thin strokes, so a calm day reads light and a windy hour reads heavy
  s.gust.forEach((g, i) => {
    if (g == null) return;
    const cls = g >= T.high ? "over2" : g >= T.elevated ? "over1" : "";
    const w = Math.max(1, bw * 0.55);
    out += `<rect class="bar-g ${cls}" x="${(L + i * bw + (bw - w) / 2).toFixed(1)}" y="${y(g).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, top + gustH - y(g)).toFixed(1)}"/>`;
  });
  out += `<line class="day" x1="${L}" x2="${W - R}" y1="${top + gustH}" y2="${top + gustH}"/>`;
  for (const v of [T.elevated, T.high]) out += `<line class="thr" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${W}" y="${y(v) + 5}" text-anchor="end">${v}</text>`;
  // feels-like line
  const f = s.feels.filter((x) => x != null);
  if (f.length) {
    const lo = Math.min(...f), hi = Math.max(...f), span = Math.max(10, hi - lo);
    const fy = (v) => feelsTop + feelsH - ((v - lo) / span) * feelsH;
    const pts = s.feels.map((v, i) => (v == null ? null : `${(L + i * bw + bw / 2).toFixed(1)},${fy(v).toFixed(1)}`)).filter(Boolean).join(" ");
    const range = Math.round(lo) === Math.round(hi) ? `${Math.round(lo)}°` : `${Math.round(lo)}–${Math.round(hi)}°`;
    out += `<text class="lab" x="${L + 10}" y="${feelsTop - 18}">${t("feels")}</text><text x="${W}" y="${feelsTop - 18}" text-anchor="end">${range}</text><polyline class="feels" points="${pts}"/>`;
  }
  out += `<line class="now" x1="${L + 1}" x2="${L + 1}" y1="${dayY - 16}" y2="${feelsTop + feelsH}"/>`;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.innerHTML = out;

  const g = s.gust.filter((x) => x != null);
  const peak = g.length ? Math.round(Math.max(...g)) : null;
  const cap = peak == null ? "" :
    state.lang === "zh" ? `柱子是每小时的阵风，虚线是 ${T.elevated} 和 ${T.high} 英里/小时两条警戒线。最大阵风约 ${peak} 英里/小时。蓝线是体感温度。` :
    state.lang === "es" ? `Cada barra es la ráfaga de una hora; las líneas punteadas marcan ${T.elevated} y ${T.high} mph. Ráfaga máxima: unas ${peak} mph. La línea azul es la sensación térmica.` :
    `Each bar is one hour's wind gust; dashed lines mark ${T.elevated} and ${T.high} mph. Strongest gust: about ${peak} mph. The blue line is the feels-like temperature.`;
  $("#chart-cap").textContent = cap;
  svg.setAttribute("aria-label", cap);
}

// ---------- why panel ----------
function renderWhy(a) {
  if (!a) return;
  const rows = Object.entries({ ...a.hazards, ...a.drivers }).map(([k, h]) =>
    `<tr><th>${k}</th><td>${h.tier}</td><td>${h.confidence.toFixed(2)}${h.gated ? " (below gate: says “not sure”)" : ""}</td><td>${h.basis}</td><td>${(h.alerts || []).join(", ") || "none"}</td></tr>`).join("");
  const m = a.metrics || {};
  $("#whybody").innerHTML = `
    <p>Below a confidence of ${CONFIDENCE_GATE}, the briefing says “not sure” instead of giving a level. Official alert plus matching forecast numbers is the strongest case; forecast numbers without an official alert stay below the line.</p>
    <table><thead><tr><th>Hazard</th><th>Level</th><th>Confidence</th><th>Basis</th><th>Official alerts</th></tr></thead><tbody>${rows}</tbody></table>
    <p>Strongest gust ${m.maxGustMph ?? "?"} mph. Lowest humidity ${m.minRH ?? "?"}%. Temperature ${m.minTempF ?? "?"}–${m.maxTempF ?? "?"} °F, feels like up to ${m.maxApparentF ?? "?"} °F. Dry and gusty hours: ${m.fireHours ?? "?"}. Forecast issued ${m.updateTime ? new Date(m.updateTime).toLocaleString() : "unknown"}. Official alerts read: ${a.alertsOk ? "yes" : "no"}. Engine ${ENGINE_VERSION}.</p>`;
}

const status = (msg) => { $("#status").textContent = msg || ""; };

// ---------- speech ----------
const canSpeak = "speechSynthesis" in globalThis;
const LOCALE = { en: "en-US", es: "es-US", zh: "zh-CN" };
function say(text) {
  return new Promise((resolve) => {
    if (!canSpeak) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LOCALE[state.lang];
    const vs = speechSynthesis.getVoices();
    u.voice = vs.find((v) => v.lang === u.lang) || vs.find((v) => v.lang.startsWith(state.lang)) || null;
    u.rate = state.rate;
    u.onend = u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}
function stop() { state.speaking = false; if (canSpeak) speechSynthesis.cancel(); markSpeaking(-1); }
function markSpeaking(i) { document.querySelectorAll(".lines li").forEach((x) => x.classList.toggle("speaking", x.id === "line-" + i)); }

async function speakAll() {
  stop();
  state.speaking = true;
  if (!canSpeak) status(t("noSpeech"));
  for (let i = 0; i < state.lines.length && state.speaking; i++) {
    const l = state.lines[i];
    markSpeaking(i);
    if (l.cue && (i === 0 || l.cue === "uncertain" || l.cue === "high")) await playCue(l.cue);
    if (!state.speaking) break;
    await say(l.text);
  }
  markSpeaking(-1);
  state.speaking = false;
}

// ---------- data ----------
function currentPlace() {
  if (state.placeId === "custom" && state.custom) return state.custom;
  return PLACES.find((p) => p.id === state.placeId) || PLACES[0];
}
function askLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ id: "custom", name: "My location", lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null), { timeout: 10000, maximumAge: 3600e3 });
  });
}

function compose() {
  const a = state.assessment;
  if (!a) return;
  state.lines = buildBriefing(a, { lang: state.lang, placeName: a.place?.name || currentPlace().name, tz: a.tz || "America/Los_Angeles" });
  setVisual(a.headline);
  $("#where").textContent = a.place?.name || "";
  renderLines();
  renderChart();
  renderWhy(a);
}

async function load() {
  const place = currentPlace();
  const now = new Date();
  setVisual("loading");
  $("#where").textContent = place.name;
  if (demo && SCENARIOS[demo]) {
    const inp = SCENARIOS[demo](now);
    const a = assess({ ...inp, now, place: { name: place.name } });
    a.tz = "America/Los_Angeles";
    state.assessment = a;
    state.series = hourlySeries(inp.grid, now);
    status(t("demo", demo));
    compose();
    return true;
  }
  status(t("loading"));
  try {
    const key = "point:" + place.lat + "," + place.lon;
    const cached = store.get(key, null);
    const inp = await fetchForecastInputs(place.lat, place.lon, { point: cached || undefined });
    if (inp.point && !cached) store.set(key, inp.point);
    if (!inp.grid && !inp.alertsOk) throw new Error(inp.errors.join("; "));
    const name = place.id === "custom" ? placeFromPoint(inp.point) || place.name : place.name;
    const a = assess({ grid: inp.grid, alerts: inp.alerts, alertsOk: inp.alertsOk, now, place: { name, lat: place.lat, lon: place.lon } });
    a.tz = tzFromPoint(inp.point);
    state.assessment = a;
    state.series = hourlySeries(inp.grid, now);
    store.set("last:" + place.id, { a, series: state.series });
    logBriefing(a);
    status("");
  } catch (e) {
    console.warn(e);
    const saved = store.get("last:" + place.id, null);
    if (!saved) { state.assessment = null; state.series = null; setVisual("error"); $("#lines").innerHTML = ""; renderChart(); status(t("failed")); return false; }
    state.assessment = saved.a;
    state.series = saved.series;
    status(t("saved", Math.max(1, Math.round((Date.now() - Date.parse(saved.a.generatedAt)) / 3600e3))));
  }
  compose();
  return true;
}

// ---------- local evaluation log ----------
function logBriefing(a) {
  const log = store.get("log", []);
  log.push({ type: "briefing", at: a.generatedAt, place: a.place?.name, lat: a.place?.lat, lon: a.place?.lon, headline: a.headline, power: a.hazards.power.tier, powerConf: a.hazards.power.confidence, powerGated: a.hazards.power.gated, engine: a.engine });
  store.set("log", log.slice(-1000));
}
function logOutcome(v, btn) {
  const log = store.get("log", []);
  const p = currentPlace();
  log.push({ type: "outcome", at: new Date().toISOString(), place: p.name, lat: p.lat, lon: p.lon, outage24h: v });
  store.set("log", log.slice(-1000));
  document.querySelectorAll("[data-outcome]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
  status(t("thanks"));
}
function exportCSV() {
  const log = store.get("log", []);
  const cols = ["type", "at", "place", "lat", "lon", "headline", "power", "powerConf", "powerGated", "outage24h", "engine"];
  const esc = (x) => (x == null ? "" : /[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x));
  const csv = [cols.join(","), ...log.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `quietforecast-answers-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- wiring ----------
async function onPlay() {
  const btn = $("#play");
  btn.setAttribute("aria-busy", "true");
  const fresh = !state.assessment || Date.now() - Date.parse(state.assessment.generatedAt) > 30 * 60e3;
  const ok = fresh ? await load() : true;
  btn.removeAttribute("aria-busy");
  if (ok) await speakAll();
}

function init() {
  $("#lang").value = state.lang;
  $("#rate").value = state.rate;
  renderI18n();
  $("#lang").addEventListener("change", (e) => {
    state.lang = e.target.value; store.set("lang", state.lang); renderI18n(); compose();
    if (demo && SCENARIOS[demo]) status(t("demo", demo));
  });
  $("#rate").addEventListener("change", (e) => { state.rate = +e.target.value; store.set("rate", state.rate); });
  $("#place").addEventListener("change", async (e) => {
    stop();
    if (e.target.value === "here") {
      const loc = await askLocation();
      if (loc) { state.custom = loc; store.set("custom", loc); state.placeId = "custom"; }
      renderPlaces();
    } else state.placeId = e.target.value;
    store.set("place", state.placeId);
    state.assessment = null;
    load();
  });
  $("#play").addEventListener("click", onPlay);
  $("#stop").addEventListener("click", stop);
  for (const b of document.querySelectorAll("[data-outcome]")) b.addEventListener("click", () => logOutcome(b.dataset.outcome, b));
  $("#export").addEventListener("click", exportCSV);
  if (canSpeak) speechSynthesis.getVoices();
  load(); // show the poster straight away; speech starts only when the person presses Listen
}
init();
