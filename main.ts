// Signal of Halcyon Reach — entry program (Node 22, standard library only).
//
// This program hands the game in. It copies this repository's game/ and
// screenshots/ into the output directory and writes output/dossier.json
// with buildDossier from the vendored make.fun library, so the sealed
// scorer can check the entry and the judge can read it.
//
// The game itself is plain static files: game/index.html opens in a
// desktop browser and plays offline (keyboard + mouse, no network).
// Fly the survey ship SS Meridian across the Halcyon Reach, scan six
// sites, and decode the signal before the storm front arrives.
//
// Run it locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.
// It must run twice and write the same bytes both times: there is no
// timestamp, no randomness and no unstable ordering anywhere below.

import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps, from the bounty rules: the dossier text is
// capped at 160 KiB; at most 4 screenshots of at most 256 KiB each;
// game/ holds at most 993 files and directories and 48 MiB in all,
// with no path under game/ longer than 1000 bytes. These caps only
// refuse an entry the scorer would refuse anyway.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first refusal it meets. List every
  // refusal this entry has, so a local run shows them all at once
  // instead of one per run, then exit non-zero. The grader keeps a
  // run's output from you, so read this on a local run before submit.
  console.error(explainRefusal(out, caps, err));
  process.exitCode = 1;
}

// ---- refusal diagnosis (own code, written for this entry) ----

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

function isDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function readDir(path: string, label: string, problems: string[]): { name: string; isFile: boolean; isDirectory: boolean }[] {
  try {
    return readdirSync(path, { withFileTypes: true }).map((e) => ({
      name: e.name,
      isFile: e.isFile(),
      isDirectory: e.isDirectory(),
    }));
  } catch {
    problems.push(`dossier: ${label} cannot be read`);
    return [];
  }
}

function checkGameTree(dir: string, caps: DossierCaps, problems: string[]): void {
  const root = join(dir, 'game');
  if (!isDir(root)) {
    problems.push('dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
    return;
  }
  const maxEntries = caps.game_max_files ?? Infinity;
  const maxBytes = caps.game_max_bytes ?? Infinity;
  const maxPath = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  let entries = 0;
  let totalBytes = 0;
  let indexBytes: number | null = null;
  let indexIsDir = false;
  const biggest: { path: string; bytes: number }[] = [];
  const queue: string[] = [''];
  while (queue.length > 0) {
    const rel = queue.pop()!;
    const shown = rel === '' ? 'game/' : `game/${rel}/`;
    for (const e of readDir(rel === '' ? root : join(root, rel), shown, problems)) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      entries += 1;
      if (Buffer.byteLength(path) > maxPath) {
        problems.push(`dossier cap: game/${path} is a path of ${fmt(Buffer.byteLength(path))} bytes (max ${fmt(maxPath)})`);
      }
      const full = join(root, path);
      const st = lstatSync(full);
      if (e.isDirectory) {
        if (path === 'index.html') indexIsDir = true;
        queue.push(path);
      } else if (st.isFile()) {
        totalBytes += st.size;
        biggest.push({ path, bytes: st.size });
        if (path === 'index.html') indexBytes = st.size;
      } else {
        problems.push(`dossier: game/${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
      }
    }
  }
  if (entries > maxEntries) {
    problems.push(`dossier cap: game/ has ${fmt(entries)} files and directories (max ${fmt(maxEntries)})`);
  }
  if (totalBytes > maxBytes) {
    const top = [...biggest].sort((a, b) => b.bytes - a.bytes).slice(0, 3)
      .map((f) => `game/${f.path} (${fmt(f.bytes)} bytes)`).join(', ');
    problems.push(`dossier cap: game/'s files come to ${fmt(totalBytes)} bytes (max ${fmt(maxBytes)}); the largest: ${top}`);
  }
  if (indexIsDir) problems.push('dossier: game/index.html is a directory, not the page');
  else if (indexBytes === null) problems.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  else if (indexBytes > INDEX_HTML_MAX_BYTES) problems.push(`dossier cap: game/index.html is ${fmt(indexBytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
}

function checkScreenshots(dir: string, caps: DossierCaps, problems: string[]): void {
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    problems.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
    return;
  }
  const shots = readDir(shotsDir, 'screenshots/', problems)
    .filter((e) => e.isFile && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (shots.length === 0) problems.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  if (shots.length > maxShots) {
    problems.push(`dossier cap: screenshots/ has ${fmt(shots.length)} files (max ${fmt(maxShots)}): ${shots.join(', ')}`);
  }
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      problems.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const bytes = lstatSync(path).size;
    if (bytes > maxShotBytes) {
      problems.push(`dossier cap: screenshots/${name} is ${fmt(bytes)} bytes (max ${fmt(maxShotBytes)})`);
    }
    const head = Buffer.alloc(8);
    const fd = openSync(path, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) {
      problems.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images)`);
    }
  }
}

function explainRefusal(dir: string, caps: DossierCaps, err: Error): string {
  const problems: string[] = [];
  try {
    checkGameTree(dir, caps, problems);
    checkScreenshots(dir, caps, problems);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below
    // still name what it refused.
  }
  if (problems.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${problems.length === 1 ? '1 reason' : `${problems.length} reasons`}):`,
    ...problems.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
