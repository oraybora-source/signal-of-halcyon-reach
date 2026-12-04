// Canvas 2D renderer for SIGNAL OF HALCYON REACH.
// Every visual is drawn procedurally from the world state — no raster
// assets, no external fonts, no network. One light direction (top-left)
// for every planet terminator and for the ship (AD §5).
//
// Stage 5 changes (DEF-G4-01..22) are marked in the code; the full
// list with reasons lives in stage5/revisions.md.
import {
  VIEW, WORLD, SHIP, FUEL, SCAN, STORM, ASTEROID, HOME, PALETTE, LIGHT,
  HUD_LAYOUT, MOMENTS,
} from './config.js';
import { timeLeft, routeEstimate, siteById, signalUnlocked } from './world.js';
import { makeRng } from './rng.js';

const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Camera follows the ship, clamped so the viewport never leaves the
// 2400x1600 sector. Returns { x, y } = top-left of the viewport.
export function cameraFor(world) {
  let x = world.ship.x - VIEW.width / 2;
  let y = world.ship.y - VIEW.height / 2;
  x = clamp(x, 0, WORLD.width - VIEW.width);
  y = clamp(y, 0, WORLD.height - VIEW.height);
  // Deterministic shake (seeded by game time, not Math.random) so a
  // ?shot= capture with a fixed seed always renders the same frame.
  if (world.shake > 0) {
    const s = world.shake / 200;
    x += Math.sin(world.time * 91.7) * 5 * s;
    y += Math.cos(world.time * 113.3) * 5 * s;
  }
  return { x, y };
}

// --- Colour helpers (hex -> rgba with alpha) ---
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex, a) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function shade(hex, f) {
  const [r, g, b] = hexRgb(hex);
  return `rgb(${Math.round(r * f)},${Math.round(g * f)},${Math.round(b * f)})`;
}

// --- Starfield: 3 parallax layers tiled across the viewport ---
function drawStars(ctx, world, cam) {
  const factors = [0.15, 0.35, 0.6];
  for (const s of world.stars) {
    const f = factors[s.layer];
    let x = (s.x - cam.x * f) % 1280;
    let y = (s.y - cam.y * f) % 720;
    if (x < 0) x += 1280;
    if (y < 0) y += 720;
    const tw = 0.55 + 0.45 * Math.sin(world.time * 1.7 + s.twinkle);
    ctx.globalAlpha = tw * (0.35 + s.layer * 0.25);
    ctx.fillStyle = s.layer === 2 ? '#FFFFFF' : '#C9D8F0';
    ctx.beginPath();
    ctx.arc(x, y, s.size, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// --- Nebula blobs (world space, dim) ---
function drawNebulae(ctx, world, cam) {
  for (const n of world.nebulae) {
    const x = n.x - cam.x;
    const y = n.y - cam.y;
    if (x < -n.radius || x > VIEW.width + n.radius || y < -n.radius || y > VIEW.height + n.radius) continue;
    const g = ctx.createRadialGradient(x, y, 0, x, y, n.radius);
    g.addColorStop(0, rgba(n.color, n.alpha));
    g.addColorStop(1, rgba(n.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, n.radius, 0, TAU);
    ctx.fill();
  }
}

// --- Thin orbit rings around the system centre (decorative structure) ---
function drawOrbits(ctx, cam) {
  ctx.strokeStyle = 'rgba(77,216,230,0.13)';
  ctx.lineWidth = 1;
  for (const r of [520, 780, 1020]) {
    ctx.beginPath();
    ctx.ellipse(1200 - cam.x, 800 - cam.y, r, r * 0.66, 0, 0, TAU);
    ctx.stroke();
  }
}

// --- VESSA DRIFT debris field (Stage 5 redesign, DEF-G4-02) ---
// Approved direction: separate rocks orbiting a dim core, NO sphere
// shading, NO terminator, NO limb glow — so it can never read as a
// moon again. Rock layout derives from the site's own seed, so it is
// deterministic per seed; orbits turn with game time.
function drawDebrisField(ctx, site, x, y, time) {
  const r = site.radius;
  const rng = makeRng(Math.floor(site.seed * 1e9) + 7);
  // Faint dust glow — wide and flat, never a ball.
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.5, 1);
  const dust = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.95);
  dust.addColorStop(0, 'rgba(138,148,166,0.07)');
  dust.addColorStop(1, 'rgba(138,148,166,0)');
  ctx.fillStyle = dust;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.95, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Dashed orbit paths for the rock bands.
  ctx.strokeStyle = 'rgba(138,148,166,0.35)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 6]);
  for (const [rx, ry] of [[0.58, 0.38], [0.92, 0.61], [1.28, 0.85]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, r * rx, r * ry, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // Dim core: one dark rock with a faint amber glint (dead reactor).
  ctx.fillStyle = '#3A3F4A';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = `rgba(255,180,84,${0.45 + 0.3 * Math.sin(time * 2)})`;
  ctx.beginPath();
  ctx.arc(x + r * 0.06, y - r * 0.05, 2.5, 0, TAU);
  ctx.fill();
  // Eleven separate rocks on the three bands.
  const rockColors = ['#6B6259', '#8A7F70', '#5A5450', '#7A6A5E', '#4A4440'];
  for (let i = 0; i < 11; i += 1) {
    const baseAngle = rng() * TAU;
    const orbitRx = r * (0.5 + rng() * 0.85);
    const orbitRy = orbitRx * 0.66;
    const size = r * (0.07 + rng() * 0.13);
    const speed = (rng() < 0.5 ? -1 : 1) * (0.04 + rng() * 0.10);
    const color = rockColors[Math.floor(rng() * rockColors.length)];
    const verts = 5 + Math.floor(rng() * 3);
    const wobble = [];
    for (let v = 0; v < verts; v += 1) wobble.push(0.72 + rng() * 0.46);
    const ang = baseAngle + time * speed;
    const px = x + Math.cos(ang) * orbitRx;
    const py = y + Math.sin(ang) * orbitRy;
    const rot = baseAngle * 2 + time * 0.15;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let v = 0; v < verts; v += 1) {
      const a = (v / verts) * TAU;
      const rr = size * wobble[v];
      if (v === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

// --- Planet / site sphere: radial shading + terminator + limb glow ---
function drawSiteBody(ctx, site, x, y, time) {
  // Stage 5 (DEF-G4-02): debris is not a sphere at all.
  if (site.kind === 'debris') {
    drawDebrisField(ctx, site, x, y, time);
    return;
  }
  const r = site.radius;
  // Atmosphere limb glow.
  const glow = ctx.createRadialGradient(x, y, r * 0.85, x, y, r * 1.35);
  glow.addColorStop(0, rgba(site.color, 0.30));
  glow.addColorStop(1, rgba(site.color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.35, 0, TAU);
  ctx.fill();

  // Sphere: light offset toward the top-left sun.
  const lx = x + LIGHT.x * r * 0.45;
  const ly = y + LIGHT.y * r * 0.45;
  const body = ctx.createRadialGradient(lx, ly, r * 0.1, x, y, r);
  body.addColorStop(0, shade(site.color, 1.45));
  body.addColorStop(0.45, site.color);
  body.addColorStop(0.85, shade(site.color, 0.42));
  body.addColorStop(1, shade(site.color, 0.22));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();

  // Macro feature per kind — one big readable feature, not noise.
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  if (site.kind === 'volcanic') {
    // Stage 5 (DEF-G4-19): the old twin concentric arcs read as a
    // target/reticle. Now a single off-centre spiral arm — radius
    // grows with angle, elliptical, asymmetric — plus lava cracks.
    ctx.strokeStyle = rgba('#FF8A3D', 0.85);
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let a = 0; a <= 4.4; a += 0.2) {
      const rr = r * (0.12 + 0.085 * a);
      const px = x - r * 0.15 + Math.cos(a + 0.6) * rr;
      const py = y + r * 0.05 + Math.sin(a + 0.6) * rr * 0.8;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.strokeStyle = rgba('#FFD166', 0.8);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.7, y - r * 0.5);
    ctx.lineTo(x - r * 0.25, y - r * 0.1);
    ctx.lineTo(x - r * 0.55, y + r * 0.45);
    ctx.moveTo(x + r * 0.5, y - r * 0.6);
    ctx.lineTo(x + r * 0.15, y - r * 0.05);
    ctx.stroke();
  } else if (site.kind === 'ice') {
    // Glowing cracks over a frozen sea.
    ctx.strokeStyle = rgba('#D8F4FF', 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.8, y - r * 0.2);
    ctx.lineTo(x - r * 0.1, y + r * 0.1);
    ctx.lineTo(x + r * 0.7, y - r * 0.4);
    ctx.moveTo(x - r * 0.4, y + r * 0.6);
    ctx.lineTo(x + r * 0.2, y + r * 0.2);
    ctx.lineTo(x + r * 0.8, y + r * 0.65);
    ctx.stroke();
    ctx.fillStyle = rgba('#FFFFFF', 0.20);
    ctx.beginPath();
    ctx.ellipse(x + r * 0.3, y - r * 0.45, r * 0.5, r * 0.2, -0.4, 0, TAU);
    ctx.fill();
  } else if (site.kind === 'ruins') {
    // Alien blocks + one lit moss-green lamp.
    ctx.fillStyle = '#8A94A6';
    ctx.fillRect(x - r * 0.6, y - r * 0.2, r * 0.35, r * 0.5);
    ctx.fillRect(x - r * 0.1, y - r * 0.55, r * 0.3, r * 0.8);
    ctx.fillRect(x + r * 0.35, y - r * 0.1, r * 0.3, r * 0.4);
    ctx.fillStyle = '#7FB069';
    ctx.beginPath();
    ctx.arc(x + r * 0.05, y - r * 0.55, 4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgba('#7FB069', 0.5);
    ctx.beginPath();
    ctx.arc(x + r * 0.05, y - r * 0.55, 9 + 2 * Math.sin(time * 2), 0, TAU);
    ctx.fill();
  } else if (site.kind === 'station') {
    // Derelict ring station + dock lights.
    ctx.strokeStyle = '#C9D4E0';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.62, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#0A1428';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#FFB454';
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * TAU + 0.4;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, 2.5, 0, TAU);
      ctx.fill();
    }
  } else if (site.kind === 'moon') {
    // Craters.
    ctx.fillStyle = rgba('#5A6678', 0.8);
    for (const [cx, cy, cr] of [[-0.3, -0.2, 0.22], [0.35, 0.25, 0.16], [0.1, -0.5, 0.12], [-0.45, 0.45, 0.14]]) {
      ctx.beginPath();
      ctx.arc(x + cx * r, y + cy * r, cr * r, 0, TAU);
      ctx.fill();
    }
  } else if (site.kind === 'anomaly') {
    // Pulsing signal rings over a bright core.
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.4);
    ctx.strokeStyle = rgba('#7DF9FF', 0.7);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r * (0.55 + pulse * 0.35), 0, TAU);
    ctx.stroke();
    ctx.fillStyle = rgba('#FFFFFF', 0.75);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.16, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Terminator: darken the side away from the sun.
  const term = ctx.createRadialGradient(
    x - LIGHT.x * r * 1.1, y - LIGHT.y * r * 1.1, r * 0.4,
    x - LIGHT.x * r * 1.1, y - LIGHT.y * r * 1.1, r * 1.5,
  );
  term.addColorStop(0, 'rgba(5,9,20,0)');
  term.addColorStop(1, 'rgba(5,9,20,0.55)');
  ctx.fillStyle = term;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

// --- Companion props (Stage 5, DEF-G4-05) ---
// One small readable body per type; details derive from the prop's
// own seed so every prop is stable per seed. Taken pickups dim.
function drawCompanion(ctx, p, cam, time) {
  const x = p.x - cam.x;
  const y = p.y - cam.y;
  if (x < -60 || x > VIEW.width + 60 || y < -60 || y > VIEW.height + 60) return;
  const dim = p.taken ? 0.35 : 1;
  ctx.save();
  ctx.globalAlpha = dim;
  const rng = makeRng(Math.floor(p.seed * 1e9) + 13);
  const seedAngle = rng() * TAU;
  if (p.type === 'deposit') {
    // Amber crystal cluster.
    ctx.fillStyle = '#FFB454';
    for (const [dx, dy, w, h, rot] of [[-8, 2, 7, 16, -0.4], [2, -2, 8, 20, 0.2], [10, 4, 6, 12, 0.6]]) {
      ctx.save();
      ctx.translate(x + dx, y + dy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(0, -h / 2);
      ctx.lineTo(w / 2, h / 2);
      ctx.lineTo(-w / 2, h / 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.arc(x + 2, y - 6, 1.8, 0, TAU);
    ctx.fill();
  } else if (p.type === 'buoy') {
    // Thin mast + blinking light.
    ctx.strokeStyle = '#C9D4E0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y + 12);
    ctx.lineTo(x, y - 12);
    ctx.stroke();
    ctx.strokeStyle = '#4DD8E6';
    ctx.beginPath();
    ctx.moveTo(x - 8, y + 4);
    ctx.lineTo(x + 8, y + 4);
    ctx.stroke();
    const blink = 0.5 + 0.5 * Math.sin(time * 3 + seedAngle);
    ctx.fillStyle = `rgba(77,216,230,${0.4 + 0.6 * blink})`;
    ctx.beginPath();
    ctx.arc(x, y - 14, 3.5, 0, TAU);
    ctx.fill();
  } else if (p.type === 'wreck') {
    // Broken hull: two tilted plates + a spar.
    ctx.fillStyle = '#8A94A6';
    ctx.save();
    ctx.translate(x - 4, y);
    ctx.rotate(-0.5 + seedAngle * 0.1);
    ctx.fillRect(-11, -4, 22, 8);
    ctx.restore();
    ctx.fillStyle = '#5A6678';
    ctx.save();
    ctx.translate(x + 8, y + 6);
    ctx.rotate(0.7);
    ctx.fillRect(-9, -3, 18, 6);
    ctx.restore();
    ctx.strokeStyle = '#C9D4E0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x - 12, y - 8);
    ctx.lineTo(x + 12, y + 10);
    ctx.stroke();
  } else if (p.type === 'beacon') {
    // Pulsing ring + light post.
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.2 + seedAngle);
    ctx.strokeStyle = `rgba(77,216,230,${0.35 + 0.45 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 10 + pulse * 8, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#4DD8E6';
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.arc(x, y, 1.5, 0, TAU);
    ctx.fill();
  } else if (p.type === 'shard') {
    // Bright ice shard with a faint tail.
    const g = ctx.createLinearGradient(x - 14, y + 6, x + 14, y - 6);
    g.addColorStop(0, 'rgba(127,200,232,0)');
    g.addColorStop(1, 'rgba(216,244,255,0.9)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - 16, y + 8);
    ctx.lineTo(x + 12, y - 8);
    ctx.lineTo(x + 16, y + 2);
    ctx.lineTo(x - 8, y + 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#D8F4FF';
    ctx.beginPath();
    ctx.moveTo(x + 12, y - 8);
    ctx.lineTo(x + 18, y + 1);
    ctx.lineTo(x + 8, y + 6);
    ctx.closePath();
    ctx.fill();
  } else if (p.type === 'monolith') {
    // Tall dark slab + one glowing glyph line.
    ctx.fillStyle = '#2A3242';
    ctx.strokeStyle = '#8A94A6';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 6, y + 12);
    ctx.lineTo(x - 4, y - 14);
    ctx.lineTo(x + 5, y - 12);
    ctx.lineTo(x + 6, y + 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = `rgba(127,176,105,${0.6 + 0.4 * Math.sin(time * 1.5 + seedAngle)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - 2, y - 6);
    ctx.lineTo(x + 2, y - 2);
    ctx.lineTo(x - 2, y + 2);
    ctx.lineTo(x + 2, y + 6);
    ctx.stroke();
  } else if (p.type === 'array') {
    // Solar panel grid, tilted.
    ctx.fillStyle = '#1B3A5C';
    ctx.strokeStyle = '#4DD8E6';
    ctx.lineWidth = 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.35);
    ctx.fillRect(-14, -8, 28, 16);
    ctx.strokeRect(-14, -8, 28, 16);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(0, 8);
    ctx.moveTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = `rgba(255,180,84,${0.5 + 0.3 * Math.sin(time * 2 + seedAngle)})`;
    ctx.beginPath();
    ctx.arc(x - 16, y + 8, 1.8, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// --- Label system (Stage 5, DEF-G4-03) ---
// Every world label is placed through placeLabel: it tries above /
// below / right / left of its anchor, clamps into the viewport, and
// pushes out of every fixed HUD panel it would overlap. A label that
// cannot be placed anywhere is hidden and recorded — never drawn
// half-covered. drawWorld rebuilds world.labelReport every frame so
// capture harnesses can assert "0 px hidden".
// Two rects overlap when they share area. The margin is 0: a label
// may sit flush against a panel or another label (the chip's 8 px
// inner padding keeps the text 16 px from any neighbour), and a
// 2 px margin made a real slot unusable — the 29 px gap between the
// compass strip and a site label cannot hold a 27 px label plus
// 2 px on both sides, so a corner companion hid for no visible
// reason. "No overlap" is the requirement; touching is not covering.
function rectsOverlap(a, b, m = 0) {
  return a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;
}

function circleHitsRect(cx, cy, r, rect) {
  const nx = clamp(cx, rect.x, rect.x + rect.w);
  const ny = clamp(cy, rect.y, rect.y + rect.h);
  return (cx - nx) * (cx - nx) + (cy - ny) * (cy - ny) < r * r;
}

function labelSize(ctx, lines, small) {
  ctx.font = small ? '11px system-ui, sans-serif' : 'bold 13px system-ui, sans-serif';
  const widths = lines.map((l) => ctx.measureText(l).width);
  return { w: Math.max(...widths) + 16, h: lines.length * 17 + 10 };
}

function drawLabelRect(ctx, rect, lines, accent) {
  ctx.fillStyle = PALETTE.panelGlass;
  ctx.strokeStyle = rgba(accent || PALETTE.cyan, 0.7);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => {
    ctx.fillStyle = i === 0 ? PALETTE.starlight : rgba(accent || PALETTE.cyan, 0.95);
    ctx.fillText(line, rect.x + rect.w / 2, rect.y + 13 + i * 17);
  });
  ctx.textBaseline = 'alphabetic';
}

// Place one label; returns the placed rect or null when hidden.
// Each candidate anchor (above / below / right / left) is clamped
// into the viewport, then escaped out of every obstacle it overlaps:
// the escape jumps to the nearest free edge of the blocker (above,
// below, left, or right — whichever stays on screen and moves the
// least), and repeats until the rect is clear or no escape exists.
function placeLabel(ctx, job, obstacles) {
  const { w, h } = labelSize(ctx, job.lines, job.small);
  // Offsets are the Stage 5 values (26 px / 12 px): a 2-line label's
  // above slot already clears its own visible disc by 4 px. The
  // Stage 8 (DEF-G5-02) guarantee does not come from a bigger
  // offset — it comes from the label's own body being an obstacle
  // in place() below, so the escape pass can never push a label
  // onto its own planet. (A bigger offset was tried first: it moved
  // every site label 10 px and closed the slot a companion label
  // used in the vessa-orrin frame, hiding it — reverted.)
  const cands = [
    { cx: job.x, cy: job.y - job.radius - 26 },
    { cx: job.x, cy: job.y + job.radius + 26 },
    { cx: job.x + job.radius + w / 2 + 12, cy: job.y },
    { cx: job.x - job.radius - w / 2 - 12, cy: job.y },
  ];
  // A greedy nearest-escape can oscillate between two blockers (the
  // label jumps 2 px up into the compass strip, then 2 px back down
  // into the site label, forever). Visited positions are remembered
  // across all four candidates of one label and never re-entered.
  const visited = new Set();
  for (const c of cands) {
    let rect = {
      x: clamp(c.cx - w / 2, 6, VIEW.width - w - 6),
      y: clamp(c.cy - h / 2, 6, VIEW.height - h - 6),
      w, h,
    };
    let ok = false;
    for (let iter = 0; iter < 12; iter += 1) {
      const hit = obstacles.find((o) => rectsOverlap(rect, o));
      const hitCircle = !hit && job.circles
        ? job.circles.find((cc) => circleHitsRect(cc.x, cc.y, cc.r, rect))
        : null;
      if (!hit && !hitCircle) { ok = true; break; }
      const blocker = hit || {
        x: hitCircle.x - hitCircle.r, y: hitCircle.y - hitCircle.r,
        w: hitCircle.r * 2, h: hitCircle.r * 2,
      };
      // Nearest free edge of the blocker that stays on screen and has
      // not been visited. The step is 2 px — the same as the overlap
      // margin — so the escape can land in a slot exactly one label
      // tall between two blockers (a 4 px step overshot the 32 px gap
      // between the score panel and the storm banner and looped).
      const escapes = [
        { x: rect.x, y: blocker.y - rect.h - 2 },
        { x: rect.x, y: blocker.y + blocker.h + 2 },
        { x: blocker.x - rect.w - 2, y: rect.y },
        { x: blocker.x + blocker.w + 2, y: rect.y },
      ];
      let best = null;
      for (const e of escapes) {
        if (e.x < 6 || e.y < 6 || e.x + rect.w > VIEW.width - 6 || e.y + rect.h > VIEW.height - 6) continue;
        if (visited.has(`${e.x},${e.y}`)) continue;
        const dist = Math.abs(e.x - rect.x) + Math.abs(e.y - rect.y);
        if (!best || dist < best.dist) best = { ...e, dist };
      }
      if (!best) break;
      visited.add(`${rect.x},${rect.y}`);
      rect.x = best.x;
      rect.y = best.y;
    }
    if (ok) return rect;
  }
  return null;
}

// Fixed HUD panels + transient banners, as screen-space obstacles
// for the label placer. Built from the same helpers drawHud uses,
// so the placer and the painter can never disagree.
function statusLineFor(world) {
  const signal = siteById(world, 'signal');
  if (signal && signal.discovered) return 'SURVEY COMPLETE — SIGNAL FOUND';
  const next = world.sites.find((s) => s.scannable && !s.discovered && !s.isFinal)
    || (signalUnlocked(world) ? signal : null);
  if (next) return `SURVEY ${world.discoveries}/6 · NEXT: ${next.name}`;
  return 'SURVEY 6/6 · THE SIGNAL AWAITS';
}

function stormBannerFor(world) {
  if (!world.storm.active) return '';
  const gap = Math.round(world.ship.x - world.storm.frontX);
  if (world.ship.x < world.storm.frontX) return 'IN THE STORM — HULL DRAINING';
  if (gap < STORM.warnDistance) return `STORM INCOMING — ${Math.max(0, Math.round(gap / STORM.speed))}s`;
  return '';
}

function momentRectFor(ctx, world) {
  const text = world.screen === 'won' ? MOMENTS.final
    : world.moment ? world.moment.text : '';
  if (!text) return null;
  ctx.font = 'bold 72px system-ui, sans-serif';
  const tw = ctx.measureText(text).width;
  return { x: VIEW.width / 2 - tw / 2 - 24, y: 178, w: tw + 48, h: 104 };
}

function endPanelSide(world, cam) {
  // The end panel goes on the side OPPOSITE the ship so it never
  // covers the ship (BEDAH-07) — left strip by default, right strip
  // when the ship is on the left half of the screen.
  const shipScreenX = world.ship.x - cam.x;
  return shipScreenX < VIEW.width / 2 ? 'right' : 'left';
}

function hudObstacles(ctx, world, cam) {
  const obs = [];
  // The HUD panels exist only on play / paused / end screens — on the
  // title screen the world is the scene and only the title strip is
  // an obstacle. (Stage 5 fix: the first version listed the panels
  // unconditionally, so title-screen labels avoided phantom panels.)
  if (world.screen !== 'title') {
    obs.push(
      { x: 0, y: 0, w: VIEW.width, h: HUD_LAYOUT.compassHeight },
      { x: 12, y: HUD_LAYOUT.top, w: 300, h: 64 },
      { x: VIEW.width / 2 - 130, y: HUD_LAYOUT.top, w: 260, h: 64 },
      { x: VIEW.width - 212, y: HUD_LAYOUT.top, w: 200, h: 133 },
    );
    // Status line panel (drawn under the text so a canister can never
    // sit behind the words — DEF-G4-15).
    ctx.font = '12px system-ui, sans-serif';
    const sw = ctx.measureText(statusLineFor(world)).width;
    obs.push({ x: VIEW.width / 2 - sw / 2 - 10, y: 100, w: sw + 20, h: 20 });
  }
  // Discovery log panel (not drawn on end screens).
  if (world.screen !== 'won' && world.screen !== 'lost' && world.screen !== 'title') {
    obs.push({ x: 12, y: 548, w: 360, h: 160 });
    const hint = hintFor(world);
    if (hint) {
      ctx.font = '14px system-ui, sans-serif';
      const hw = ctx.measureText(hint).width + 28;
      obs.push({ x: VIEW.width / 2 - hw / 2, y: 680, w: hw, h: 28 });
    }
    const banner = stormBannerFor(world);
    if (banner) {
      ctx.font = 'bold 16px system-ui, sans-serif';
      const bw = ctx.measureText(banner).width;
      obs.push({ x: VIEW.width / 2 - bw / 2 - 10, y: 126, w: bw + 20, h: 24 });
    }
  }
  // Named-moment box (transient, but a label under it would still read
  // as covered in a screenshot, so it is an obstacle while live).
  const mr = momentRectFor(ctx, world);
  if (mr) obs.push(mr);
  // Screen overlays.
  if (world.screen === 'title') {
    obs.push({ x: 24, y: 90, w: Math.round(VIEW.width * 0.25), h: 540 });
  } else if (world.screen === 'won' || world.screen === 'lost') {
    const side = endPanelSide(world, cam);
    obs.push({ x: side === 'left' ? 24 : 736, y: 300, w: 520, h: 290 });
  } else if (world.screen === 'paused') {
    // Stage 8 (DEF-G5-03): the PAUSED text sits in the moment-title
    // band (y=230), never over the ship at screen centre (y~360).
    obs.push({ x: 440, y: 186, w: 400, h: 90 });
  }
  return obs;
}

// Draws a site body; labels are collected as jobs and drawn in the
// final label pass (drawWorld) so nothing drifting can cover a label.
// A label job is only created when the site's centre is on screen
// (60 px margin): an off-screen site has no label to place — its
// direction is carried by the compass strip and the minimap instead.
// Counting such sites as "hidden" would be a false failure.
function drawSite(ctx, world, site, cam, jobs) {
  const x = site.x - cam.x;
  const y = site.y - cam.y;
  if (x < -160 || x > VIEW.width + 160 || y < -160 || y > VIEW.height + 160) return;
  // A label job is only created when the site's centre is on screen:
  // an off-screen site has no label to place — its direction is
  // carried by the compass strip and the minimap instead. Counting
  // such sites as "hidden" would be a false failure. (A 60 px margin
  // was tried first: it let a label fight the compass strip and the
  // minimap for a corner that was already lost.)
  const onScreen = x >= 0 && x < VIEW.width && y >= 0 && y < VIEW.height;
  if (site.kind === 'home') {
    // Home Base: ring station, smaller than a planet, cyan.
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, site.radius * 0.6, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = PALETTE.deepNavy;
    ctx.beginPath();
    ctx.arc(x, y, site.radius * 0.34, 0, TAU);
    ctx.fill();
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, TAU);
    ctx.fill();
    if (onScreen) {
      jobs.push({
        name: site.name, siteId: site.id, x, y, radius: site.radius,
        lines: ['HOME BASE', 'REFUEL — FREE'], accent: PALETTE.cyan,
      });
    }
    return;
  }
  drawSiteBody(ctx, site, x, y, world.time);

  // Status ring: amber = unscanned, cyan = discovered.
  ctx.strokeStyle = site.discovered ? rgba(PALETTE.cyan, 0.9) : rgba(PALETTE.amber, 0.9);
  ctx.lineWidth = 2;
  ctx.setLineDash(site.discovered ? [] : [6, 6]);
  ctx.beginPath();
  ctx.arc(x, y, site.radius + 8, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  // Label: name + status (+ lock state for THE SIGNAL).
  const dist = Math.round(Math.hypot(world.ship.x - site.x, world.ship.y - site.y));
  let status;
  if (site.isFinal) {
    status = site.discovered
      ? 'DECODED'
      : signalUnlocked(world)
        ? `UNLOCKED — ${dist} px`
        : `LOCKED — ${world.discoveries}/4 DISCOVERIES`;
  } else {
    status = site.discovered ? 'SCANNED ✓' : `UNSCANNED — ${dist} px`;
  }
  if (onScreen) {
    jobs.push({
      name: site.name, siteId: site.id, x, y, radius: site.radius,
      lines: [site.name, status], accent: site.discovered ? PALETTE.cyan : PALETTE.amber,
    });
  }
}

function drawAsteroid(ctx, a, cam, time, jobs) {
  const x = a.x - cam.x;
  const y = a.y - cam.y;
  if (x < -60 || x > VIEW.width + 60 || y < -60 || y > VIEW.height + 60) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a.rot);
  ctx.fillStyle = '#7A6A5E';
  ctx.beginPath();
  for (let i = 0; i < a.verts.length; i += 1) {
    const ang = (i / a.verts.length) * TAU;
    const rr = a.radius * a.verts[i];
    if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.arc(-a.radius * 0.25, a.radius * 0.2, a.radius * 0.35, 0, TAU);
  ctx.fill();
  ctx.restore();
  if (a.warned) {
    ctx.strokeStyle = rgba(PALETTE.danger, 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, a.radius + 12 + 3 * Math.sin(time * 8), 0, TAU);
    ctx.stroke();
    // The warning TEXT is a label job, not drawn here: two warned
    // rocks side by side drew colliding "ASTEROID!" texts on top of
    // the status line (seen in harness-korvac). The label pass
    // de-conflicts it against the HUD and every other label.
    jobs.push({
      name: 'ASTEROID!', x, y, radius: a.radius,
      lines: ['ASTEROID!'], accent: PALETTE.danger, small: true,
    });
  }
}

function drawCanister(ctx, c, cam, jobs) {
  const x = c.x - cam.x;
  const y = c.y - cam.y;
  if (x < -40 || x > VIEW.width + 40 || y < -40 || y > VIEW.height + 40) return;
  ctx.fillStyle = rgba(PALETTE.amber, 0.25);
  ctx.beginPath();
  ctx.arc(x, y, 22, 0, TAU);
  ctx.fill();
  ctx.fillStyle = PALETTE.amber;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-7, -7, 14, 14);
  ctx.restore();
  // "FUEL" is a label job, not fixed text under the diamond: a label
  // placed by the pass could otherwise sit on top of it (same reason
  // as the ASTEROID! warning — all text goes through the one pass).
  jobs.push({
    name: 'FUEL', x, y, radius: 22,
    lines: ['FUEL'], accent: PALETTE.amber, small: true,
  });
}

// --- The ship: SS MERIDIAN, top-down, segmented, one light direction ---
// Stage 6 (BEDAH-04): banking tilt from lateral drift, 5% hit-squash
// (120 ms, rigid metal hull), idle engine pulse, antenna wobble as
// secondary motion. All are pure functions of world state + game time.
function drawShip(ctx, world, cam) {
  const ship = world.ship;
  const x = ship.x - cam.x;
  const y = ship.y - cam.y;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ship.angle);
  // Banking: tilt into lateral drift (0 when flying straight).
  const speed = Math.hypot(ship.vx, ship.vy);
  const lat = speed > 1
    ? (-ship.vy * Math.cos(ship.angle) + ship.vx * Math.sin(ship.angle)) / speed
    : 0;
  const bank = clamp(lat * (speed / SHIP.maxSpeed) * 0.3, -0.3, 0.3);
  ctx.rotate(bank);
  // Hit squash: uniform 5% at impact, easing back over 120 ms.
  if (ship.squash > 0) {
    const k = 1 - 0.05 * (ship.squash / 0.12);
    ctx.scale(k, k);
  }

  // Engine glow (burning only while thrusting).
  if (ship.thrusting) {
    const flick = 14 + Math.sin(world.time * 42) * 4;
    const flame = ctx.createLinearGradient(-18, 0, -18 - flick - 10, 0);
    flame.addColorStop(0, 'rgba(255,255,255,0.95)');
    flame.addColorStop(0.4, 'rgba(77,216,230,0.9)');
    flame.addColorStop(1, 'rgba(77,216,230,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-16, -5);
    ctx.lineTo(-18 - flick - 10, 0);
    ctx.lineTo(-16, 5);
    ctx.closePath();
    ctx.fill();
  }

  // Hull: long dart with small wings — readable as a triangle silhouette.
  ctx.fillStyle = PALETTE.hullLight;
  ctx.strokeStyle = PALETTE.starlight;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(24, 0); // nose
  ctx.lineTo(-6, -7);
  ctx.lineTo(-16, -16); // wing tip
  ctx.lineTo(-12, -5);
  ctx.lineTo(-18, -4);
  ctx.lineTo(-18, 4);
  ctx.lineTo(-12, 5);
  ctx.lineTo(-16, 16);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Cyan stripe along the hull.
  ctx.strokeStyle = PALETTE.cyan;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-14, 0);
  ctx.stroke();
  // Cockpit glass at the nose.
  ctx.fillStyle = '#0A1428';
  ctx.beginPath();
  ctx.ellipse(12, 0, 6, 3.4, 0, 0, TAU);
  ctx.fill();
  // Round tank amidships.
  ctx.fillStyle = '#8A94A6';
  ctx.beginPath();
  ctx.arc(-4, 0, 4.5, 0, TAU);
  ctx.fill();
  // Engine pods — idle pulse when not thrusting (Stage 6 idle motion).
  const podGlow = ship.thrusting ? 1 : 0.45 + 0.25 * Math.sin(world.time * 3);
  ctx.fillStyle = `rgba(77,216,230,${podGlow})`;
  ctx.beginPath();
  ctx.arc(-17, -4, 2.4, 0, TAU);
  ctx.arc(-17, 4, 2.4, 0, TAU);
  ctx.fill();
  // Scan antenna on the spine — wobbles as secondary motion.
  ctx.strokeStyle = '#C9D4E0';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-8, 0);
  ctx.lineTo(-13, -6 - Math.sin(world.time * 3) * 1.5);
  ctx.stroke();
  ctx.fillStyle = PALETTE.cyan;
  ctx.beginPath();
  ctx.arc(-13, -6 - Math.sin(world.time * 3) * 1.5, 1.6, 0, TAU);
  ctx.fill();
  ctx.restore();

  // "YOU" marker — no persistent ring, just arrow + label (AD §6).
  // Stage 5 (DEF-G4-03): clamped so it can never leave the viewport.
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.cyan;
  const youY = clamp(y - 34, 14, VIEW.height - 8);
  ctx.fillText('YOU', x, youY);
  ctx.beginPath();
  ctx.moveTo(x - 5, youY + 4);
  ctx.lineTo(x + 5, youY + 4);
  ctx.lineTo(x, youY + 10);
  ctx.closePath();
  ctx.fill();
}

// --- Scan channel: expanding ring + circular progress (label is a job) ---
function drawScan(ctx, world, cam, jobs) {
  if (!world.scan) return;
  const site = siteById(world, world.scan.siteId);
  if (!site) return;
  const sx = world.ship.x - cam.x;
  const sy = world.ship.y - cam.y;
  const tx = site.x - cam.x;
  const ty = site.y - cam.y;
  const p = world.scan.progress / world.scan.duration;

  // Expanding ring from ship toward the site.
  const ringR = 20 + p * Math.hypot(tx - sx, ty - sy);
  ctx.strokeStyle = rgba(PALETTE.cyan, 0.85 * (1 - p * 0.4));
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sx, sy, ringR, 0, TAU);
  ctx.stroke();

  // Circular progress around the site.
  ctx.strokeStyle = rgba(PALETTE.cyan, 0.25);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(tx, ty, site.radius + 16, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.cyan;
  ctx.beginPath();
  ctx.arc(tx, ty, site.radius + 16, -Math.PI / 2, -Math.PI / 2 + p * TAU);
  ctx.stroke();

  // Label with distance + progress — placed by the label system so it
  // can never sit on the ship or the site body (DEF-G4-16).
  const d = Math.round(Math.hypot(world.ship.x - site.x, world.ship.y - site.y));
  jobs.push({
    name: `SCAN:${site.name}`, x: tx, y: ty + site.radius + 34, radius: 0,
    lines: [`SCANNING ${site.name}`, `${d} px — ${Math.round(p * 100)}%`],
    accent: PALETTE.cyan,
    circles: [
      { x: sx, y: sy, r: 40 },
      { x: tx, y: ty, r: site.radius + 12 },
    ],
  });
}

// --- Route line to the pinged site (label is a job) ---
function drawRoute(ctx, world, cam, jobs) {
  const site = siteById(world, world.pingedSiteId);
  if (!site || site.discovered) return;
  const sx = world.ship.x - cam.x;
  const sy = world.ship.y - cam.y;
  const tx = site.x - cam.x;
  const ty = site.y - cam.y;
  ctx.strokeStyle = rgba(PALETTE.cyan, 0.75);
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);
  const est = routeEstimate(world, site);
  // Label at 35% along the line, offset perpendicular so it never sits
  // on the ship or the target site — placed by the label system.
  const lx = sx + (tx - sx) * 0.35;
  const ly = sy + (ty - sy) * 0.35;
  const len = Math.hypot(tx - sx, ty - sy) || 1;
  const ox = (-(ty - sy) / len) * 44;
  const oy = ((tx - sx) / len) * 44;
  jobs.push({
    name: `ROUTE:${site.name}`, x: lx + ox, y: ly + oy, radius: 0,
    lines: [site.name, `${est.distance} px · ~${est.fuel} FUEL`],
    accent: PALETTE.cyan,
    circles: [
      { x: sx, y: sy, r: 40 },
      { x: tx, y: ty, r: site.radius + 12 },
    ],
  });
}

// --- Storm: purple sweep behind the front ---
function drawStorm(ctx, world, cam) {
  if (!world.storm.active) return;
  const front = world.storm.frontX - cam.x;
  if (front < -80) return;
  const g = ctx.createLinearGradient(front - 260, 0, front, 0);
  g.addColorStop(0, 'rgba(139,92,246,0)');
  g.addColorStop(1, 'rgba(139,92,246,0.34)');
  ctx.fillStyle = g;
  ctx.fillRect(Math.max(0, front - 260), 0, Math.min(front, VIEW.width) - Math.max(0, front - 260), VIEW.height);
  // Wavy leading edge.
  ctx.strokeStyle = rgba('#B78CFF', 0.9);
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let y = 0; y <= VIEW.height; y += 24) {
    const wx = front + Math.sin(y * 0.02 + world.time * 1.5) * 14;
    if (y === 0) ctx.moveTo(wx, y);
    else ctx.lineTo(wx, y);
  }
  ctx.stroke();
}

// --- Particles + floaters (world space) ---
function drawParticles(ctx, world, cam) {
  for (const p of world.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x - cam.x, p.y - cam.y, p.size, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const f of world.floaters) {
    ctx.globalAlpha = Math.min(1, f.life);
    ctx.fillStyle = f.color;
    // Stage 5 (DEF-G4-03): floaters are clamped into the viewport.
    const fx = clamp(f.x - cam.x, 30, VIEW.width - 30);
    const fy = clamp(f.y - cam.y, 18, VIEW.height - 8);
    ctx.fillText(f.text, fx, fy);
  }
  ctx.globalAlpha = 1;
}

// --- HUD panels (screen space) ---
function panel(ctx, x, y, w, h, strokeColor) {
  ctx.fillStyle = PALETTE.panelGlass;
  ctx.strokeStyle = strokeColor || rgba(PALETTE.cyan, 0.55);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.stroke();
  // Rivet corners.
  ctx.fillStyle = rgba(PALETTE.cyan, 0.8);
  for (const [rx, ry] of [[x + 4, y + 4], [x + w - 4, y + 4], [x + 4, y + h - 4], [x + w - 4, y + h - 4]]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 1.6, 0, TAU);
    ctx.fill();
  }
}

// --- Compass strip (Stage 5, DEF-G4-21; AD §6 P6) ---
// Thin persistent strip on the top edge: one tick per unscanned point
// of interest, placed by bearing relative to the ship's heading, with
// its distance. Off-screen POIs are bright; on-screen ones are dim.
function drawCompass(ctx, world, cam) {
  const h = HUD_LAYOUT.compassHeight;
  ctx.fillStyle = 'rgba(6,14,28,0.88)';
  ctx.fillRect(0, 0, VIEW.width, h);
  ctx.strokeStyle = 'rgba(77,216,230,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h + 0.5);
  ctx.lineTo(VIEW.width, h + 0.5);
  ctx.stroke();
  // Centre caret = the ship's heading.
  ctx.fillStyle = PALETTE.starlight;
  ctx.beginPath();
  ctx.moveTo(VIEW.width / 2 - 5, 4);
  ctx.lineTo(VIEW.width / 2 + 5, 4);
  ctx.lineTo(VIEW.width / 2, 11);
  ctx.closePath();
  ctx.fill();
  let i = 0;
  for (const s of world.sites) {
    if (!s.scannable || s.discovered) continue;
    if (s.isFinal && !signalUnlocked(world)) continue;
    const ang = Math.atan2(s.y - world.ship.y, s.x - world.ship.x);
    let diff = ang - world.ship.angle;
    while (diff > Math.PI) diff -= TAU;
    while (diff < -Math.PI) diff += TAU;
    const x = VIEW.width / 2 + (diff / Math.PI) * (VIEW.width / 2);
    if (x < 8 || x > VIEW.width - 8) continue;
    const sx = s.x - cam.x;
    const sy = s.y - cam.y;
    const onScreen = sx > -80 && sx < VIEW.width + 80 && sy > -80 && sy < VIEW.height + 80;
    const d = Math.round(Math.hypot(s.x - world.ship.x, s.y - world.ship.y));
    ctx.globalAlpha = onScreen ? 0.45 : 1;
    ctx.fillStyle = s.color;
    ctx.fillRect(x - 1, 2, 2, 8);
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    // Alternate the distance text between two rows so neighbouring
    // ticks do not print over each other.
    ctx.fillText(String(d), x, i % 2 === 0 ? 21 : 14);
    ctx.globalAlpha = 1;
    i += 1;
  }
}

// Named moment — 72 px, drawn ABOVE the ship (Stage 5, DEF-G4-06:
// the old centred box covered the ship on every discovery; the box
// now sits at y 178..282 while the ship stays at y ~360).
function drawMomentTitle(ctx, text, alpha) {
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width;
  const bx = VIEW.width / 2 - tw / 2 - 24;
  ctx.fillStyle = 'rgba(5,9,20,0.72)';
  ctx.fillRect(bx, 178, tw + 48, 104);
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2;
  ctx.strokeRect(bx, 178, tw + 48, 104);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(text, VIEW.width / 2, 230);
  ctx.globalAlpha = 1;
  ctx.textBaseline = 'alphabetic';
}

function drawHud(ctx, world, cam) {
  const ship = world.ship;
  const lowFuel = ship.fuel <= FUEL.lowAt;
  // Stage 5 (DEF-G4-20): LOW HULL alarm mirrors LOW FUEL at ≤20.
  const lowHull = ship.hull <= 20;
  const isEnd = world.screen === 'won' || world.screen === 'lost';
  const top = HUD_LAYOUT.top;

  drawCompass(ctx, world, cam);

  // Top-left: resources with explicit numbers (U3 — numbers, not bars).
  // Stage 5: the resource panel flashes a red frame while HULL is low.
  panel(ctx, 12, top, 300, 64, lowHull ? rgba(PALETTE.danger, 0.9) : undefined);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText('FUEL', 24, top + 16);
  ctx.fillText('ORE', 24, top + 40);
  ctx.fillText('DATA', 122, top + 40);
  ctx.font = 'bold 26px ui-monospace, monospace';
  ctx.fillStyle = lowFuel && Math.floor(world.time * 3) % 2 === 0 ? PALETTE.danger : PALETTE.amber;
  ctx.fillText(String(Math.ceil(ship.fuel)), 76, top + 17);
  ctx.fillStyle = PALETTE.starlight;
  ctx.fillText(String(world.ore), 76, top + 41);
  ctx.fillText(String(world.data), 176, top + 41);
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText(`/ ${FUEL.max}`, 128, top + 18);
  ctx.fillStyle = lowHull && Math.floor(world.time * 3) % 2 === 0 ? PALETTE.danger : PALETTE.starlight;
  ctx.fillText(`HULL ${Math.ceil(ship.hull)}`, 210, top + 16);
  if (lowFuel || lowHull) {
    ctx.fillStyle = PALETTE.danger;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(lowFuel && lowHull ? 'LOW FUEL + HULL' : lowFuel ? 'LOW FUEL' : 'LOW HULL', 210, top + 40);
  }

  // Top-centre: score + mission timer.
  panel(ctx, VIEW.width / 2 - 130, top, 260, 64);
  ctx.textAlign = 'center';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText('SCORE', VIEW.width / 2 - 62, top + 16);
  ctx.fillText('TIME', VIEW.width / 2 + 62, top + 16);
  ctx.font = 'bold 26px ui-monospace, monospace';
  ctx.fillStyle = PALETTE.starlight;
  ctx.fillText(String(world.score).padStart(4, '0'), VIEW.width / 2 - 62, top + 42);
  const tl = timeLeft(world);
  const mm = String(Math.floor(tl / 60));
  const ss = String(Math.floor(tl % 60)).padStart(2, '0');
  ctx.fillStyle = tl <= 30 ? PALETTE.danger : PALETTE.starlight;
  ctx.fillText(`${mm}:${ss}`, VIEW.width / 2 + 62, top + 42);

  // Mission status line (one line summarising the run) — now on its
  // own glass chip so a canister can never sit behind the words
  // (DEF-G4-15).
  const statusLine = statusLineFor(world);
  ctx.font = '12px system-ui, sans-serif';
  const sw = ctx.measureText(statusLine).width;
  panel(ctx, VIEW.width / 2 - sw / 2 - 10, 100, sw + 20, 20);
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText(statusLine, VIEW.width / 2, 111);

  // Top-right: minimap.
  drawMinimap(ctx, world);

  // Bottom-left: discovery log + signal waveform (not on end screens:
  // the end panel carries the summary there, and the two glass panels
  // would overlap — see drawEnd).
  if (!isEnd) drawLog(ctx, world);

  // Storm banner / in-storm warning (not on end screens).
  if (!isEnd) {
    const banner = stormBannerFor(world);
    if (banner) {
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = banner.startsWith('IN THE STORM') ? PALETTE.danger : '#B78CFF';
      ctx.fillText(banner, VIEW.width / 2, 138);
    }
    // Purple edge glow while the ship is inside the storm (Stage 6).
    if (world.storm.active && ship.x < world.storm.frontX) {
      const pulse = 0.25 + 0.15 * Math.sin(world.time * 4);
      ctx.strokeStyle = `rgba(139,92,246,${pulse})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, VIEW.width - 6, VIEW.height - 6);
    }
  }

  // Context hint bar (bottom-centre; not on end screens).
  if (!isEnd) {
    const hint = hintFor(world);
    if (hint) {
      ctx.font = '14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const w = ctx.measureText(hint).width + 28;
      panel(ctx, VIEW.width / 2 - w / 2, VIEW.height - 40, w, 28);
      ctx.fillStyle = PALETTE.starlight;
      ctx.fillText(hint, VIEW.width / 2, VIEW.height - 25);
    }
  }

  // Named moment — 72 px above the ship (BEDAH-02). Play screen only:
  // on the win screen the moment is drawn persistently by drawWorld
  // (DEF-G4-08) so the end panel never has to carry the title twice.
  if (world.moment && world.screen === 'play') {
    drawMomentTitle(ctx, world.moment.text, Math.min(1, world.moment.life));
  }

  // Flash overlay (discovery / hit).
  if (world.flash > 0) {
    ctx.fillStyle = `rgba(255,244,214,${world.flash * 0.35})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
}

function hintFor(world) {
  const ship = world.ship;
  if (world.screen !== 'play') return '';
  if (world.scan) return 'SCANNING — HOLD E, STAY SLOW';
  const near = world.sites.find((s) => s.scannable && !s.discovered
    && Math.hypot(ship.x - s.x, ship.y - s.y) <= SCAN.radius + 40);
  if (near) {
    // Stage 8 (DEF-G5-01): inside scan range but too fast, E does
    // nothing — say so instead of promising a scan that cannot open.
    const speed = Math.hypot(ship.vx, ship.vy);
    return speed > SCAN.maxSpeed ? 'TOO FAST — SLOW DOWN TO SCAN' : 'HOLD E TO SCAN';
  }
  if (ship.fuel <= FUEL.lowAt) return 'LOW FUEL — GRAB A CANISTER OR RETURN HOME';
  if (world.discoveries === 0) return 'THRUST — W A S D / ARROWS · FLY TO THE PINGED SITE';
  return 'W A S D TO THRUST · CLICK A SITE ON THE MAP TO PING IT';
}

function drawMinimap(ctx, world) {
  const mw = 200;
  const mh = 133;
  const mx = VIEW.width - mw - 12;
  const my = HUD_LAYOUT.top;
  panel(ctx, mx, my, mw, mh);
  const sx = mw / WORLD.width;
  const sy = mh / WORLD.height;
  const px = (x) => mx + x * sx;
  const py = (y) => my + y * sy;
  // Storm shading on the map.
  if (world.storm.active && world.storm.frontX > 0) {
    ctx.fillStyle = 'rgba(139,92,246,0.4)';
    ctx.fillRect(mx, my, Math.min(mw, world.storm.frontX * sx), mh);
  }
  // Viewport rectangle.
  const cam = cameraFor(world);
  ctx.strokeStyle = 'rgba(232,241,255,0.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px(cam.x), py(cam.y), VIEW.width * sx, VIEW.height * sy);
  // Sites.
  for (const s of world.sites) {
    ctx.fillStyle = s.discovered ? PALETTE.cyan : s.isFinal ? '#7DF9FF' : PALETTE.amber;
    ctx.beginPath();
    ctx.arc(px(s.x), py(s.y), s.id === 'home' ? 3 : 4, 0, TAU);
    ctx.fill();
  }
  // Canisters.
  ctx.fillStyle = PALETTE.amber;
  for (const c of world.canisters) {
    if (!c.taken) ctx.fillRect(px(c.x) - 2, py(c.y) - 2, 4, 4);
  }
  // Ship.
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(px(world.ship.x), py(world.ship.y), 3.5, 0, TAU);
  ctx.fill();
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cyan;
  // Offset clear of the panel's bottom-left rivet dot.
  ctx.fillText('SECTOR MAP', mx + 12, my + mh - 10);
}

function drawLog(ctx, world) {
  // Stage 5 (DEF-G4-14): panel widened 340 → 360, font 11 → 13 px,
  // entries shortened at the source (world.js) and truncated at 48
  // chars — the log must stay readable word-for-word at cover size.
  const w = 360;
  const h = 160;
  const x = 12;
  const y = VIEW.height - h - 12;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText('DISCOVERY LOG', x + 12, y + 18);
  // Signal waveform: 6 segments fill as discoveries land.
  const segW = 16;
  const segGap = 6;
  const wx = x + w - 6 * (segW + segGap) - 4;
  for (let i = 0; i < 6; i += 1) {
    ctx.fillStyle = i < world.discoveries ? PALETTE.amber : 'rgba(232,241,255,0.18)';
    const segH = 8 + ((i * 7) % 3) * 4;
    ctx.fillRect(wx + i * (segW + segGap), y + 22 - segH, segW, segH);
  }
  ctx.font = '13px system-ui, sans-serif';
  const entries = world.log.slice(-4);
  entries.forEach((e, i) => {
    const ey = y + 46 + i * 26;
    ctx.fillStyle = e.kind === 'discovery' ? PALETTE.amber
      : e.kind === 'danger' ? PALETTE.danger
        : e.kind === 'hint' ? PALETTE.cyan : PALETTE.starlight;
    if (e.fresh) ctx.globalAlpha = 0.65 + 0.35 * Math.sin(world.time * 5);
    const text = e.text.length > 48 ? e.text.slice(0, 47) + '…' : e.text;
    ctx.fillText(text, x + 12, ey);
    ctx.globalAlpha = 1;
  });
}

// --- Screens ---
function drawTitle(ctx, world, cam) {
  ctx.fillStyle = 'rgba(5,9,20,0.45)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Menu as a scene: strip panel on the left, world visible (BEDAH-01).
  // 25% width — inside the ±20% tolerance of the 30% strip — so the
  // ship at HOME BASE (screen x 400 at boot) sits clear of the panel.
  const pw = Math.round(VIEW.width * 0.25);
  panel(ctx, 24, 90, pw, 540);
  ctx.textAlign = 'left';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText('SS MERIDIAN · HALCYON REACH', 48, 130);
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.starlight;
  ctx.fillText('SIGNAL OF', 48, 182);
  ctx.fillText('HALCYON', 48, 230);
  ctx.fillText('REACH', 48, 278);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.starlight;
  ctx.fillText('A survey ship. A silent system.', 48, 322);
  ctx.fillText('One signal that should not exist.', 48, 346);
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText('Scan 6 sites. Decode the signal.', 48, 380);
  ctx.fillText('Find where it comes from.', 48, 404);
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('W A S D / ARROWS — THRUST', 48, 452);
  ctx.fillText('HOLD E — SCAN (NEAR A SITE)', 48, 476);
  ctx.fillText('CLICK MAP — PING A SITE', 48, 500);
  ctx.fillText('ESC — PAUSE · R — RESTART', 48, 524);
  ctx.fillText('M — MUTE', 48, 548);
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = Math.floor(world.time * 2) % 2 === 0 ? PALETTE.amber : PALETTE.starlight;
  ctx.fillText('PRESS ENTER TO LAUNCH', 48, 586);
}

// Fit a lose-screen title inside the end panel (Stage 5, DEF-G4-04):
// measure the text, shrink the font until it fits, and only if it
// still does not fit at 28 px, split it over two lines.
function drawEndTitle(ctx, text, cx, y, maxW) {
  let size = 40;
  ctx.font = `bold ${size}px system-ui, sans-serif`;
  while (size > 28 && ctx.measureText(text).width > maxW) {
    size -= 2;
    ctx.font = `bold ${size}px system-ui, sans-serif`;
  }
  if (ctx.measureText(text).width <= maxW) {
    ctx.fillText(text, cx, y);
    return;
  }
  const parts = text.split(' — ');
  ctx.font = 'bold 32px system-ui, sans-serif';
  ctx.fillText(parts[0], cx, y - 18);
  if (parts[1]) ctx.fillText(`— ${parts[1]}`, cx, y + 18);
}

function drawEnd(ctx, world, won, cam) {
  ctx.fillStyle = 'rgba(5,9,20,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // End panel as a side strip (BEDAH-01/07): it goes on the side
  // opposite the ship, and sits at y 300..590 so the win moment
  // (y 178..282) clears it. The ship stays visible beside the panel.
  const side = endPanelSide(world, cam);
  const pw = 520;
  const px = side === 'left' ? 24 : 736;
  const cx = px + pw / 2;
  panel(ctx, px, 300, pw, 290);
  ctx.textAlign = 'center';
  if (won) {
    // The 72 px moment title (drawn persistently by drawWorld,
    // DEF-G4-08) IS the win title — the panel carries no second title.
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.starlight;
    ctx.fillText('The waveform is whole. The signal has a source —', cx, 342);
    ctx.fillText('and it was listening back.', cx, 366);
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText(`RANK: ${world.finalRank}`, cx, 410);
  } else {
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.danger;
    drawEndTitle(ctx, world.loseReason, cx, 362, pw - 48);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.starlight;
    ctx.fillText('The signal keeps broadcasting without you.', cx, 412);
    // DEF-QA-01: tip panel per lose reason (was one fuel tip for all three).
    const loseTip = world.loseReason.startsWith('STRANDED') ? 'Grab canisters — watch your FUEL.'
      : world.loseReason.startsWith('SHIP LOST') ? 'Steer clear of the rocks — guard your HULL.'
      : 'The storm waits for no one — fly faster.';
    ctx.fillText(loseTip, cx, 436);
  }
  ctx.font = 'bold 30px ui-monospace, monospace';
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(`SCORE ${String(world.score).padStart(4, '0')}`, cx, won ? 466 : 486);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.starlight;
  ctx.fillText(`DISCOVERIES ${world.discoveries}/6 · TIME ${Math.round(world.time)}s`, cx, won ? 504 : 524);
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillStyle = Math.floor(world.time * 2) % 2 === 0 ? PALETTE.amber : PALETTE.starlight;
  ctx.fillText('PRESS R TO FLY AGAIN', cx, 560);
}

// --- Main draw ---
export function drawWorld(ctx, world) {
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = PALETTE.void;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const cam = cameraFor(world);
  // Title scenes shift the camera left (up to 120 px) so fixed props
  // near the left edge (HOME BASE) clear the title strip.
  if (world.screen === 'title') cam.x = Math.max(0, cam.x - 120);
  drawStars(ctx, world, cam);
  drawNebulae(ctx, world, cam);
  drawOrbits(ctx, cam);
  drawStorm(ctx, world, cam);
  // Label jobs are collected while the world is drawn, then placed in
  // one pass at the end (Stage 5, DEF-G4-03).
  const jobs = [];
  for (const s of world.sites) drawSite(ctx, world, s, cam, jobs);
  for (const p of world.companions) drawCompanion(ctx, p, cam, world.time);
  for (const c of world.canisters) if (!c.taken) drawCanister(ctx, c, cam, jobs);
  for (const a of world.asteroids) drawAsteroid(ctx, a, cam, world.time, jobs);
  drawRoute(ctx, world, cam, jobs);
  drawShip(ctx, world, cam);
  drawScan(ctx, world, cam, jobs);
  drawParticles(ctx, world, cam);

  // HUD (not on the title screen — the title is its own scene).
  if (world.screen !== 'title') drawHud(ctx, world, cam);

  // Final label pass: place every label against the HUD obstacles.
  // Placed labels become obstacles for the labels after them, so no
  // label can cover another label (route label vs site label,
  // companion vs site — the two overlaps the first visual pass found).
  const obstacles = hudObstacles(ctx, world, cam);
  const shipCircle = { x: world.ship.x - cam.x, y: world.ship.y - cam.y, r: 40 };
  const siteCircles = world.sites
    .filter((s) => {
      const sx = s.x - cam.x;
      const sy = s.y - cam.y;
      return sx > -160 && sx < VIEW.width + 160 && sy > -160 && sy < VIEW.height + 160;
    })
    .map((s) => ({ x: s.x - cam.x, y: s.y - cam.y, r: s.radius + 12, id: s.id }));
  // Asteroid and canister bodies are obstacles too, so a label never
  // sits on a rock or a canister. Site bodies are obstacles for their
  // OWN labels as well (Stage 8, DEF-G5-02) — see place() below, where
  // the own site's circle is trimmed to radius + 2 (the visible disc).
  const bodyCircles = [
    ...siteCircles,
    ...world.asteroids
      .filter((a) => { const ax = a.x - cam.x; const ay = a.y - cam.y; return ax > -60 && ax < VIEW.width + 60 && ay > -60 && ay < VIEW.height + 60; })
      .map((a) => ({ x: a.x - cam.x, y: a.y - cam.y, r: a.radius + 12, id: null })),
    ...world.canisters
      .filter((c) => !c.taken && c.x - cam.x > -40 && c.x - cam.x < VIEW.width + 40 && c.y - cam.y > -40 && c.y - cam.y < VIEW.height + 40)
      .map((c) => ({ x: c.x - cam.x, y: c.y - cam.y, r: 34, id: null })),
  ];
  const placed = [];
  const placedRects = [];
  const hidden = [];
  const place = (job) => {
    // Stage 8 (DEF-G5-02): a site's own body IS an obstacle for its
    // own label too — but only out to radius + 2, the visible disc
    // edge. The above/below slot already clears the disc by 4 px,
    // so this changes nothing when the slot is free (Stage 5 label
    // geometry is preserved); it only stops the escape pass from
    // pushing a label onto its own planet. Other bodies keep the
    // radius + 12 halo. (Previously the own site was excluded
    // entirely, which is how labels ended up on their planet's disc.)
    const circles = [shipCircle];
    for (const sc of bodyCircles) {
      circles.push(sc.id === job.siteId ? { ...sc, r: sc.r - 10 } : sc);
    }
    if (job.circles) circles.push(...job.circles);
    const rect = placeLabel(ctx, { ...job, circles }, [...obstacles, ...placedRects]);
    if (rect) {
      drawLabelRect(ctx, rect, job.lines, job.accent);
      placedRects.push(rect);
      placed.push({ name: job.name, x: rect.x, y: rect.y, w: rect.w, h: rect.h });
    } else {
      hidden.push(job.name);
    }
  };
  for (const job of jobs) place(job);
  // Companion labels (small, name + status) — only for companions near
  // the ship, so distant scenery stays quiet (AD §4: detail at the
  // hero, calm elsewhere). Taken pickups show their spent status.
  for (const p of world.companions) {
    const d = Math.hypot(world.ship.x - p.x, world.ship.y - p.y);
    if (d > 700) continue;
    const x = p.x - cam.x;
    const y = p.y - cam.y;
    // Same rule as sites: a label only when its anchor is on screen.
    // (The old ±80 px margin let labels float at the bottom edge for
    // props that were themselves off screen.)
    if (x < 0 || x >= VIEW.width || y < 0 || y >= VIEW.height) continue;
    const status = p.taken ? (p.pickup === 'ore' ? 'MINED' : 'UPLINKED') : p.status;
    place({
      name: `PROP:${p.label}`, x, y, radius: 16,
      lines: [`${p.label} — ${status}`], accent: PALETTE.cyan,
      small: true,
    });
  }
  world.labelReport = { placed, hidden };

  if (world.screen === 'title') {
    drawTitle(ctx, world, cam);
  } else if (world.screen === 'won') {
    // Moment 3, persistent at 72 px (DEF-G4-08) — the panel below it
    // carries no second title. Drawn AFTER drawEnd: drawEnd dims the
    // whole screen with a 0.55 overlay, which would dull the title
    // (the first win capture showed it as dark gold instead of amber).
    drawEnd(ctx, world, true, cam);
    drawMomentTitle(ctx, MOMENTS.final, 1);
  } else if (world.screen === 'lost') {
    drawEnd(ctx, world, false, cam);
  } else if (world.screen === 'paused') {
    ctx.fillStyle = 'rgba(5,9,20,0.5)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.font = 'bold 48px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.starlight;
    // Stage 8 (DEF-G5-03): up in the moment-title band (y=230) so
    // the ship + its pose at screen centre stay visible while paused.
    ctx.fillText('PAUSED', VIEW.width / 2, 230);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('ESC TO RESUME · R TO RESTART', VIEW.width / 2, 270);
  }
}
