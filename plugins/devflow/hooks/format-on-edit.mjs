#!/usr/bin/env node
// PostToolUse hook for Edit / Write / MultiEdit (only in repos with a .devflow.json): run the formatter of
// the gate area that owns the edited file — `areas[].format` — so formatting never reaches the gate or
// the reviewer. Best effort: a missing or failing formatter is ignored (the land gate still lints).
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { repoRoot, loadConfig } from '../kit/scripts/devflow/config.mjs';
import { formatFile } from '../kit/scripts/devflow/format-file.mjs';

let input = '';
for await (const chunk of process.stdin) input += chunk;
let payload;
try {
  payload = JSON.parse(input);
} catch {
  process.exit(0);
}
const file = payload.tool_input?.file_path;
if (!file || !existsSync(file)) process.exit(0);

const root = repoRoot(dirname(file));
const cfg = loadConfig(root);
if (!cfg.found) process.exit(0);

formatFile(root, cfg, file);
