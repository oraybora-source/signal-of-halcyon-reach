// Design constants for SIGNAL OF HALCYON REACH.
// Every number here is a binding design number from Stage 2
// (gameplay-mechanics.md). Do not retune silently — a number that
// fails at runtime is reported as a DEFECT to the Orchestrator.
export const VIEW = { width: 1280, height: 720 };

export const WORLD = { width: 2400, height: 1600 };

// Ship flight model (gameplay-mechanics.md §0-§1).
export const SHIP = {
  maxSpeed: 170, // px/s
  accel: 260, // px/s^2
  drag: 0.6, // /s — speed decays ~60% per second without thrust
  radius: 16,
  hullMax: 100,
};

export const FUEL = {
  max: 120,
  start: 120,
  burnPerSecond: 3, // only while thrusting
  lowAt: 20, // LOW FUEL warning threshold
};

export const SCAN = {
  radius: 200, // px from site centre
  maxSpeed: 80, // px/s — channel breaks above this
  channelSeconds: 3.0, // per site
  finalSeconds: 5.0, // THE SIGNAL
  score: 100, // per discovery
  finalScore: 300,
};

export const MISSION = { timeLimit: 300 }; // seconds

export const STORM = {
  startAt: 120, // seconds — front enters from the left edge
  speed: 40, // px/s
  damagePerSecond: 2, // hull/s while inside the storm
  // Stage 5 recorded revision (DEF-G4-09): was 400 px / 10 s. The
  // banner now appears at 600 px / 15 s — T2's binding requirement
  // is "≥10 s warning", and 15 s exceeds it with margin. render.js
  // uses this value directly (the old "+200" fudge is gone).
  warnDistance: 600, // px — banner when the front is this close
};

export const ASTEROID = {
  warnRadius: 320, // px — red ring + "ASTEROID!" label
  damage: 10, // hull per hit
  damageCooldown: 1.0, // seconds per rock
  driftMin: 20, // px/s
  driftMax: 40, // px/s
};

export const CANISTER = {
  fuel: 40,
  pickupRadius: 60,
  count: 4,
};

export const HOME = {
  refuelRadius: 100, // full refill to 120 inside this radius
  safeRadius: 400, // no asteroids, storm not yet inside
};

// Art direction palette (stage3/art-direction.md §3 — binding hex).
export const PALETTE = {
  void: '#050914',
  deepNavy: '#0A1428',
  starlight: '#E8F1FF',
  cyan: '#4DD8E6',
  amber: '#FFB454',
  danger: '#FF5A5A',
  hullLight: '#C9D4E0',
  panelGlass: 'rgba(6, 14, 28, 0.82)',
  stormPurple: '#8B5CF6',
};

// Light comes from the top-left everywhere (AD §5): one sun direction
// for every planet terminator and for the ship shading.
export const LIGHT = { x: -0.55, y: -0.45 };

// Authored sites. Route legs (measured from authored positions,
// Stage 5 — see gameplay-mechanics.md §3): 500/695/763/743/427/570/901
// = 4.600 px total (≤ 5.200 px, chain C1). Stage 5 recorded revision
// (DEF-G4-01): KORVAC moved from (600,700) to (1350,950) — the old
// spot sat ~100 px off the HOME → VESSA flight line; the new spot is
// 474 px from that line (nearest point: VESSA itself) and ≥321 px
// from every earlier flight leg (L2 356, L3 390, L4 326 — all outside
// the 200 px scan radius with margin), while legs 5+6 shrink
// 885+671 → 427+570, so the route total falls 5.158 → 4.600 px.
// Fragment quotes are short (≤40 chars) so the discovery log stays
// readable word-for-word at cover size (DEF-G4-14).
export const SITES = [
  {
    id: 'home', name: 'HOME BASE', kind: 'home', x: 400, y: 800,
    radius: 54, color: '#4DD8E6', scannable: false,
    blurb: 'SS MERIDIAN home dock. Refuel here.',
  },
  {
    id: 'vessa', name: 'VESSA DRIFT', kind: 'debris', x: 900, y: 800,
    radius: 46, color: '#8A94A6', scannable: true,
    fragmentNo: 1, fragmentQuote: '“…a repeating prime sequence…”',
    hint: 'Signal echoes from the heat — check PYRA.',
  },
  {
    id: 'pyra', name: 'PYRA', kind: 'volcanic', x: 1500, y: 450,
    radius: 78, color: '#C65D3B', scannable: true,
    fragmentNo: 2, fragmentQuote: '“…coordinates hidden in the static…”',
    hint: 'Signal echoes from the ice — check THESSA.',
  },
  {
    id: 'thessa', name: 'THESSA', kind: 'ice', x: 1900, y: 1100,
    radius: 66, color: '#7FC8E8', scannable: true,
    fragmentNo: 3, fragmentQuote: '“…the ice remembers a voice…”',
    hint: 'Signal echoes from the ruins — check VERMIL.',
  },
  {
    id: 'vermil', name: 'VERMIL RUINS', kind: 'ruins', x: 1200, y: 1350,
    radius: 58, color: '#7FB069', scannable: true,
    fragmentNo: 4, fragmentQuote: '“…the signal has a source. Follow it…”',
    hint: 'Signal echoes from the derelict — check KORVAC.',
  },
  {
    id: 'korvac', name: 'KORVAC STATION', kind: 'station', x: 1350, y: 950,
    radius: 52, color: '#4DD8E6', scannable: true,
    fragmentNo: 5, fragmentQuote: '“…they were listening too…”',
    hint: 'Signal echoes from the moon — check ORRIN.',
  },
  {
    id: 'orrin', name: 'ORRIN MOON', kind: 'moon', x: 1200, y: 400,
    radius: 44, color: '#B8C4D4', scannable: true,
    fragmentNo: 6, fragmentQuote: '“…the waveform is almost whole…”',
    hint: 'THE SIGNAL is open — fly to the anomaly.',
  },
  {
    id: 'signal', name: 'THE SIGNAL', kind: 'anomaly', x: 2100, y: 450,
    radius: 60, color: '#7DF9FF', scannable: true, isFinal: true,
    fragmentNo: 0, fragmentQuote: '“…we are not the first to hear it…”',
    hint: '',
  },
];

// Companion props (Stage 5, DEF-G4-05): one authored prop per line,
// 4 companions per destination, 7 distinct types across the map
// (deposit / buoy / wreck / beacon / shard / monolith / array).
// Together with the 7 sites + asteroid + canister + orbit rings the
// map carries 17 labelled/functional prop types (AD §8 wants ≥12).
// `pickup` (ore/data) props can be collected once by flying within
// 50 px; the rest are landmarks with a status label. Positions are
// authored: ≥120 px from any site centre, ≥80 px from each other,
// inside the world, and clear of the HOME → VESSA flight line.
export const COMPANIONS = [
  // HOME BASE companions
  { type: 'beacon', x: 300, y: 700, label: 'NAV BEACON', status: 'PULSING', pickup: null },
  { type: 'buoy', x: 520, y: 920, label: 'RELAY BUOY', status: 'ONLINE', pickup: 'data' },
  { type: 'array', x: 280, y: 900, label: 'SOLAR ARRAY', status: 'CHARGING', pickup: null },
  { type: 'wreck', x: 520, y: 690, label: 'WRECK', status: 'SALVAGEABLE', pickup: 'ore' },
  // VESSA DRIFT companions
  { type: 'wreck', x: 820, y: 700, label: 'WRECK', status: 'SALVAGEABLE', pickup: 'ore' },
  { type: 'buoy', x: 1010, y: 900, label: 'RELAY BUOY', status: 'ONLINE', pickup: 'data' },
  { type: 'deposit', x: 980, y: 700, label: 'ORE DEPOSIT', status: 'RICH', pickup: 'ore' },
  { type: 'shard', x: 820, y: 910, label: 'ICE SHARD', status: 'DRIFTING', pickup: null },
  // PYRA companions
  { type: 'deposit', x: 1400, y: 560, label: 'ORE DEPOSIT', status: 'RICH', pickup: 'ore' },
  { type: 'beacon', x: 1620, y: 560, label: 'NAV BEACON', status: 'PULSING', pickup: null },
  { type: 'wreck', x: 1560, y: 340, label: 'WRECK', status: 'SALVAGEABLE', pickup: 'ore' },
  { type: 'buoy', x: 1380, y: 340, label: 'RELAY BUOY', status: 'ONLINE', pickup: 'data' },
  // THESSA companions
  { type: 'shard', x: 1780, y: 1000, label: 'ICE SHARD', status: 'DRIFTING', pickup: null },
  { type: 'deposit', x: 2020, y: 1000, label: 'ORE DEPOSIT', status: 'RICH', pickup: 'ore' },
  { type: 'buoy', x: 1800, y: 1220, label: 'RELAY BUOY', status: 'ONLINE', pickup: 'data' },
  { type: 'monolith', x: 2020, y: 1220, label: 'MONOLITH', status: 'UNKNOWN', pickup: null },
  // VERMIL RUINS companions
  { type: 'monolith', x: 1080, y: 1250, label: 'MONOLITH', status: 'UNKNOWN', pickup: null },
  { type: 'wreck', x: 1320, y: 1250, label: 'WRECK', status: 'SALVAGEABLE', pickup: 'ore' },
  { type: 'deposit', x: 1080, y: 1450, label: 'ORE DEPOSIT', status: 'RICH', pickup: 'ore' },
  { type: 'beacon', x: 1320, y: 1450, label: 'NAV BEACON', status: 'PULSING', pickup: null },
  // KORVAC STATION companions
  { type: 'array', x: 1250, y: 850, label: 'SOLAR ARRAY', status: 'CHARGING', pickup: null },
  { type: 'wreck', x: 1450, y: 850, label: 'WRECK', status: 'SALVAGEABLE', pickup: 'ore' },
  { type: 'buoy', x: 1250, y: 1050, label: 'RELAY BUOY', status: 'ONLINE', pickup: 'data' },
  { type: 'deposit', x: 1450, y: 1050, label: 'ORE DEPOSIT', status: 'RICH', pickup: 'ore' },
  // ORRIN MOON companions
  { type: 'buoy', x: 1080, y: 300, label: 'RELAY BUOY', status: 'ONLINE', pickup: 'data' },
  { type: 'beacon', x: 1300, y: 260, label: 'NAV BEACON', status: 'PULSING', pickup: null },
  { type: 'shard', x: 1080, y: 500, label: 'ICE SHARD', status: 'DRIFTING', pickup: null },
  { type: 'wreck', x: 1320, y: 500, label: 'WRECK', status: 'SALVAGEABLE', pickup: 'ore' },
  // THE SIGNAL companions
  { type: 'beacon', x: 1980, y: 350, label: 'NAV BEACON', status: 'PULSING', pickup: null },
  { type: 'buoy', x: 1980, y: 550, label: 'RELAY BUOY', status: 'ONLINE', pickup: 'data' },
  { type: 'shard', x: 2220, y: 350, label: 'ICE SHARD', status: 'DRIFTING', pickup: null },
  { type: 'monolith', x: 2220, y: 550, label: 'MONOLITH', status: 'UNKNOWN', pickup: null },
];

// HUD layout (Stage 5, DEF-G4-21): a 24 px compass strip runs along
// the top edge; the resource / score / minimap panels sit 30 px down
// so nothing collides with it. input.js reads the same numbers.
export const HUD_LAYOUT = { compassHeight: 24, top: 30 };

// Fuel canisters placed near the intended route legs.
export const CANISTERS = [
  { x: 760, y: 540 },
  { x: 1700, y: 800 },
  { x: 1500, y: 1050 },
  { x: 950, y: 1150 },
];

// Score (progression.md §2).
export const SCORE = {
  discovery: 100,
  final: 300,
  timeBonusPerSecond: 2, // (300 - seconds elapsed) * 2
  fuelBonusPerUnit: 2, // fuel remaining * 2
};

// Named moments (game-design.md §6, BEDAH-02): 72 px centre-frame text.
export const MOMENTS = {
  first: 'FIRST CONTACT!',
  fourth: 'SIGNAL DECODED!',
  final: 'THE SIGNAL FOUND!',
};

// Fixed simulation step — keeps ?shot= staging deterministic.
export const STEP = 1 / 60;
