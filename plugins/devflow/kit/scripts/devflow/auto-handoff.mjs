// The machine half of a handoff, saved by the PreCompact / SessionEnd hooks: what git knows about an
// unfinished task branch. Kept in the worktree's git dir, so it never dirties the tree, never changes the
// gate cache key and never touches the human-written handoff note.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const git = (cwd, args) => {
  const r = spawnSync('git', ['-c', 'core.quotepath=off', ...args], { cwd, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trimEnd() : '';
};

const list = (lines, max) => lines.slice(0, max).join('\n') + (lines.length > max ? `\n… ${lines.length - max} more` : '');

function noteFile(cwd, branch) {
  const dir = git(cwd, ['rev-parse', '--absolute-git-dir']);
  return dir ? join(dir, 'devflow-handoff', `${branch.replace(/\//g, '-')}.md`) : null;
}

/** Save the state of the current task branch; drop the note when nothing is unfinished. */
export function saveState(cwd, cfg, event) {
  const branch = git(cwd, ['branch', '--show-current']);
  if (!branch || [cfg.integrationBranch, cfg.releaseBranch].includes(branch)) return null;
  const file = noteFile(cwd, branch);
  if (!file) return null;
  const base = git(cwd, ['rev-parse', '--verify', '-q', cfg.integrationBranch]) ? cfg.integrationBranch : cfg.releaseBranch;
  const commits = git(cwd, ['log', '--reverse', '--format=- %h %s', `${base}..HEAD`]).split('\n').filter(Boolean);
  const dirty = git(cwd, ['status', '--porcelain']).split('\n').filter(Boolean);
  if (!commits.length && !dirty.length) {
    rmSync(file, { force: true });
    return null;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, [
    `Saved ${new Date().toISOString()} on ${event} · branch ${branch} · ${resolve(git(cwd, ['rev-parse', '--show-toplevel']))}`,
    `Commits not yet in ${base}:`, commits.length ? list(commits, 15) : '- (none)',
    'Uncommitted:', dirty.length ? list(dirty, 20) : '(clean)',
    '',
  ].join('\n'));
  return file;
}

/** Text for SessionStart: the note of this branch, plus where other worktrees left unfinished work. */
export function savedState(cwd) {
  const out = [];
  const branch = git(cwd, ['branch', '--show-current']);
  const own = branch && noteFile(cwd, branch);
  if (own && existsSync(own)) {
    out.push(`=== Auto-saved git state (compaction / session end; git is the truth if it moved since) ===\n${readFileSync(own, 'utf8').trimEnd()}`);
  }
  const others = [];
  for (const block of git(cwd, ['worktree', 'list', '--porcelain']).split('\n\n')) {
    const path = block.match(/^worktree (.+)$/m)?.[1];
    const b = block.match(/^branch refs\/heads\/(.+)$/m)?.[1];
    if (!path || !b || b === branch || !existsSync(path)) continue;
    const file = noteFile(path, b);
    if (file && existsSync(file)) others.push(`- ${b} (${path}): ${file}`);
  }
  if (others.length) out.push(`=== Unfinished task worktrees with an auto-saved state ===\n${list(others, 5)}`);
  return out.join('\n');
}
