#!/usr/bin/env node
// PreCompact + SessionEnd hook: save the git state of an unfinished task branch (auto-handoff.mjs).
// Never fails and never prints: it must not get in the way of compaction or closing.
import { repoRoot, loadConfig } from '../kit/scripts/devflow/config.mjs';
import { saveState } from '../kit/scripts/devflow/auto-handoff.mjs';

try {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const payload = JSON.parse(input || '{}');
  const root = repoRoot(payload.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const cfg = root && loadConfig(root);
  if (cfg?.found) saveState(root, cfg, payload.hook_event_name || 'hook');
} catch { /* a missing note is better than a blocked session */ }
