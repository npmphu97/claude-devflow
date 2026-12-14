#!/usr/bin/env node
// Codex PostToolUse hook for apply_patch: format patched files in configured gate areas.
import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { repoRoot, loadConfig } from '../kit/scripts/devflow/config.mjs';

let input = '';
for await (const chunk of process.stdin) input += chunk;
let payload;
try { payload = JSON.parse(input); } catch { process.exit(0); }
const patch = payload.tool_input?.command;
if (typeof patch !== 'string') process.exit(0);
const paths = new Set();
for (const match of patch.matchAll(/^\*\*\* (?:Update|Add) File: ([^\r\n]+)(?:\r?\n\*\*\* Move to: ([^\r\n]+))?/gm)) {
  paths.add(match[2] ?? match[1]);
}
for (const match of patch.matchAll(/^diff --git a\/(.+) b\/(.+)$/gm)) paths.add(match[2]);
if (!paths.size) process.exit(0);

const sessionCwd = payload.cwd || process.cwd();
const editCwd = resolve(sessionCwd, payload.tool_input?.workdir || '.');
const root = repoRoot(editCwd);
const cfg = loadConfig(root);
if (!cfg.found) process.exit(0);
for (const entry of paths) {
  const file = resolve(editCwd, entry);
  const repoPath = relative(root, file);
  if (isAbsolute(repoPath) || repoPath === '..' || repoPath.startsWith(`..${sep}`)) continue;
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) continue;
  const rel = repoPath.replace(/\\/g, '/');
  const area = cfg.areas.find(a => a.format && a.paths.some(p => rel.startsWith(p)));
  const fmt = area?.format;
  if (!fmt || (fmt.extensions && !fmt.extensions.includes(extname(file)))) continue;
  const cwd = join(root, fmt.cwd ?? '');
  const fileArg = relative(cwd, file);
  const path = fileArg.startsWith('-') ? `.${sep}${fileArg}` : fileArg;
  const options = { cwd, stdio: 'ignore', timeout: 30000 };
  if (process.platform === 'win32') {
    const command = `${fmt.runWin ?? fmt.run} "%DEVFLOW_FORMAT_FILE%"`;
    spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/v:off', '/s', '/c', `"${command}"`], {
      ...options,
      windowsVerbatimArguments: true,
      env: { ...process.env, DEVFLOW_FORMAT_FILE: path },
    });
  } else {
    const arg = `'${path.replace(/'/g, `'\\''`)}'`;
    spawnSync(`${fmt.run} ${arg}`, { ...options, shell: true });
  }
}


