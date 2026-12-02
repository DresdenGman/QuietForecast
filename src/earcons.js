// Marimba-style earcons, synthesized with WebAudio (no audio files).
//
// A marimba bar rings with a fundamental plus a strong partial two octaves up
// (4x), and a short knock at the strike. That is what `strike` imitates.
//
// "uncertain" is a ROLL on one note: on a marimba you cannot sustain a note,
// so players hold it by rolling. A held, unresolved note = "I am not sure".

let ctx = null;
function audio() {
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function strike(c, freq, at, vel = 0.6) {
  const out = c.createGain();
  out.connect(c.destination);
  const decay = 0.25 + 380 / freq; // low bars ring longer
  out.gain.setValueAtTime(0.0001, at);
  out.gain.exponentialRampToValueAtTime(0.5 * vel, at + 0.004);
  out.gain.exponentialRampToValueAtTime(0.0001, at + decay);

  const partials = [
    [1, 1, decay],
    [4, 0.22, decay * 0.35],
    [9.9, 0.06, 0.04], // the mallet knock
  ];
  for (const [mult, g, d] of partials) {
    const o = c.createOscillator();
    const pg = c.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(freq * mult, at);
    pg.gain.setValueAtTime(g, at);
    pg.gain.exponentialRampToValueAtTime(0.0001, at + d);
    o.connect(pg).connect(out);
    o.start(at);
    o.stop(at + decay + 0.05);
  }
  return decay;
}

const N = { C3: 130.81, C4: 261.63, D4: 293.66, E4: 329.63, G4: 392.0, C5: 523.25, E5: 659.25, G5: 783.99 };

export const CUES = {
  calm: "Three notes going up: nothing serious expected.",
  elevated: "Two notes rocking back and forth: something to watch.",
  high: "Three low, strong notes: take action.",
  uncertain: "One note held as a roll: I am not sure.",
};

/** Play a cue. Resolves when the sound has finished. */
export function playCue(name) {
  const c = audio();
  if (!c || !CUES[name]) return Promise.resolve();
  const t = c.currentTime + 0.05;
  let end = t;
  if (name === "calm") {
    [N.C5, N.E5, N.G5].forEach((f, i) => (end = Math.max(end, t + i * 0.14 + strike(c, f, t + i * 0.14, 0.45))));
  } else if (name === "elevated") {
    [N.G4, N.E4, N.G4, N.E4].forEach((f, i) => (end = Math.max(end, t + i * 0.17 + strike(c, f, t + i * 0.17, 0.6))));
  } else if (name === "high") {
    strike(c, N.C3, t, 0.8);
    [0, 0.22, 0.44].forEach((d) => (end = Math.max(end, t + d + strike(c, N.C4, t + d, 0.95))));
  } else if (name === "uncertain") {
    const len = 1.5, step = 0.065;
    for (let x = 0; x < len; x += step) {
      const shape = Math.sin((Math.PI * x) / len); // swell, then fade: a fermata
      strike(c, N.D4, t + x, 0.12 + 0.45 * shape);
    }
    end = t + len + 0.6;
  }
  return new Promise((r) => setTimeout(r, (end - c.currentTime) * 1000));
}
