// Turns an assessment into short spoken sentences.
// Rules for the wording:
//  - one idea per sentence, no jargon, no percentages we have not earned;
//  - a gated hazard is always spoken as "not sure" plus the reason;
//  - every briefing ends by saying what this service cannot see.

const DAYPART = {
  en: { morning: "morning", afternoon: "afternoon", evening: "evening", overnight: "overnight" },
  es: { morning: "por la mañana", afternoon: "por la tarde", evening: "al anochecer", overnight: "durante la noche" },
  zh: { morning: "上午", afternoon: "下午", evening: "傍晚", overnight: "夜间" },
};

function localParts(t, tz) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", hourCycle: "h23", weekday: "long" });
  const o = Object.fromEntries(f.formatToParts(new Date(t)).map((p) => [p.type, p.value]));
  return { ymd: `${o.year}-${o.month}-${o.day}`, hour: +o.hour, weekday: o.weekday };
}

function dayDiff(a, b) {
  return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
}

export function when(t, now, tz, lang) {
  if (!t) return "";
  // Already started (e.g. an alert that is in effect): say "now", never a time in the past.
  if (t <= now.getTime() + 30 * 60e3) return { en: "now", es: "ahora", zh: "现在" }[lang];
  const n = localParts(now.getTime(), tz);
  const p = localParts(t, tz);
  const h = p.hour;
  // Hours before 5 a.m. belong to the previous night ("late tonight", not "tomorrow night").
  const d = dayDiff(n.ymd, p.ymd) - (h < 5 ? 1 : 0);
  const part = h < 5 || h >= 21 ? "overnight" : h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
  if (h < 5) t -= 6 * 3600e3; // name the weekday of the evening the night started
  const dp = DAYPART[lang][part];
  const wd = new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : lang, { timeZone: tz, weekday: "long" }).format(new Date(t));
  if (lang === "zh") {
    const day = d <= 0 ? (part === "overnight" ? "今晚" : "今天") : d === 1 ? "明天" : wd;
    return part === "overnight" && d <= 0 ? "今晚" : `${day}${dp}`;
  }
  if (lang === "es") {
    const day = d <= 0 ? "hoy" : d === 1 ? "mañana" : `el ${wd}`;
    if (d <= 0 && part === "overnight") return "esta noche";
    return `${day} ${dp}`;
  }
  if (d <= 0) return part === "overnight" || part === "evening" ? "tonight" : `this ${dp}`;
  return d === 1 ? (part === "overnight" ? "tomorrow night" : `tomorrow ${dp}`) : `${wd} ${dp}`;
}

const T = {
  en: {
    intro: (place) => `QuietForecast for ${place}.`,
    calm: "Nothing serious is expected in the next three days.",
    age: (h) => (h < 1 ? "The forecast was updated within the last hour." : `The forecast was updated about ${h} hours ago.`),
    power: {
      low: "Power: low risk of outages.",
      elevated: (w, why) => `Power: some risk of outages ${w}, because of ${why}.`,
      high: (w, why) => `Power: high risk of outages ${w}, because of ${why}. Charge your phone and any medical devices now.`,
    },
    heat: { low: null, elevated: (w, f) => `Heat: hot ${w}, feeling like ${f} degrees. Drink water and keep cool.`, high: (w, f) => `Heat: dangerous heat ${w}, feeling like ${f} degrees. Plan a cool place to go.` },
    cold: { low: null, elevated: (w, f) => `Cold: chilly ${w}, down to ${f} degrees.`, high: (w, f) => `Cold: very cold ${w}, down to ${f} degrees. If the power goes out, you may lose heat.` },
    flood: { low: null, elevated: (w) => `Flooding: possible flooding ${w}. Avoid flooded roads.`, high: (w) => `Flooding: flooding is happening or expected ${w}. Do not walk or drive through water.` },
    unsure: (name, reason) => `${name}: I am not sure. ${reason} Please check official alerts.`,
    reasons: {
      "numbers-only": (detail) => `The forecast numbers show ${detail}, but there is no official warning.`,
      "no-data": () => "I could not get enough forecast data.",
      "alerts-missing": () => "I could not read the official alerts.",
      stale: () => "The forecast data is old.",
      generic: () => "The signals do not agree.",
    },
    names: { power: "Power", heat: "Heat", cold: "Cold", flood: "Flooding" },
    why: { wind: "strong wind", fire: "dry, gusty weather that can lead to planned power shutoffs", winter: "a winter storm" },
    detail: { wind: (m) => `gusts near ${m.maxGustMph} miles per hour`, fire: () => "dry and gusty hours", heat: (m) => `heat near ${m.maxApparentF} degrees`, cold: (m) => `lows near ${m.minTempF} degrees`, flood: () => "heavy rain" },
    limits: "This service cannot see your utility's shutoff decisions. For official shutoff notices, check your utility. In an emergency, call 9 1 1.",
  },
  es: {
    intro: (place) => `QuietForecast para ${place}.`,
    calm: "No se espera nada grave en los próximos tres días.",
    age: (h) => (h < 1 ? "El pronóstico se actualizó en la última hora." : `El pronóstico se actualizó hace unas ${h} horas.`),
    power: {
      low: "Electricidad: riesgo bajo de apagones.",
      elevated: (w, why) => `Electricidad: algo de riesgo de apagones ${w}, por ${why}.`,
      high: (w, why) => `Electricidad: riesgo alto de apagones ${w}, por ${why}. Cargue su teléfono y sus aparatos médicos ahora.`,
    },
    heat: { low: null, elevated: (w, f) => `Calor: hará calor ${w}, con sensación de ${f} grados. Tome agua y manténgase fresco.`, high: (w, f) => `Calor: calor peligroso ${w}, con sensación de ${f} grados. Busque un lugar fresco.` },
    cold: { low: null, elevated: (w, f) => `Frío: hará frío ${w}, hasta ${f} grados.`, high: (w, f) => `Frío: mucho frío ${w}, hasta ${f} grados. Si se va la luz, puede quedarse sin calefacción.` },
    flood: { low: null, elevated: (w) => `Inundaciones: posibles inundaciones ${w}. Evite calles inundadas.`, high: (w) => `Inundaciones: hay o habrá inundaciones ${w}. No camine ni maneje por el agua.` },
    unsure: (name, reason) => `${name}: no estoy seguro. ${reason} Revise las alertas oficiales.`,
    reasons: {
      "numbers-only": (detail) => `Los números del pronóstico muestran ${detail}, pero no hay aviso oficial.`,
      "no-data": () => "No pude obtener suficientes datos.",
      "alerts-missing": () => "No pude leer las alertas oficiales.",
      stale: () => "Los datos del pronóstico son viejos.",
      generic: () => "Las señales no coinciden.",
    },
    names: { power: "Electricidad", heat: "Calor", cold: "Frío", flood: "Inundaciones" },
    why: { wind: "viento fuerte", fire: "tiempo seco y con ráfagas, que puede causar cortes preventivos de luz", winter: "una tormenta de invierno" },
    detail: { wind: (m) => `ráfagas de unas ${m.maxGustMph} millas por hora`, fire: () => "horas secas y con ráfagas", heat: (m) => `calor de unos ${m.maxApparentF} grados`, cold: (m) => `mínimas de unos ${m.minTempF} grados`, flood: () => "lluvia fuerte" },
    limits: "Este servicio no puede ver las decisiones de corte de su compañía de luz. Para avisos oficiales, consulte a su compañía de luz. En una emergencia, llame al 9 1 1.",
  },
  zh: {
    intro: (place) => `QuietForecast，${place}。`,
    calm: "未来三天没有需要特别注意的天气。",
    age: (h) => (h < 1 ? "预报在一小时内更新过。" : `预报大约在 ${h} 小时前更新。`),
    power: {
      low: "停电：风险低。",
      elevated: (w, why) => `停电：${w}有一定停电风险，原因是${why}。`,
      high: (w, why) => `停电：${w}停电风险高，原因是${why}。请现在给手机和医疗设备充电。`,
    },
    heat: { low: null, elevated: (w, f) => `高温：${w}较热，体感约 ${f} 华氏度。请多喝水，注意防暑。`, high: (w, f) => `高温：${w}有危险高温，体感约 ${f} 华氏度。请提前想好去哪里避暑。` },
    cold: { low: null, elevated: (w, f) => `低温：${w}较冷，最低约 ${f} 华氏度。`, high: (w, f) => `低温：${w}很冷，最低约 ${f} 华氏度。如果停电，可能会没有暖气。` },
    flood: { low: null, elevated: (w) => `洪水：${w}可能有积水或洪水，请避开积水路段。`, high: (w) => `洪水：${w}已有或将有洪水，不要涉水步行或开车。` },
    unsure: (name, reason) => `${name}：我不确定。${reason}请查看官方预警。`,
    reasons: {
      "numbers-only": (detail) => `预报数据显示${detail}，但没有官方预警。`,
      "no-data": () => "我没能拿到足够的预报数据。",
      "alerts-missing": () => "我没能读取官方预警。",
      stale: () => "预报数据已经过时。",
      generic: () => "几个信号互相矛盾。",
    },
    names: { power: "停电", heat: "高温", cold: "低温", flood: "洪水" },
    why: { wind: "大风", fire: "干燥大风天气，可能导致电力公司预防性断电", winter: "冬季风暴" },
    detail: { wind: (m) => `阵风约每小时 ${m.maxGustMph} 英里`, fire: () => "有干燥大风时段", heat: (m) => `体感约 ${m.maxApparentF} 华氏度`, cold: (m) => `最低约 ${m.minTempF} 华氏度`, flood: () => "强降雨" },
    limits: "本服务看不到电力公司的断电决定。官方断电通知请以电力公司为准。紧急情况请拨打 911。",
  },
};

export const LANGS = Object.keys(T);

function reasonFor(h, a, L) {
  if (!a.alertsOk) return L.reasons["alerts-missing"]();
  if (h.basis === "no-data") return L.reasons["no-data"]();
  if (h.basis === "numbers-only") {
    const key = h.hazard === "power" ? h.drivers?.[0] || "wind" : h.hazard;
    return L.reasons["numbers-only"](L.detail[key](a.metrics || {}));
  }
  const ageH = a.metrics?.updateTime ? (Date.parse(a.generatedAt) - Date.parse(a.metrics.updateTime)) / 3600e3 : null;
  if (ageH != null && ageH > 12) return L.reasons.stale();
  return L.reasons.generic();
}

/**
 * Returns [{ kind, text, cue }] — cue is the earcon to play before the line
 * ("calm" | "elevated" | "high" | "uncertain" | null).
 */
export function buildBriefing(a, { lang = "en", placeName = "your area", tz = "America/Los_Angeles" } = {}) {
  const L = T[lang] || T.en;
  const now = new Date(a.generatedAt);
  const lines = [{ kind: "intro", text: L.intro(placeName), cue: a.headline }];
  const H = a.hazards;

  // Power is always spoken.
  const p = H.power;
  if (p.gated) lines.push({ kind: "power", text: L.unsure(L.names.power, reasonFor(p, a, L)), cue: "uncertain" });
  else if (p.tier === "low") lines.push({ kind: "power", text: L.power.low, cue: null });
  else {
    const why = (p.drivers.length ? p.drivers : ["wind"]).map((d) => L.why[d]).join(lang === "zh" ? "和" : lang === "es" ? " y " : " and ");
    lines.push({ kind: "power", text: L.power[p.tier](when(p.peakAt, now, tz, lang), why), cue: p.tier });
  }

  // Other hazards: spoken only when they matter or when we are unsure.
  for (const key of ["heat", "cold", "flood"]) {
    const h = H[key];
    if (h.gated && h.tier !== "low") {
      lines.push({ kind: key, text: L.unsure(L.names[key], reasonFor(h, a, L)), cue: "uncertain" });
    } else if (!h.gated && h.tier !== "low") {
      const m = a.metrics || {};
      const t = key === "heat" ? m.maxApparentAt : key === "cold" ? m.minTempAt : null;
      const w = when(h.peakAt || t, now, tz, lang);
      const val = key === "heat" ? m.maxApparentF : key === "cold" ? m.minTempF : null;
      lines.push({ kind: key, text: L[key][h.tier](w, val), cue: h.tier });
    }
  }

  if (lines.length === 2 && p.tier === "low" && !p.gated) lines.push({ kind: "calm", text: L.calm, cue: null });

  if (a.metrics?.updateTime) {
    const ageH = Math.max(0, Math.round((Date.parse(a.generatedAt) - Date.parse(a.metrics.updateTime)) / 3600e3));
    lines.push({ kind: "age", text: L.age(ageH), cue: null });
  }
  lines.push({ kind: "limits", text: L.limits, cue: null });
  return lines;
}
