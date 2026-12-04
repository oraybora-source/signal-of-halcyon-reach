// Boot + main loop for SIGNAL OF HALCYON REACH.
// Normal mode: live play at 1280x720, requestAnimationFrame.
// Shot mode (?shot=start|play|end&seed=N): stage the scene once from
// the real rules, then render that frozen frame — the same seed always
// gives the same screenshot, with no player input.
import { VIEW, STEP } from './config.js';
import { createWorld, stepWorld, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_WON, SCREEN_LOST } from './world.js';
import { drawWorld } from './render.js';
import { createInput, siteAtClick } from './input.js';
import { stageShot } from './shots.js';
import { initAudio, toggleMute, updateAudio, audioState } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  canvas.style.width = `${Math.floor(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.height * scale)}px`;
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number.parseInt(params.get('seed') || '1', 10) || 1;

let world;
let input = null;

if (shotName) {
  // Shot mode: deterministic staged frame, frozen for capture.
  const staged = stageShot(shotName, seed);
  world = staged.world;
  drawWorld(ctx, world);
  statusEl.textContent = `Shot ${shotName}: ${world.screen}, score ${world.score}, discoveries ${world.discoveries}/6.`;
  // Keep redrawing the same frozen frame so resizes do not blank it.
  window.requestAnimationFrame(function redraw() {
    drawWorld(ctx, world);
    window.requestAnimationFrame(redraw);
  });
} else {
  world = createWorld(seed);
  input = createInput(canvas, world, {
    onLaunch() {
      initAudio();
      if (world.screen === SCREEN_TITLE) {
        world.screen = SCREEN_PLAY;
        statusEl.textContent = 'Survey started. Fly to VESSA DRIFT and hold E to scan.';
      }
    },
    onPause() {
      if (world.screen === SCREEN_PLAY) world.screen = SCREEN_PAUSED;
      else if (world.screen === SCREEN_PAUSED) world.screen = SCREEN_PLAY;
    },
    onRestart() {
      initAudio();
      if (world.screen === SCREEN_WON || world.screen === SCREEN_LOST || world.screen === SCREEN_PAUSED) {
        const keepSeed = world.seed;
        world = createWorld(keepSeed);
        world.screen = SCREEN_PLAY;
        statusEl.textContent = 'Survey restarted.';
      }
    },
    onPing(sx, sy) {
      initAudio();
      if (world.screen !== SCREEN_PLAY) return;
      const site = siteAtClick(world, sx, sy);
      if (site && site.scannable) {
        world.pingedSiteId = site.id;
        statusEl.textContent = `Pinged ${site.name}.`;
      }
    },
    onMute() {
      initAudio();
      const m = toggleMute();
      statusEl.textContent = m ? 'Audio muted.' : 'Audio on.';
    },
  });

  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (world.screen === SCREEN_PLAY && input) {
      acc += dt;
      while (acc >= STEP) {
        const t = input.thrust();
        stepWorld(world, { tx: t.tx, ty: t.ty, scan: input.scanning() }, STEP);
        acc -= STEP;
        if (world.screen !== SCREEN_PLAY) break;
      }
    }
    updateAudio(world);
    drawWorld(ctx, world);
    window.requestAnimationFrame(frame);
  }
  window.requestAnimationFrame(frame);
}

// Exposed for debugging and for automated capture checks.
window.__halcyon = {
  get world() { return world; },
  get audio() { return audioState(); },
  seed,
};
