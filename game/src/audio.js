// WebAudio synth SFX for SIGNAL OF HALCYON REACH (Stage 6, DEF-G4-22).
// No audio files, no network — every sound is synthesised from
// oscillators / a generated noise buffer. The context is created
// lazily on the first user gesture (autoplay policy); every call is
// a no-op until then, and audio never feeds back into the world
// state, so determinism of ?shot= captures is untouched.
// Scope "Penting": thrust loop, scan loop, discovery chime, warning
// beeps, hit thud, win/lose stingers. Background music is CUT (see
// stage5/revisions.md): nice-to-have, and a loop would need a mute
// + ducking design this run does not have time to prove.
import { makeRng } from './rng.js';
let actx = null;
let master = null;
let muted = false;
let thrustOsc = null;
let thrustGain = null;
let scanOsc = null;
let scanGain = null;
let noiseBuf = null;
const played = []; // names of SFX fired, for verification (capped)
let prev = null; // previous world snapshot for edge detection

function ensure() {
  if (actx) return true;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    actx = new AC();
    master = actx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(actx.destination);
    noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.25, actx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    // Seeded noise (never Math.random — the bounty forbids it in game
    // code, and audio must not be the one place that breaks the rule).
    const nrng = makeRng(0xC0FFEE);
    for (let i = 0; i < data.length; i += 1) data[i] = nrng() * 2 - 1;
    return true;
  } catch {
    actx = null;
    return false;
  }
}

export function initAudio() {
  if (ensure() && actx.state === 'suspended') {
    actx.resume().catch(() => {});
  }
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function audioState() {
  return {
    created: actx !== null,
    state: actx ? actx.state : 'none',
    muted,
    played: played.slice(-12),
  };
}

function note(freq, dur, type, vol, delay = 0) {
  if (!actx) return;
  const t0 = actx.currentTime + delay;
  const osc = actx.createOscillator();
  const g = actx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function thud() {
  if (!actx) return;
  const t0 = actx.currentTime;
  const osc = actx.createOscillator();
  const g = actx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(110, t0);
  osc.frequency.exponentialRampToValueAtTime(45, t0 + 0.18);
  g.gain.setValueAtTime(0.3, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + 0.25);
  const src = actx.createBufferSource();
  src.buffer = noiseBuf;
  const ng = actx.createGain();
  ng.gain.setValueAtTime(0.18, t0);
  ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
  src.connect(ng);
  ng.connect(master);
  src.start(t0);
}

function fire(name) {
  if (!actx || muted) return;
  played.push(name);
  if (played.length > 40) played.shift();
  switch (name) {
    case 'discovery':
      note(784, 0.35, 'sine', 0.16);
      note(1046, 0.5, 'sine', 0.14, 0.09);
      break;
    case 'scan-start':
      note(660, 0.12, 'sine', 0.08);
      break;
    case 'hit':
      thud();
      break;
    case 'warning':
      note(220, 0.12, 'square', 0.07);
      note(220, 0.12, 'square', 0.07, 0.18);
      break;
    case 'canister':
      note(523, 0.12, 'triangle', 0.1);
      note(659, 0.18, 'triangle', 0.1, 0.07);
      break;
    case 'win':
      [523, 659, 784, 1046].forEach((f, i) => note(f, 0.5, 'sine', 0.14, i * 0.12));
      break;
    case 'lose':
      [392, 311, 233].forEach((f, i) => note(f, 0.45, 'sine', 0.13, i * 0.16));
      break;
    default:
      break;
  }
}

function setThrust(on) {
  if (!actx) return;
  if (on && !thrustOsc) {
    thrustOsc = actx.createOscillator();
    thrustOsc.type = 'sawtooth';
    thrustOsc.frequency.value = 55;
    const lp = actx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    thrustGain = actx.createGain();
    thrustGain.gain.value = 0;
    thrustOsc.connect(lp);
    lp.connect(thrustGain);
    thrustGain.connect(master);
    thrustOsc.start();
    thrustGain.gain.setTargetAtTime(0.05, actx.currentTime, 0.08);
  } else if (!on && thrustOsc) {
    const osc = thrustOsc;
    const g = thrustGain;
    thrustOsc = null;
    thrustGain = null;
    g.gain.setTargetAtTime(0, actx.currentTime, 0.08);
    setTimeout(() => { try { osc.stop(); } catch { /* already stopped */ } }, 400);
  }
}

function setScan(on) {
  if (!actx) return;
  if (on && !scanOsc) {
    scanOsc = actx.createOscillator();
    scanOsc.type = 'sine';
    scanOsc.frequency.value = 660;
    scanGain = actx.createGain();
    scanGain.gain.value = 0;
    scanOsc.connect(scanGain);
    scanGain.connect(master);
    scanOsc.start();
    scanGain.gain.setTargetAtTime(0.035, actx.currentTime, 0.1);
  } else if (!on && scanOsc) {
    const osc = scanOsc;
    const g = scanGain;
    scanOsc = null;
    scanGain = null;
    g.gain.setTargetAtTime(0, actx.currentTime, 0.1);
    setTimeout(() => { try { osc.stop(); } catch { /* already stopped */ } }, 400);
  }
}

// Called every frame from main.js. Diffs world state and fires the
// matching SFX; loops (thrust/scan) follow the live state. Safe to
// call before any gesture (no-ops until initAudio runs).
export function updateAudio(world) {
  if (!actx) return;
  const snap = {
    thrusting: world.ship.thrusting,
    scanning: !!world.scan,
    discoveries: world.discoveries,
    hits: world.stats.hits,
    canisters: world.stats.canisters,
    screen: world.screen,
    lowFuel: world.ship.fuel <= 20,
    stormWarn: world.storm.active && world.ship.x - world.storm.frontX < 600,
  };
  if (!prev) {
    prev = snap;
    setThrust(snap.thrusting);
    setScan(snap.scanning);
    return;
  }
  if (snap.thrusting !== prev.thrusting) setThrust(snap.thrusting);
  if (snap.scanning !== prev.scanning) {
    setScan(snap.scanning);
    if (snap.scanning) fire('scan-start');
  }
  if (snap.discoveries > prev.discoveries) fire('discovery');
  if (snap.hits > prev.hits) fire('hit');
  if (snap.canisters > prev.canisters) fire('canister');
  if (!prev.lowFuel && snap.lowFuel) fire('warning');
  if (!prev.stormWarn && snap.stormWarn) fire('warning');
  if (snap.screen !== prev.screen) {
    if (snap.screen === 'won') fire('win');
    if (snap.screen === 'lost') fire('lose');
  }
  prev = snap;
}
