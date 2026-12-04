// Keyboard + mouse input for SIGNAL OF HALCYON REACH.
// Keyboard: WASD / arrows = thrust, E (hold) = scan, Esc = pause,
// Enter = launch, R = restart. Mouse: click a site (world or minimap)
// to ping it — route line + distance/fuel estimate appear.
import { VIEW, WORLD, SCAN, HUD_LAYOUT } from './config.js';
import { cameraFor } from './render.js';

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyE: 'scan',
};

export function createInput(canvas, world, hooks) {
  const keys = new Set();
  let mouse = { x: 0, y: 0 };

  function onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === 'Escape') { hooks.onPause(); return; }
    if (e.code === 'Enter') { hooks.onLaunch(); return; }
    if (e.code === 'KeyR') { hooks.onRestart(); return; }
    if (e.code === 'KeyM') { hooks.onMute(); return; }
    const action = KEYMAP[e.code];
    if (action) keys.add(action);
  }

  function onKeyUp(e) {
    const action = KEYMAP[e.code];
    if (action) keys.delete(action);
  }

  function onClick(e) {
    const rect = canvas.getBoundingClientRect();
    mouse = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    hooks.onPing(mouse.x, mouse.y);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('click', onClick);

  return {
    // Thrust vector for this frame, from held keys.
    thrust() {
      let tx = 0;
      let ty = 0;
      if (keys.has('left')) tx -= 1;
      if (keys.has('right')) tx += 1;
      if (keys.has('up')) ty -= 1;
      if (keys.has('down')) ty += 1;
      return { tx, ty };
    },
    scanning() {
      return keys.has('scan');
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('click', onClick);
    },
  };
}

// Convert a screen click to a world position (or a minimap click to a
// site ping). Returns the site to ping, or null.
export function siteAtClick(world, sx, sy) {
  // Minimap occupies the top-right 200x133 panel (below the compass
  // strip — HUD_LAYOUT.top, shared with render.js).
  const mw = 200;
  const mh = 133;
  const mx = VIEW.width - mw - 12;
  const my = HUD_LAYOUT.top;
  if (sx >= mx && sx <= mx + mw && sy >= my && sy <= my + mh) {
    const wx = ((sx - mx) / mw) * WORLD.width;
    const wy = ((sy - my) / mh) * WORLD.height;
    let best = null;
    let bestD = Infinity;
    for (const s of world.sites) {
      const d = Math.hypot(wx - s.x, wy - s.y);
      if (d < bestD) { best = s; bestD = d; }
    }
    return bestD < 260 ? best : null;
  }
  // World click: nearest site within its radius + margin.
  const cam = cameraFor(world);
  const wx = sx + cam.x;
  const wy = sy + cam.y;
  let best = null;
  let bestD = Infinity;
  for (const s of world.sites) {
    const d = Math.hypot(wx - s.x, wy - s.y);
    if (d < s.radius + 40 && d < bestD) { best = s; bestD = d; }
  }
  return best;
}

export { SCAN };
