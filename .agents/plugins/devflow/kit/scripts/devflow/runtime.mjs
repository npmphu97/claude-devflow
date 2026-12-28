// Codex values of kit/scripts/devflow/runtime.mjs — copied over it by scripts/sync-codex.mjs.
export const RUNTIME = {
  id: 'codex',
  agentName: 'Codex',
  stateDir: '.agents',
  memoryFile: 'AGENTS.md',
  cloudEnv: 'CODEX_CLOUD',
  initSkillDir: 'devflow-init',
  skill: name => `$devflow-${name}`,
  skillRef: name => `$devflow-${name}`,
  archiveSpecSkill: '$openspec-archive-change',
  enterWorktree: path => 'Codex: use the printed worktree path as the working directory for subsequent commands',
  leaveWorktree: 'return to the main checkout',
};
