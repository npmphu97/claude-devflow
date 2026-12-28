#!/usr/bin/env node
// Codex PostToolUse hook for apply_patch: format patched files in configured gate areas.
import { resolve } from 'node:path';
import { repoRoot, loadConfig } from '../kit/scripts/devflow/config.mjs';
import { formatFile } from '../kit/scripts/devflow/format-file.mjs';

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
for (const entry of paths) formatFile(root, cfg, resolve(editCwd, entry));
