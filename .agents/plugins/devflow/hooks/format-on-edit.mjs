#!/usr/bin/env node
// Codex PostToolUse hook for apply_patch: format patched files in configured gate areas.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';
import { repoRoot, loadConfig } from '../kit/scripts/devflow/config.mjs';

let input = '';
for await (const chunk of process.stdin) input += chunk;
let payload;
try { payload = JSON.parse(input); } catch { process.exit(0); }
const patch = payload.tool_input?.command ?? '';
const paths = new Set();
for (const match of patch.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)) paths.add(match[1]);
for (const match of patch.matchAll(/^diff --git a\/(.+) b\/(.+)$/gm)) paths.add(match[2]);
if (!paths.size) process.exit(0);

const root = repoRoot(payload.cwd || process.cwd());
if (!root) process.exit(0);
const cfg = loadConfig(root);
if (!cfg.found) process.exit(0);
for (const entry of paths) {
  const file = isAbsolute(entry) ? entry : resolve(root, entry);
  if (!existsSync(file)) continue;
  const rel = relative(root, file).replace(/\\/g, '/');
  const area = cfg.areas.find(a => a.format && a.paths.some(p => rel.startsWith(p)));
  const fmt = area?.format;
  if (!fmt || (fmt.extensions && !fmt.extensions.includes(extname(file)))) continue;
  const cwd = join(root, fmt.cwd ?? '');
  const run = process.platform === 'win32' && fmt.runWin ? fmt.runWin : fmt.run;
  const path = relative(cwd, file);
  const arg = process.platform === 'win32' ? `"${path}"` : `'${path.replace(/'/g, `'\\''`)}'`;
  spawnSync(`${run} ${arg}`, { cwd, shell: true, stdio: 'ignore', timeout: 30000 });
}


