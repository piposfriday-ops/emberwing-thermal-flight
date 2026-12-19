// Tiny WebAudio cockpit: engine hum tracks throttle, chimes mark events.
// Everything is synthesised locally; no audio files, no network.

let ctx = null;
let engineOsc = null;
let engineGain = null;
let windGain = null;

export function startAudio() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();

  engineOsc = ctx.createOscillator();
  engineOsc.type = "sawtooth";
  engineOsc.frequency.value = 62;
  const engineFilter = ctx.createBiquadFilter();
  engineFilter.type = "lowpass";
  engineFilter.frequency.value = 420;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0.0;
  engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
  engineOsc.start();

  const noiseLen = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
  const wind = ctx.createBufferSource();
  wind.buffer = buffer;
  wind.loop = true;
  const windFilter = ctx.createBiquadFilter();
  windFilter.type = "bandpass";
  windFilter.frequency.value = 900;
  windGain = ctx.createGain();
  windGain.gain.value = 0.0;
  wind.connect(windFilter).connect(windGain).connect(ctx.destination);
  wind.start();
}

export function updateAudio(throttle, speed, inThermal, muted) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const hum = muted ? 0 : 0.015 + throttle * 0.05;
  engineGain.gain.setTargetAtTime(hum, t, 0.12);
  engineOsc.frequency.setTargetAtTime(52 + throttle * 88 + speed * 0.22, t, 0.12);
  const wind = muted ? 0 : Math.min(0.09, speed / 1400) + (inThermal ? 0.045 : 0);
  windGain.gain.setTargetAtTime(wind, t, 0.2);
}

function tone(freq, dur, type = "sine", vol = 0.16, slideTo = null) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export function chimeRing() { tone(880, 0.22); setTimeout(() => tone(1318, 0.3), 90); }
export function chimeThermal() { tone(523, 0.35, "sine", 0.13, 784); }
export function chimeLand() { tone(392, 0.25); setTimeout(() => tone(587, 0.4), 120); }
export function buzzStall() { tone(185, 0.18, "square", 0.07); }
export function thudCrash() { tone(90, 0.6, "triangle", 0.3, 38); }
export function fanfare() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.42), i * 140)); }
