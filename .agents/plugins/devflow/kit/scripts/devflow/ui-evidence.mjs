// UI evidence: a diff that touches a declared UI area does not land without screenshots of exactly that
// content, one per required viewport. Config: "ui": { "paths": ["^frontend/src/"], "viewports": [...] }.
// Kept in the common git dir, keyed by content, so every worktree of the clone sees it.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { worktreeTree } from './gate-cache.mjs';

const IMAGES = ['.png', '.jpg', '.jpeg', '.webp'];

const git = (root, args) => {
  const r = spawnSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr.trim()}`);
  return r.stdout.trim();
};

export const viewports = cfg => cfg.ui?.viewports ?? ['desktop', 'mobile'];

/** { key, files } for the UI files changed vs base (committed or not), or null when there are none. */
export function uiChange(root, cfg, base) {
  if (!cfg.ui?.paths) return null;
  const ui = [cfg.ui.paths].flat().map(p => new RegExp(p));
  const tests = (cfg.testPaths ?? []).map(p => new RegExp(p));
  const tree = worktreeTree(root);
  if (!tree) throw new Error('cannot snapshot the working tree');
  const lines = git(root, ['diff-tree', '-r', '--no-renames', git(root, ['merge-base', base, 'HEAD']), tree])
    .split('\n').filter(Boolean)
    .map(l => { const [meta, file] = l.split('\t'); return { file, blob: meta.split(' ')[3] }; })
    .filter(({ file }) => ui.some(re => re.test(file)) && !tests.some(re => re.test(file)));
  if (!lines.length) return null;
  const key = createHash('sha1').update(lines.map(l => `${l.file} ${l.blob}`).join('\n')).digest('hex');
  return { key, files: lines.map(l => l.file) };
}

const store = (root, key) => join(resolve(root, git(root, ['rev-parse', '--git-common-dir'])), 'devflow-logs', 'ui-evidence', `${key}.json`);

/** Record "viewport=path" shots for the current UI content. Returns an error message, or null. */
export function recordEvidence(root, cfg, base, shots) {
  const change = uiChange(root, cfg, base);
  if (!change) return cfg.ui?.paths ? 'the diff touches no UI file: nothing to record.' : 'no "ui.paths" in .devflow.json.';
  const given = {};
  for (const s of shots) {
    const [view, ...rest] = s.split('=');
    const file = resolve(root, rest.join('='));
    if (!viewports(cfg).includes(view)) return `unknown viewport "${view}" (expected: ${viewports(cfg).join(', ')}).`;
    if (!IMAGES.includes(extname(file).toLowerCase()) || !existsSync(file) || !statSync(file).size) {
      return `not a screenshot file: ${rest.join('=')}`;
    }
    given[view] = file;
  }
  const missing = viewports(cfg).filter(v => !given[v]);
  if (missing.length) return `missing screenshot for: ${missing.join(', ')}.`;
  const out = store(root, change.key);
  mkdirSync(join(out, '..'), { recursive: true });
  writeFileSync(out, JSON.stringify({ time: new Date().toISOString(), files: change.files, shots: given }, null, 2));
  return null;
}

/** null when nothing is required or evidence exists; else the refusal message. */
export function missingEvidence(root, cfg, base) {
  const change = uiChange(root, cfg, base);
  if (!change || existsSync(store(root, change.key))) return null;
  return `UI files changed and there is no verify-app evidence for this exact content:\n` +
    change.files.slice(0, 8).map(f => `    ${f}`).join('\n') + (change.files.length > 8 ? `\n    … ${change.files.length - 8} more` : '') +
    `\n  Run the app (skill verify-app), take a screenshot per viewport (${viewports(cfg).join(', ')}), then:\n` +
    `    node scripts/devflow/flow.mjs ui-evidence ${viewports(cfg).map(v => `--shot ${v}=<file.png>`).join(' ')}`;
}
