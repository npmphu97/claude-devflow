// The only file that differs between the Claude Code and the Codex package: every runtime-specific name.
// Edit the Claude package and run `node scripts/sync-codex.mjs` — never edit the Codex copies by hand.
export const RUNTIME = {
  id: 'claude',
  agentName: 'Claude Code',
  stateDir: '.claude',
  memoryFile: 'CLAUDE.md',
  cloudEnv: 'CLAUDE_CODE_REMOTE',
  initSkillDir: 'init',
  skill: name => `/devflow:${name}`,
  skillRef: name => `devflow:${name}`,
  archiveSpecSkill: '/openspec-archive-change',
  enterWorktree: path => `Agent: EnterWorktree(path="${path}")`,
  leaveWorktree: 'leave this worktree (ExitWorktree keep)',
};
