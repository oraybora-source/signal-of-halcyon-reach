[![make.fun](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/oraybora-source/signal-of-halcyon-reach/rank.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/oraybora-source/signal-of-halcyon-reach/reward.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)

# Signal of Halcyon Reach

A complete space exploration game for the [make.fun best space exploration game bounty](https://make.fun/c/best-space-exploration-game-20261204-1200).

Fly the survey ship **SS Meridian** across the Halcyon Reach. Scan six named
sites, decode the signal they share, and get home before the storm front
catches you. Fuel is the decision: every burn costs fuel, canisters refill
it, and the fastest route is rarely the cheapest one.

## How to play

- **Desktop browser, keyboard + mouse.** Open `game/index.html` from any
  static HTTP server (for example `node serve.ts`, then
  <http://localhost:8080>).
- **Thrust:** WASD or arrow keys. **Scan:** hold E near a site when slow
  enough. **Pause:** Esc. **Restart:** R on an end screen.
- **Goal:** scan all six sites — Vessa, Orrin, Pyra, Thessa, Vermil and
  Korvac — then decode the signal at the final site. Watch **FUEL**,
  **HULL** and the mission clock: run out of fuel and you strand, lose
  your hull and the ship is lost, let the storm arrive and the signal dies.
- **Discovery log:** every scan is written to the ship's log (bottom left),
  with what was found and what it changes about the next move.

## What is in this repository

- `game/` — the game as static files: `index.html` plus ES modules under
  `game/src/` (one clear job per file: world rules, rendering, input,
  audio, seeded randomness, deterministic screenshot staging). No build
  step, no network request, no library: everything is drawn and sounded
  by the game's own code.
- `screenshots/` — four real renders of the game's own code in a browser:
  first contact, launch, a scan in progress, and the decoded signal.
- `main.ts` — the Node 22 entry program (standard library only). It copies
  `game/` and `screenshots/` to `/output` and writes
  `/output/dossier.json` with `buildDossier` from `vendor/makefun-game.ts`.
  Run it with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.
- `vendor/makefun-game.ts` — the kit's library, unchanged.
- `LICENSE` — MIT.

## Originality

Signal of Halcyon Reach is an original game: its own names (SS Meridian,
the Halcyon Reach, Vessa, Orrin, Pyra, Thessa, Vermil, Korvac), its own
procedural art and synthesised sound, and its own rules. It copies no
commercial game.
