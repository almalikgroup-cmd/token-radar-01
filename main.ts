// Token Radar: build the launch radar from the sealed DefiLlama snapshot.
//
//   node main.ts [--input /input/snapshot.json] [--output /output]
//
// Reads the snapshot, ranks every rankable pre-token protocol with model "radar-2"
// (see lib/model.ts), writes board.json and data.js, copies dashboard/ and screenshots/
// into the output directory, and writes dossier.json from them with the kit's
// vendor/makefun-board.ts. Standard library only. Deterministic: the same snapshot
// always writes the same bytes; run it twice and the outputs are byte-identical.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AS_OF, MODEL, buildRadar, liveSummary, type BoardRow, type Protocol, type Snapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const INPUT_DEFAULT = '/input/snapshot.json';
const OUTPUT_DEFAULT = '/output';

function parseArgs(argv: string[]): { input: string; output: string } {
  let input = INPUT_DEFAULT;
  let output = OUTPUT_DEFAULT;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--input') input = argv[++i] ?? input;
    else if (a === '--output') output = argv[++i] ?? output;
    else if (a === '--help') {
      process.stdout.write('Usage: node main.ts [--input <snapshot.json>] [--output <dir>]\n');
      process.exit(0);
    } else {
      throw new Error(`main: unknown argument ${a}`);
    }
  }
  return { input, output };
}

function parseSnapshot(path: string): Snapshot {
  const raw = readFileSync(path, 'utf8');
  const s = JSON.parse(raw) as Snapshot;
  if (typeof s.as_of !== 'string' || typeof s.source !== 'string' || typeof s.floor_usd !== 'number') throw new Error('main: the snapshot is missing as_of, source or floor_usd');
  if (!Array.isArray(s.watchlist) || !Array.isArray(s.protocols)) throw new Error('main: the snapshot is missing watchlist or protocols');
  for (const p of s.protocols as Protocol[]) {
    if (typeof p.slug !== 'string' || p.slug === '' || typeof p.name !== 'string' || p.name === '') throw new Error('main: a protocol is missing its slug or name');
    if (!Array.isArray(p.chains) || typeof p.tvl_usd !== 'number' || p.tvl_usd <= 0) throw new Error(`main: protocol ${p.slug} is missing chains or a positive tvl_usd`);
  }
  return s;
}

/** The board's own self-check, the same gate the scorer runs, in miniature. */
export function boardIssue(rows: BoardRow[], watchlist: string[]): string | null {
  if (rows.length < 100 || rows.length > 4000) return `board: ${rows.length} rows, outside 100-4000`;
  const slugs = new Set<string>();
  let prev = Number.POSITIVE_INFINITY;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (r.rank !== i + 1) return `board: row ${i} has rank ${r.rank}, not ${i + 1}`;
    if (r.implied_value_usd > prev) return `board: implied values are not non-increasing at rank ${r.rank}`;
    prev = r.implied_value_usd;
    if (r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000 || !Number.isInteger(r.implied_value_usd)) return `board: rank ${r.rank} has an implied value outside the allowed range`;
    if (slugs.has(r.slug)) return `board: slug ${r.slug} appears twice`;
    slugs.add(r.slug);
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `board: rank ${r.rank} has ${r.farm_steps.length} farm steps, outside 3-12`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `board: rank ${r.rank} has a farm step of ${t.length} characters, outside 20-600`;
    }
  }
  for (const w of watchlist) if (!slugs.has(w)) return `board: watchlist slug ${w} is missing`;
  return null;
}

const PLAIN_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function copyTree(src: string, dst: string, what: string, maxBytes: number): void {
  mkdirSync(dst, { recursive: true });
  const names = readdirSync(src, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const e of names) {
    if (e.name.startsWith('.')) continue;
    if (!PLAIN_NAME.test(e.name)) throw new Error(`main: ${what}/${e.name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    if (e.isDirectory()) {
      if (e.name.startsWith('.')) throw new Error(`main: ${what}/${e.name} is a dot-directory`);
      copyTree(join(src, e.name), join(dst, e.name), `${what}/${e.name}`, maxBytes);
    } else if (e.isFile()) {
      const size = statSync(join(src, e.name)).size;
      if (size > maxBytes) throw new Error(`main: ${what}/${e.name} is ${size} bytes, over the ${maxBytes} cap`);
      copyFileSync(join(src, e.name), join(dst, e.name));
    } else {
      throw new Error(`main: ${what}/${e.name} is neither a file nor a directory`);
    }
  }
}

function main(): void {
  const { input, output } = parseArgs(process.argv.slice(2));
  const snapshot = parseSnapshot(input);
  if (snapshot.as_of !== AS_OF) process.stderr.write(`main: warning: the snapshot as_of is ${snapshot.as_of}, the model was tuned for ${AS_OF}\n`);
  const { rows, setAside, live } = buildRadar(snapshot);
  const issue = boardIssue(rows, snapshot.watchlist);
  if (issue !== null) throw new Error(issue);

  mkdirSync(output, { recursive: true });
  const board = { model: MODEL, as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd, rows };
  writeFileSync(join(output, 'board.json'), `${JSON.stringify(board, null, 2)}\n`, 'utf8');

  const data = {
    model: MODEL,
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    watchlist_count: snapshot.watchlist.length,
    total_implied_usd: rows.reduce((n, r) => n + r.implied_value_usd, 0),
    rows: rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      rank: r.rank,
      implied_value_usd: r.implied_value_usd,
      growth: r.growth,
      maturity: r.maturity,
      breadth: r.breadth,
      age_days: r.age_days,
      farm_steps: r.farm_steps,
      watchlist: r.watchlist,
    })),
    live: live.map(liveSummary),
    set_aside: setAside,
  };
  writeFileSync(join(output, 'data.js'), `window.RADAR=${JSON.stringify(data)};\n`, 'utf8');

  copyTree(join(REPO_ROOT, 'dashboard'), join(output, 'dashboard'), 'dashboard', 4 * 1024 * 1024);
  copyTree(join(REPO_ROOT, 'screenshots'), join(output, 'screenshots'), 'screenshots', 524_288);
  writeFileSync(join(output, 'dossier.json'), buildDossier(output, { text_max_bytes: 65536, screenshots: { max: 4, max_bytes: 524288 }, dashboard: { max_files: 400, max_bytes: 4194304 } }));

  process.stdout.write(`token-radar ${MODEL}: ${rows.length} rows (${snapshot.watchlist.length} watchlist), ${live.length} live rows, ${setAside.length} set aside; board.json + data.js + dashboard + screenshots + dossier.json written to ${resolve(output)}\n`);
}

main();
