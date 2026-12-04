// Deterministic screenshot staging for
// ?shot=start|play|scan|end|storm|lose-fuel|lose-hull|lose-time&seed=N.
// Each scene plays the real rules forward from a fresh world at a
// fixed 1/60 step, steered by a simple autopilot (steer toward the
// next target, brake into scan range, hold E, grab a canister when
// fuel runs low, keep ahead of the storm). The same seed always
// gives the same frame — no input, no wall-clock randomness.
// This mirrors the starter's shots.json pattern in structure only;
// every line here is written for this game.
// Stage 5 added storm + the three lose screens (DEFECT-05 /
// DEF-G4-04): lose-time fast-forwards the mission clock to 299 s
// (documented in the scene itself) because the storm kills the ship
// first in normal play — see stage5/revisions.md, DEF-G4-07.
import { STEP, SCAN, FUEL, SHIP, STORM } from './config.js';
import { createWorld, stepWorld, distance, siteById, SCREEN_TITLE, SCREEN_PLAY, SCREEN_WON, SCREEN_LOST } from './world.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 60; // cap; stops early on first discovery
const END_SECONDS = 400; // cap; stops early on win/lose
const STORM_SECONDS = 150; // freeze with the front mid-map
const LOSE_SECONDS = 400; // cap; stops early on lose

// Autopilot: returns a thrust vector + scan flag for the current state.
// `allowScan` is false for the title scene (fly, never scan).
function autopilot(world, allowScan) {
  const ship = world.ship;
  const speed = Math.hypot(ship.vx, ship.vy);

  // If a scan channel is open, hold position: cancel velocity.
  if (world.scan) {
    return { tx: -ship.vx / SHIP.maxSpeed, ty: -ship.vy / SHIP.maxSpeed, scan: true };
  }

  // Pick a target: canister when fuel is low, else next unscanned site.
  let target = null;
  if (ship.fuel < 55) {
    let bestD = Infinity;
    for (const c of world.canisters) {
      if (c.taken) continue;
      const d = distance(ship.x, ship.y, c.x, c.y);
      if (d < bestD) { bestD = d; target = { x: c.x, y: c.y, radius: 40 }; }
    }
  }
  if (!target) {
    for (const site of world.sites) {
      if (!site.scannable || site.discovered) continue;
      if (site.isFinal && world.discoveries < 4) continue;
      target = site;
      break;
    }
  }
  if (!target) return { tx: 0, ty: 0, scan: false };

  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;

  // Desired speed: full far away, slow near a scannable site so the
  // channel can open (must be <= 80 px/s inside 200 px).
  let want = SHIP.maxSpeed;
  if (target.scannable) {
    if (dist < 260) want = 45;
    else if (dist < 500) want = 110;
  } else if (dist < 120) {
    want = 40;
  }

  // Keep ahead of the storm front when it is close behind.
  let biasX = 0;
  if (world.storm.active && ship.x - world.storm.frontX < 320) biasX = 0.8;

  // Desired velocity minus current velocity = thrust direction.
  let tx = nx * want + biasX * SHIP.maxSpeed * 0.4 - ship.vx;
  let ty = ny * want - ship.vy;
  const m = Math.hypot(tx, ty);
  if (m > SHIP.maxSpeed) { tx /= m; ty /= m; }
  else { tx /= SHIP.maxSpeed; ty /= SHIP.maxSpeed; }

  // Scan when in range and slow enough — but only when the target is
  // the nearest scannable site in range, so the run does not scan a
  // bystander site it merely flies past (KORVAC sits ~100 px off the
  // HOME → VESSA flight line; see prototype-review.md DEFECT-01).
  let scan = false;
  if (allowScan && target.scannable && dist <= SCAN.radius && speed <= SCAN.maxSpeed) {
    let nearest = target;
    let nearestD = dist;
    for (const site of world.sites) {
      if (!site.scannable || site.discovered) continue;
      if (site.isFinal && world.discoveries < 4) continue;
      const d = distance(ship.x, ship.y, site.x, site.y);
      if (d <= SCAN.radius && d < nearestD) { nearest = site; nearestD = d; }
    }
    if (nearest === target) {
      scan = true;
      tx = -ship.vx / SHIP.maxSpeed;
      ty = -ship.vy / SHIP.maxSpeed;
    }
  }
  return { tx, ty, scan };
}

// `input` is either a steering function (world) => {tx,ty,scan}, or a
// boolean allowScan for the autopilot (false = fly, never scan).
function runSteps(world, seconds, stopWhen, input) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.screen !== SCREEN_PLAY) break;
    const step = typeof input === 'function' ? input(world) : autopilot(world, input !== false);
    stepWorld(world, step, STEP);
    if (stopWhen && stopWhen(world)) break;
  }
}

// Stage the named scene and return the screen to draw over it.
// Unknown names fall back to 'start'.
export function stageShot(name, seed) {
  const world = createWorld(seed);
  world.screen = SCREEN_PLAY;
  if (name === 'play') {
    runSteps(world, PLAY_SECONDS, (w) => w.discoveries >= 1 && !w.scan);
    // Let the discovery burst + moment text settle for a few frames.
    for (let i = 0; i < 18 && world.screen === SCREEN_PLAY; i += 1) {
      stepWorld(world, { tx: 0, ty: 0, scan: false }, STEP);
    }
    return { world, screen: SCREEN_PLAY };
  }
  if (name === 'scan') {
    // Freeze mid-channel (~50% through the first scan) so the scan
    // ring, circular progress and site label are all visible at once.
    runSteps(world, PLAY_SECONDS,
      (w) => w.scan && w.scan.progress / w.scan.duration >= 0.5);
    return { world, screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    runSteps(world, END_SECONDS, (w) => w.screen === SCREEN_WON || w.screen === SCREEN_LOST);
    // Freeze the frame clean: the win flash has served its purpose and
    // would otherwise wash out the whole capture; the end panel
    // already carries the moment title.
    world.flash = 0;
    if (world.screen === SCREEN_WON && world.moment) world.moment.life = 3.0;
    return { world, screen: world.screen };
  }
  if (name === 'storm') {
    // Stage 5 (DEFECT-05): fly toward PYRA, then hold position until
    // t=150 — the storm front is mid-map, the banner is live, and the
    // ship is ahead of the front. All from the real rules.
    runSteps(world, STORM_SECONDS, (w) => w.time >= STORM_SECONDS, (w) => {
      const s = w.ship;
      if (w.time < 8) {
        const dx = 1500 - s.x;
        const dy = 450 - s.y;
        const d = Math.hypot(dx, dy) || 1;
        let ux = (dx / d) * 170 - s.vx;
        let uy = (dy / d) * 170 - s.vy;
        const m = Math.hypot(ux, uy);
        if (m > 170) { ux /= m; uy /= m; } else { ux /= 170; uy /= 170; }
        return { tx: ux, ty: uy, scan: false };
      }
      return { tx: -s.vx / 170, ty: -s.vy / 170, scan: false };
    });
    world.flash = 0;
    return { world, screen: SCREEN_PLAY };
  }
  if (name === 'lose-fuel') {
    // Thrust east non-stop, never scanning, never collecting: fuel
    // runs out mid-map and the ship strands.
    runSteps(world, LOSE_SECONDS, (w) => w.screen !== SCREEN_PLAY,
      () => ({ tx: 1, ty: 0, scan: false }));
    world.flash = 0;
    return { world, screen: world.screen };
  }
  if (name === 'lose-hull') {
    // Idle at HOME until the storm kills the ship.
    runSteps(world, LOSE_SECONDS, (w) => w.screen !== SCREEN_PLAY,
      () => ({ tx: 0, ty: 0, scan: false }));
    world.flash = 0;
    return { world, screen: world.screen };
  }
  if (name === 'lose-time') {
    // SIGNAL LOST cannot be reached in normal play — the storm kills
    // the ship first (see stage5/revisions.md, DEF-G4-07: the timer
    // is a backstop, the storm is the effective clock). To prove the
    // screen itself renders from real state, the mission clock is
    // fast-forwarded to 299 s with a healthy ship; stepWorld then
    // fires the timer loss itself (hull still > 0 at t=300).
    runSteps(world, 10, null, (w) => {
      const s = w.ship;
      return { tx: -s.vx / 170, ty: -s.vy / 170, scan: false };
    });
    world.time = 299.0;
    world.storm.active = true;
    world.storm.frontX = (299.0 - STORM.startAt) * STORM.speed;
    runSteps(world, 5, (w) => w.screen !== SCREEN_PLAY,
      () => ({ tx: 0, ty: 0, scan: false }));
    world.flash = 0;
    return { world, screen: world.screen };
  }
  // start: fly a little toward the first site, then show the title.
  // No scanning here — the title scene is a calm establishing frame.
  runSteps(world, START_SECONDS, null, false);
  world.screen = SCREEN_TITLE;
  return { world, screen: SCREEN_TITLE };
}

export { SCREEN_TITLE, SCREEN_PLAY, SCREEN_WON, SCREEN_LOST };
