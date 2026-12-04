// World state + simulation step for SIGNAL OF HALCYON REACH.
// Pure simulation: no DOM, no canvas here — render.js draws this state.
// All numbers come from config.js (binding Stage 2 numbers).
import {
  WORLD, SHIP, FUEL, SCAN, MISSION, STORM, ASTEROID, CANISTER, HOME,
  SITES, CANISTERS, COMPANIONS, SCORE, MOMENTS, STEP,
} from './config.js';
import { makeRng, floatInRange, intInRange } from './rng.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WON = 'won';
export const SCREEN_LOST = 'lost';

// How many asteroids drift in the mid/outer field (authored count).
const ASTEROID_COUNT = 10;

function distance(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

// Build a fresh world from a seed. Asteroid placement, starfield and
// nebulae are all drawn from this seed so ?shot= is reproducible.
export function createWorld(seed) {
  const rng = makeRng(seed);
  const sites = SITES.map((s) => ({
    ...s,
    discovered: false,
    seed: rng(),
  }));

  // Asteroids: keep clear of the Home safe zone and of every site.
  const asteroids = [];
  let guard = 0;
  while (asteroids.length < ASTEROID_COUNT && guard < 400) {
    guard += 1;
    const x = floatInRange(rng, 80, WORLD.width - 80);
    const y = floatInRange(rng, 80, WORLD.height - 80);
    if (distance(x, y, 400, 800) < HOME.safeRadius + 60) continue;
    if (sites.some((s) => distance(x, y, s.x, s.y) < s.radius + 90)) continue;
    if (asteroids.some((a) => distance(x, y, a.x, a.y) < 120)) continue;
    const angle = rng() * Math.PI * 2;
    const speed = floatInRange(rng, ASTEROID.driftMin, ASTEROID.driftMax);
    const verts = [];
    const count = intInRange(rng, 7, 9);
    for (let i = 0; i < count; i += 1) {
      verts.push(floatInRange(rng, 0.72, 1.18));
    }
    asteroids.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: floatInRange(rng, 14, 26),
      verts,
      rot: rng() * Math.PI * 2,
      rotSpeed: floatInRange(rng, -0.25, 0.25),
      warned: false,
      hitCooldown: 0,
    });
  }

  // Starfield: three parallax layers, positions in a 1280x720 tile.
  // Stage 5 (DEF-G4-05): counts raised 70/46/26 → 84/56/32 so the
  // space between sites reads less empty.
  const stars = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const count = [84, 56, 32][layer];
    for (let i = 0; i < count; i += 1) {
      stars.push({
        x: rng() * 1280,
        y: rng() * 720,
        layer,
        size: [1.1, 1.7, 2.4][layer],
        twinkle: rng() * Math.PI * 2,
      });
    }
  }

  // Nebula blobs in world space (dim, decorative only).
  // Stage 5 (DEF-G4-05): 7 → 10 blobs, alpha 0.10–0.20 → 0.18–0.32 —
  // the Stage 4 nebulae were too faint to register as presence.
  const nebulae = [];
  const nebulaColors = ['#1B3A5C', '#2A1B4E', '#14324A', '#3A1B3D'];
  for (let i = 0; i < 10; i += 1) {
    nebulae.push({
      x: floatInRange(rng, 150, WORLD.width - 150),
      y: floatInRange(rng, 150, WORLD.height - 150),
      radius: floatInRange(rng, 220, 420),
      color: nebulaColors[i % nebulaColors.length],
      alpha: floatInRange(rng, 0.18, 0.32),
    });
  }

  // Companion props (Stage 5, DEF-G4-05): authored positions from
  // config.js; each carries a per-prop seed for its drawn details.
  const companions = COMPANIONS.map((c) => ({
    ...c, taken: false, seed: rng(),
  }));

  return {
    seed,
    rng,
    time: 0,
    screen: SCREEN_TITLE,
    ship: {
      x: 400, y: 800, vx: 0, vy: 0, angle: 0,
      hull: SHIP.hullMax, fuel: FUEL.start, thrusting: false,
      squash: 0, // seconds of hit-squash remaining (Stage 6, BEDAH-04)
    },
    score: 0,
    ore: 0,
    data: 0,
    discoveries: 0,
    sites,
    asteroids,
    canisters: CANISTERS.map((c) => ({ ...c, taken: false })),
    companions,
    storm: { frontX: -9999, active: false, warned: false },
    scan: null, // { siteId, progress, duration }
    pingedSiteId: 'vessa', // first site is auto-pinged (onboarding)
    log: [
      {
        text: 'MISSION START — Find THE SIGNAL.',
        kind: 'info', time: 0, fresh: false,
      },
      {
        text: 'VESSA DRIFT pinged — 500 px from HOME BASE.',
        kind: 'hint', time: 0, fresh: false,
      },
    ],
    particles: [],
    floaters: [], // { x, y, text, life, color } — world-space popups
    moment: null, // { text, life } — named moment, centre frame
    flash: 0, // 0..1 white/gold flash overlay
    shake: 0, // ms of camera shake remaining
    loseReason: '',
    finalRank: '',
    stats: { scans: 0, canisters: 0, hits: 0 },
    stars,
    nebulae,
  };
}

function addLog(world, text, kind) {
  world.log.push({ text, kind, time: world.time, fresh: true });
  if (world.log.length > 7) world.log.shift();
  // Only the newest entry glows; older entries stop glowing.
  for (let i = 0; i < world.log.length - 1; i += 1) world.log[i].fresh = false;
}

function burst(world, x, y, color, count, speed) {
  for (let i = 0; i < count; i += 1) {
    const a = world.rng() * Math.PI * 2;
    const v = floatInRange(world.rng, speed * 0.3, speed);
    world.particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: floatInRange(world.rng, 0.5, 1.1), maxLife: 1.1,
      size: floatInRange(world.rng, 1.5, 3.5), color,
    });
  }
}

function siteById(world, id) {
  return world.sites.find((s) => s.id === id);
}

function signalSite(world) {
  return siteById(world, 'signal');
}

function signalUnlocked(world) {
  return world.discoveries >= 4;
}

function rankFor(score) {
  if (score >= 1500) return 'SIGNALBREAKER';
  if (score >= 1200) return 'MASTER SURVEYOR';
  if (score >= 800) return 'EXPLORER';
  return 'SURVEYOR';
}

function endGame(world, screen, reason) {
  world.screen = screen;
  world.loseReason = reason || '';
  world.scan = null;
  if (screen === SCREEN_WON) {
    const timeBonus = Math.max(0, Math.round((MISSION.timeLimit - world.time) * SCORE.timeBonusPerSecond));
    const fuelBonus = Math.round(world.ship.fuel * SCORE.fuelBonusPerUnit);
    world.score += timeBonus + fuelBonus;
    world.finalRank = rankFor(world.score);
    world.moment = { text: MOMENTS.final, life: 3.0 };
    world.flash = 1;
  }
}

function discover(world, site) {
  site.discovered = true;
  world.stats.scans += 1;
  const isFinal = site.isFinal === true;
  // discoveries counts the 6 survey sites only — the final scan is a
  // separate event, so the log never reads 7/6.
  if (!isFinal) world.discoveries += 1;
  world.score += isFinal ? SCORE.final : SCORE.discovery;
  world.data += 10;
  world.ore += 6;
  burst(world, site.x, site.y, '#FFB454', 42, 190);
  burst(world, site.x, site.y, '#4DD8E6', 26, 130);
  world.floaters.push({
    x: site.x, y: site.y - site.radius - 14,
    text: isFinal ? '+300' : '+100', life: 1.6, color: '#FFB454',
  });
  // Stage 5 (DEF-G4-14): log entries are SHORT (≤48 chars) so they
  // stay readable word-for-word at cover size — the discovery line
  // plus the fragment quote on its own line, instead of one long line.
  if (isFinal) {
    addLog(world, 'THE SIGNAL DECODED — SCAN COMPLETE', 'discovery');
  } else {
    addLog(world, `DISCOVERED — ${site.name} · FRAGMENT ${site.fragmentNo}/6`, 'discovery');
  }
  addLog(world, site.fragmentQuote, 'discovery');
  if (site.hint) addLog(world, site.hint, 'hint');

  if (isFinal) {
    endGame(world, SCREEN_WON, '');
    return;
  }
  if (world.discoveries === 1) {
    world.moment = { text: MOMENTS.first, life: 2.6 };
    world.flash = 0.7;
  } else if (world.discoveries === 4) {
    world.moment = { text: MOMENTS.fourth, life: 2.6 };
    world.flash = 0.7;
    addLog(world, 'THE SIGNAL is open — follow the gold route.', 'info');
  }
}

// One fixed simulation step. `input` is { tx, ty, scan } where tx/ty
// is a thrust vector in [-1, 1] and scan is E held.
export function stepWorld(world, input, dt) {
  if (world.screen !== SCREEN_PLAY) return;
  world.time += dt;
  const ship = world.ship;

  // --- Storm front ---
  if (world.time >= STORM.startAt) {
    world.storm.active = true;
    world.storm.frontX = (world.time - STORM.startAt) * STORM.speed;
    if (!world.storm.warned && ship.x - world.storm.frontX < STORM.warnDistance * 2) {
      world.storm.warned = true;
    }
    // Inside the storm (behind the front): hull drains.
    if (ship.x < world.storm.frontX) {
      ship.hull -= STORM.damagePerSecond * dt;
    }
  }

  // --- Thrust + drift ---
  const mag = Math.hypot(input.tx, input.ty);
  const thrusting = mag > 0.05 && ship.fuel > 0;
  ship.thrusting = thrusting;
  if (thrusting) {
    const nx = input.tx / Math.max(1, mag);
    const ny = input.ty / Math.max(1, mag);
    ship.vx += nx * SHIP.accel * dt;
    ship.vy += ny * SHIP.accel * dt;
    ship.fuel = Math.max(0, ship.fuel - FUEL.burnPerSecond * dt);
    // Thrust flame particles from the stern.
    const backX = ship.x - Math.cos(ship.angle) * 20;
    const backY = ship.y - Math.sin(ship.angle) * 20;
    for (let i = 0; i < 2; i += 1) {
      world.particles.push({
        x: backX + (world.rng() - 0.5) * 6,
        y: backY + (world.rng() - 0.5) * 6,
        vx: -Math.cos(ship.angle) * 90 + (world.rng() - 0.5) * 30,
        vy: -Math.sin(ship.angle) * 90 + (world.rng() - 0.5) * 30,
        life: 0.45, maxLife: 0.45,
        size: floatInRange(world.rng, 1.5, 3), color: '#4DD8E6',
      });
    }
  }
  // Drag: exponential decay (0.6/s), frame-rate independent.
  const dragFactor = Math.exp(-SHIP.drag * dt);
  ship.vx *= dragFactor;
  ship.vy *= dragFactor;
  // Clamp to max speed.
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  // World bounds: soft stop.
  if (ship.x < 24) { ship.x = 24; ship.vx = Math.max(0, ship.vx); }
  if (ship.x > WORLD.width - 24) { ship.x = WORLD.width - 24; ship.vx = Math.min(0, ship.vx); }
  if (ship.y < 24) { ship.y = 24; ship.vy = Math.max(0, ship.vy); }
  if (ship.y > WORLD.height - 24) { ship.y = WORLD.height - 24; ship.vy = Math.min(0, ship.vy); }
  // Face the direction of travel once moving.
  if (speed > 12) ship.angle = Math.atan2(ship.vy, ship.vx);

  // --- Home refuel ---
  const home = siteById(world, 'home');
  if (distance(ship.x, ship.y, home.x, home.y) < HOME.refuelRadius) {
    ship.fuel = FUEL.max;
  }

  // --- Canisters ---
  for (const c of world.canisters) {
    if (!c.taken && distance(ship.x, ship.y, c.x, c.y) < CANISTER.pickupRadius) {
      c.taken = true;
      world.stats.canisters += 1;
      ship.fuel = Math.min(FUEL.max, ship.fuel + CANISTER.fuel);
      burst(world, c.x, c.y, '#FFB454', 16, 90);
      world.floaters.push({ x: c.x, y: c.y - 20, text: '+40 FUEL', life: 1.4, color: '#FFB454' });
      addLog(world, 'FUEL CANISTER collected — +40 FUEL.', 'info');
    }
  }

  // --- Asteroids: drift, bounce, warn, collide ---
  for (const a of world.asteroids) {
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.rot += a.rotSpeed * dt;
    if (a.x < a.radius) { a.x = a.radius; a.vx = Math.abs(a.vx); }
    if (a.x > WORLD.width - a.radius) { a.x = WORLD.width - a.radius; a.vx = -Math.abs(a.vx); }
    if (a.y < a.radius) { a.y = a.radius; a.vy = Math.abs(a.vy); }
    if (a.y > WORLD.height - a.radius) { a.y = WORLD.height - a.radius; a.vy = -Math.abs(a.vy); }
    // Stage 5 (DEF-G4-18): the Home safe zone (400 px) stays free of
    // asteroids for the whole run, not just at spawn — a rock that
    // would drift inside is reflected off the zone boundary (its
    // radial velocity component is reversed, the rock is re-seated
    // on the boundary). Recorded revision: "tanpa asteroid" now
    // means spawn AND drift.
    const dh = distance(a.x, a.y, 400, 800);
    const zoneR = HOME.safeRadius + a.radius;
    if (dh < zoneR) {
      const nx = (a.x - 400) / (dh || 1);
      const ny = (a.y - 800) / (dh || 1);
      a.x = 400 + nx * zoneR;
      a.y = 800 + ny * zoneR;
      const radial = a.vx * nx + a.vy * ny;
      if (radial < 0) {
        a.vx -= 2 * radial * nx;
        a.vy -= 2 * radial * ny;
      }
    }
    a.hitCooldown = Math.max(0, a.hitCooldown - dt);
    const d = distance(ship.x, ship.y, a.x, a.y);
    a.warned = d < ASTEROID.warnRadius;
    if (d < a.radius + SHIP.radius && a.hitCooldown <= 0) {
      a.hitCooldown = ASTEROID.damageCooldown;
      ship.hull -= ASTEROID.damage;
      world.stats.hits += 1;
      world.shake = 200;
      world.flash = Math.max(world.flash, 0.35);
      ship.squash = 0.12; // Stage 6: 5% squash, 120 ms (BEDAH-04)
      burst(world, ship.x, ship.y, '#FF5A5A', 22, 160);
      burst(world, a.x, a.y, '#C9D4E0', 10, 90);
      addLog(world, `HULL HIT — asteroid impact, -${ASTEROID.damage} HULL.`, 'danger');
      // Push the ship clear so one rock cannot grind the hull.
      const push = (a.radius + SHIP.radius + 4 - d) || 4;
      const nx = (ship.x - a.x) / (d || 1);
      const ny = (ship.y - a.y) / (d || 1);
      ship.x += nx * push;
      ship.y += ny * push;
    }
  }

  // --- Companion pickups (Stage 5, DEF-G4-05) ---
  // Ore deposits / wrecks give +6 ORE, relay buoys give +10 DATA —
  // one touch each, inside 50 px. The rest are landmarks only.
  for (const p of world.companions) {
    if (!p.pickup || p.taken) continue;
    if (distance(ship.x, ship.y, p.x, p.y) < 50) {
      p.taken = true;
      if (p.pickup === 'ore') {
        world.ore += 6;
        world.floaters.push({ x: p.x, y: p.y - 20, text: '+6 ORE', life: 1.4, color: '#FFB454' });
        addLog(world, `${p.label} mined — +6 ORE.`, 'info');
      } else {
        world.data += 10;
        world.floaters.push({ x: p.x, y: p.y - 20, text: '+10 DATA', life: 1.4, color: '#4DD8E6' });
        addLog(world, `${p.label} uplink — +10 DATA.`, 'info');
      }
      burst(world, p.x, p.y, p.pickup === 'ore' ? '#FFB454' : '#4DD8E6', 10, 70);
    }
  }

  // --- Scan channel ---
  const currentSpeed = Math.hypot(ship.vx, ship.vy);
  if (world.scan) {
    const site = siteById(world, world.scan.siteId);
    const d = distance(ship.x, ship.y, site.x, site.y);
    const ok = d <= SCAN.radius && currentSpeed <= SCAN.maxSpeed && !site.discovered;
    if (!ok || !input.scan) {
      world.scan = null; // channel breaks, progress is lost
    } else {
      world.scan.progress += dt;
      if (world.scan.progress >= world.scan.duration) {
        world.scan = null;
        discover(world, site);
      }
    }
  } else if (input.scan) {
    // Find the nearest scannable, undiscovered site in range.
    let best = null;
    let bestD = Infinity;
    for (const site of world.sites) {
      if (!site.scannable || site.discovered) continue;
      if (site.isFinal && !signalUnlocked(world)) continue;
      const d = distance(ship.x, ship.y, site.x, site.y);
      if (d <= SCAN.radius && d < bestD) { best = site; bestD = d; }
    }
    if (best && currentSpeed <= SCAN.maxSpeed) {
      world.scan = {
        siteId: best.id,
        progress: 0,
        duration: best.isFinal ? SCAN.finalSeconds : SCAN.channelSeconds,
      };
    }
  }

  // --- Particles / floaters / moment / flash / shake decay ---
  for (let i = world.particles.length - 1; i >= 0; i -= 1) {
    const p = world.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-1.5 * dt);
    p.vy *= Math.exp(-1.5 * dt);
    p.life -= dt;
    if (p.life <= 0) world.particles.splice(i, 1);
  }
  for (let i = world.floaters.length - 1; i >= 0; i -= 1) {
    const f = world.floaters[i];
    f.y -= 22 * dt;
    f.life -= dt;
    if (f.life <= 0) world.floaters.splice(i, 1);
  }
  if (world.moment) {
    world.moment.life -= dt;
    if (world.moment.life <= 0) world.moment = null;
  }
  ship.squash = Math.max(0, ship.squash - dt);
  world.flash = Math.max(0, world.flash - dt * 3.2);
  world.shake = Math.max(0, world.shake - dt * 1000);

  // --- Lose conditions ---
  if (ship.fuel <= 0) {
    endGame(world, SCREEN_LOST, 'STRANDED — OUT OF FUEL');
  } else if (ship.hull <= 0) {
    ship.hull = 0;
    endGame(world, SCREEN_LOST, 'SHIP LOST — HULL DESTROYED');
  } else if (world.time >= MISSION.timeLimit) {
    endGame(world, SCREEN_LOST, 'SIGNAL LOST — TIME UP');
  }
}

// Time left on the mission clock (seconds, never negative).
export function timeLeft(world) {
  return Math.max(0, MISSION.timeLimit - world.time);
}

// Route estimate for a pinged site: distance + fuel cost at full thrust.
export function routeEstimate(world, site) {
  const d = distance(world.ship.x, world.ship.y, site.x, site.y);
  const seconds = d / SHIP.maxSpeed + 2; // accel + decel per leg
  return { distance: Math.round(d), fuel: Math.round(seconds * FUEL.burnPerSecond) };
}

export { distance, siteById, signalUnlocked, STEP };
