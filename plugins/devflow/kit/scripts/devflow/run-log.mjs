// One line per gate / land run, so retro can see what the gate, the verifier and the reviews actually caught.
// Kept in the main checkout's git dir: shared by every worktree, never committed, nothing to gitignore.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const KEEP_DAYS = 7; // older lines are dropped on the next write

export function runLogFile(cwd = process.cwd()) {
  const r = spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd, encoding: 'utf8' });
  return r.status === 0 ? join(resolve(cwd, r.stdout.trim()), 'devflow-logs', 'runs.jsonl') : null;
}

export function readRuns(cwd) {
  const file = runLogFile(cwd);
  if (!file || !existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').flatMap(l => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
}

/** Drop lines older than KEEP_DAYS. Lines are in time order, so the file is rewritten only when the first is old. */
function prune(cwd, file) {
  const oldest = Date.now() - KEEP_DAYS * 86400_000;
  const runs = readRuns(cwd);
  if (!runs.length || Date.parse(runs[0].time) >= oldest) return;
  writeFileSync(file, runs.filter(r => Date.parse(r.time) >= oldest).map(r => `${JSON.stringify(r)}\n`).join(''));
}

/** Write one entry when the process ends, whatever way it ends. Returns the entry to fill in while running. */
export function recordRun(cwd, entry) {
  const file = runLogFile(cwd);
  if (!file) return entry;
  const report = join(dirname(file), `rules-${process.pid}.json`);
  mkdirSync(dirname(file), { recursive: true });
  process.env.DEVFLOW_RULES_REPORT = report; // hard-rules.mjs writes its ERROR findings here
  process.on('exit', code => {
    try {
      const rules = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')) : [];
      rmSync(report, { force: true });
      prune(cwd, file);
      appendFileSync(file, `${JSON.stringify({ time: new Date().toISOString(), ...entry, result: code ? 'red' : 'ok', rules })}\n`);
    } catch { /* the log never turns a run red */ }
  });
  return entry;
}

/** 'before' = the fix landed together with a feat of its scope, 'after' = that feat had already landed. */
export function fixTiming(runs, feats, fix) {
  const landed = runs.filter(r => r.result === 'ok' && r.commits?.length);
  const at = sha => landed.findIndex(r => r.commits.some(c => c.startsWith(sha) || sha.startsWith(c)));
  const own = at(fix.sha);
  if (own < 0) return 'unknown';
  const places = feats.filter(f => f.scope === fix.scope).map(f => at(f.sha));
  if (places.includes(own)) return 'before';
  return places.some(i => i >= 0 && i < own) ? 'after' : 'unknown';
}

export function summarizeRuns(runs) {
  const count = xs => Object.entries(xs.reduce((a, x) => ((a[x] = (a[x] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);
  const lands = runs.filter(r => r.action !== 'check');
  const reviews = lands.filter(r => r.result === 'ok' && Number.isInteger(r.reviews)).map(r => r.reviews);
  return {
    runs: runs.length,
    red: runs.filter(r => r.result === 'red').length,
    landed: lands.filter(r => r.result === 'ok').length,
    redSteps: count(runs.filter(r => r.result === 'red' && r.step).map(r => r.step)),
    redRules: count(runs.flatMap(r => r.rules ?? [])),
    verifier: Object.fromEntries(count(lands.filter(r => r.result === 'ok').map(r => r.verifier ?? 'not reported'))),
    avgReviews: reviews.length ? reviews.reduce((a, b) => a + b, 0) / reviews.length : null,
  };
}
