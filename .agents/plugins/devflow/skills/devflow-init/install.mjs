#!/usr/bin/env node
// Bootstrap (or update) devflow in a git repo: vendor scripts/devflow/, draft .devflow.json from the
// detected stack, add npm scripts, AGENTS.md section, docs, .gitignore and commitlint config.
// Never overwrites a file that exists (except vendored scripts with --update / --force).
// Usage: node install.mjs [--target <repo>] [--dry-run] [--update] [--force] [--no-package-json]
//                         [--create-package-json] [--create-dev] [--github]
// --github: GitHub mode — task branches are pushed and merged by pull request after CI runs the same gate
// (.github/workflows/devflow-gate.yml); integration branch = release branch unless --create-dev.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, copyFileSync, appendFileSync, chmodSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'kit');
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: node install.mjs [--target <repo>] [--dry-run] [--update] [--force]\n'
    + '                        [--no-package-json | --create-package-json] [--create-dev] [--github]');
  process.exit(0);
}
const flag = f => args.includes(`--${f}`);
const dryRun = flag('dry-run');
const github = flag('github');
const target = args.includes('--target') ? args[args.indexOf('--target') + 1] : process.cwd();

const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: target, encoding: 'utf8' });
if (top.status !== 0) {
  console.error(`✖ ${target} is not inside a git repository (git init first).`);
  process.exit(1);
}
const root = top.stdout.trim();
const report = [];
const did = (what, path) => report.push(`  ${dryRun ? '[dry-run] ' : ''}${what.padEnd(9)} ${path}`);

function write(rel, content, { overwrite = false } = {}) {
  const file = join(root, rel);
  if (existsSync(file) && !overwrite) return did('kept', `${rel} (exists)`);
  const verb = existsSync(file) ? 'updated' : 'created';
  if (!dryRun) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  did(verb, rel);
}
const tpl = name => readFileSync(join(KIT, 'templates', name), 'utf8');
const readJson = p => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };

// ---------- 1. vendored scripts ----------
const scriptsSrc = join(KIT, 'scripts', 'devflow');
for (const f of readdirSync(scriptsSrc)) {
  const rel = `scripts/devflow/${f}`;
  const dest = join(root, rel);
  const same = existsSync(dest) && readFileSync(dest, 'utf8') === readFileSync(join(scriptsSrc, f), 'utf8');
  if (same) { did('same', rel); continue; }
  if (existsSync(dest) && !flag('update') && !flag('force')) { did('kept', `${rel} (differs — rerun with --update to refresh)`); continue; }
  const existed = existsSync(dest);
  if (!dryRun) {
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(scriptsSrc, f), dest);
  }
  did(existed ? 'updated' : 'created', rel);
}
const ignoredPath = p => spawnSync('git', ['check-ignore', '-q', '--no-index', p], { cwd: root }).status === 0;
if (flag('update')) {
  console.log(report.join('\n'));
  // Since 0.5 the queue is one shared, uncommitted file in the main checkout.
  if (!ignoredPath('.agents/task-queue.md')) {
    const tracked = spawnSync('git', ['ls-files', '--error-unmatch', '.agents/task-queue.md'], { cwd: root }).status === 0;
    console.log('\n  ! .agents/task-queue.md is shared by every worktree and should not be committed any more:');
    console.log(`    add "**/.agents/task-queue.md*" to .gitignore${tracked ? ', then: git rm --cached .agents/task-queue.md (commit both as a chore task)' : ''}`);
  }
    // 0.10 moved the generic workflow text out of AGENTS.md into the dev-loop skill.
  const md = existsSync(join(root, 'AGENTS.md')) ? readFileSync(join(root, 'AGENTS.md'), 'utf8') : '';
  const sec = md.match(/<!-- devflow:start[\s\S]*?<!-- devflow:end -->/)?.[0];
  const tplLines = tpl('AGENTS.devflow.md').trimEnd().split('\n').length;
  if (sec && sec.split('\n').length > tplLines + 25) {
    console.log(`  ! AGENTS.md devflow section is ${sec.split('\n').length} lines, the current template ${tplLines}: replace it with kit/templates/AGENTS.devflow.md, keeping what the project filled in (skill $devflow-init, "Cập nhật").`);
  }
  const conf = readJson(join(root, '.devflow.json')) ?? {};
  if (conf.stopGate === undefined) console.log('  ! .devflow.json has no "stopGate" — set it to true to make the agent pass `check` before ending a turn on a task branch.');
  if (!(conf.areas ?? []).some(a => a.format)) console.log('  ! no areas[].format in .devflow.json — add the project formatter so edited files are formatted by the PostToolUse hook.');
  if (conf.mode === 'github' && !existsSync(join(root, '.github', 'workflows', 'devflow-gate.yml'))) console.log('  ! github mode without .github/workflows/devflow-gate.yml — copy kit/templates/github/devflow-gate.yml (replace __INTEGRATION__) so CI runs the gate.');
  if (!existsSync(join(root, '.agents', 'skills', 'verify-app', 'SKILL.md'))) console.log('  ! no .agents/skills/verify-app — run $devflow-verify-setup if the project has an app to run.');
  process.exit(0);
}

// ---------- 2. detect stack → .devflow.json draft ----------
const SKIP = new Set(['node_modules', '.git', '.agents', '.husky', 'docs', 'dist', 'build', 'target', 'out', 'scripts', 'openspec', '.idea', '.vscode']);
const dirs = ['.', ...readdirSync(root).filter(d => !SKIP.has(d) && !d.startsWith('.') && statSync(join(root, d)).isDirectory())];
const has = (d, f) => existsSync(join(root, d, f));

const areas = [];
const versionFiles = [];
const linkDirs = [];
const testHints = [];
for (const d of dirs) {
  const name = d === '.' ? 'root' : d;
  const paths = [d === '.' ? '' : `${d}/`];
  const pkg = has(d, 'package.json') ? readJson(join(root, d, 'package.json')) : null;
  if (pkg) {
    versionFiles.push(d === '.' ? 'package.json' : `${d}/package.json`);
    linkDirs.push(d === '.' ? 'node_modules' : `${d}/node_modules`);
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    const commands = [];
    if (pkg.scripts?.build) commands.push({ label: `${name}: build`, cwd: d, run: 'npm run build' });
    // `ng test` / karma / jest --watch open a browser or watch: leave unit tests for the user to wire.
    if (pkg.scripts?.test && !/\b(ng test|karma|--watch)\b|no test specified/.test(pkg.scripts.test)) {
      commands.push({ label: `${name}: test`, cwd: d, run: 'npm test' });
    } else if (pkg.scripts?.test) testHints.push(`${name}: "npm test" (${pkg.scripts.test}) is interactive — add a CI-style test command by hand`);
    const isTooling = d === '.' && !commands.length && !deps.eslint;
    if (!isTooling && (commands.length || deps.eslint)) {
      areas.push({ name, paths, ...(deps.eslint ? { eslint: { cwd: d, extensions: ['.ts', '.tsx', '.js', '.jsx', '.vue', '.html'] } } : {}), commands,
        ...(deps.prettier ? { format: { cwd: d, run: 'npx --no-install prettier --write --ignore-unknown' } } : {}) });
    }
  }
  if (has(d, 'pom.xml')) {
    versionFiles.push({ file: d === '.' ? 'pom.xml' : `${d}/pom.xml`, type: 'maven' });
    const wrapper = has(d, 'mvnw');
    areas.push({ name: pkg ? `${name}-maven` : name, paths, commands: [{
      label: `${name}: unit tests`, cwd: d,
      run: wrapper ? './mvnw -B test' : 'mvn -B test', runWin: wrapper ? 'mvnw.cmd -B test' : 'mvn -B test',
    }] });
    testHints.push(`${name}: if some tests need a database, exclude them in the gate (e.g. -Dtest='!**/e2e/**,!*IT')`);
  } else if (has(d, 'build.gradle') || has(d, 'build.gradle.kts')) {
    const wrapper = has(d, 'gradlew');
    areas.push({ name, paths, commands: [{ label: `${name}: test`, cwd: d,
      run: wrapper ? './gradlew test' : 'gradle test', runWin: wrapper ? 'gradlew.bat test' : 'gradle test' }] });
  }
  if (has(d, 'pyproject.toml') || has(d, 'requirements.txt')) {
    const py = ['pyproject.toml', 'requirements.txt', 'requirements-dev.txt'].map(f => has(d, f) ? readFileSync(join(root, d, f), 'utf8') : '').join('\n');
    const pyFormat = /\bruff\b/.test(py) ? 'ruff format' : /\bblack\b/.test(py) ? 'black -q' : null;
    areas.push({ name: `${name}-python`, paths, commands: [{ label: `${name}: pytest`, cwd: d, run: 'python -m pytest -q' }],
      ...(pyFormat ? { format: { cwd: d, run: pyFormat, extensions: ['.py'] } } : {}) });
  }
  if (has(d, 'go.mod')) areas.push({ name: `${name}-go`, paths, commands: [{ label: `${name}: go test`, cwd: d, run: 'go vet ./... && go test ./...' }],
    format: { cwd: d, run: 'gofmt -w', extensions: ['.go'] } });
  if (has(d, 'Cargo.toml')) areas.push({ name: `${name}-rust`, paths, commands: [{ label: `${name}: cargo test`, cwd: d, run: 'cargo test' }] });
  if (readdirSync(join(root, d)).some(f => /\.(sln|csproj)$/.test(f))) {
    areas.push({ name: `${name}-dotnet`, paths, commands: [{ label: `${name}: dotnet test`, cwd: d, run: 'dotnet test' }] });
  }
}
if (existsSync(join(root, '.husky'))) linkDirs.push('.husky/_');

const branchExists = b => spawnSync('git', ['rev-parse', '--verify', '--quiet', `refs/heads/${b}`], { cwd: root }).status === 0;
const release = branchExists('main') ? 'main' : branchExists('master') ? 'master' : 'main';
const remote = spawnSync('git', ['remote'], { cwd: root, encoding: 'utf8' }).stdout.split('\n').filter(Boolean)[0] ?? null;

if (github && !remote) {
  console.error('✖ --github needs a git remote pointing at the GitHub repository (git remote add origin <url>).');
  process.exit(1);
}
const integration = github && !flag('create-dev') ? release : 'dev';
const config = {
  $comment: 'devflow config — see the devflow plugin README. Review areas/commands: they are the land gate (and the CI gate in github mode).',
  ...(github ? { mode: 'github' } : {}),
  integrationBranch: integration,
  releaseBranch: release,
  remote,
  linkDirs,
  areas,
  versionFiles: versionFiles.length ? versionFiles : ['package.json'],
  rules: [],
  stopGate: true,
};
write('.devflow.json', `${JSON.stringify(config, null, 2)}\n`);

// ---------- 3. package.json scripts ----------
const SCRIPTS = {
  task: 'node scripts/devflow/flow.mjs task',
  untask: 'node scripts/devflow/flow.mjs untask',
  archive: 'node scripts/devflow/flow.mjs archive',
  ship: 'node scripts/devflow/flow.mjs ship',
  check: 'node scripts/devflow/flow.mjs check',
  land: 'node scripts/devflow/flow.mjs land',
  promote: 'node scripts/devflow/flow.mjs promote',
  sync: 'node scripts/devflow/flow.mjs sync',
  backup: 'node scripts/devflow/flow.mjs backup',
  'cloud-push': 'node scripts/devflow/flow.mjs cloud-push',
  ...(github ? { pr: 'node scripts/devflow/flow.mjs pr', release: 'node scripts/devflow/flow.mjs release' } : {}),
  'hard-rules': 'node scripts/devflow/hard-rules.mjs',
  retro: 'node scripts/devflow/retro.mjs',
  handoff: 'node scripts/devflow/handoff.mjs',
  queue: 'node scripts/devflow/queue.mjs',
  'worktrees:clean': 'node scripts/devflow/worktrees-clean.mjs',
  doctor: 'node scripts/devflow/flow.mjs doctor',
  status: 'node scripts/devflow/flow.mjs status',
  'devflow-test': 'node --test scripts/devflow/devflow.test.mjs',
};
const pkgFile = join(root, 'package.json');
if (!flag('no-package-json') && (existsSync(pkgFile) || flag('create-package-json'))) {
  const pkg = existsSync(pkgFile) ? readJson(pkgFile) : { name: root.split(/[\\/]/).pop().toLowerCase(), private: true };
  if (!pkg) {
    did('skipped', 'package.json (invalid JSON)');
  } else {
    pkg.scripts ??= {};
    const clashes = [];
    for (const [k, v] of Object.entries(SCRIPTS)) {
      if (!pkg.scripts[k]) pkg.scripts[k] = v;
      else if (pkg.scripts[k] !== v) clashes.push(k);
    }
    const existed = existsSync(pkgFile);
    if (!dryRun) writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);
    did(existed ? 'updated' : 'created', `package.json (scripts${clashes.length ? `; kept existing: ${clashes.join(', ')} — use node scripts/devflow/flow.mjs <cmd> for those` : ''})`);
  }
} else {
  did('skipped', 'package.json (none — run node scripts/devflow/flow.mjs <cmd>, or rerun with --create-package-json)');
}

// ---------- 4. docs, AGENTS.md, handoff dir, gitignore, commitlint ----------
const agentsMd = join(root, 'AGENTS.md');
const section = tpl(github ? 'AGENTS.devflow.github.md' : 'AGENTS.devflow.md');
if (existsSync(agentsMd)) {
  if (readFileSync(agentsMd, 'utf8').includes('<!-- devflow:start')) did('kept', 'AGENTS.md (devflow section already there)');
  else {
    if (!dryRun) appendFileSync(agentsMd, `\n${section}`);
    did('appended', 'AGENTS.md (devflow section — fill the <...> placeholders)');
  }
} else write('AGENTS.md', `# AGENTS.md — <tên dự án>\n\n<Tổng quan, kiến trúc, lệnh build/test và quy ước riêng của dự án.>\n\n${section}`);

write('docs/AGENT_WORKFLOW.md', tpl('AGENT_WORKFLOW.md'));
if (github) write('.github/workflows/devflow-gate.yml', tpl('github/devflow-gate.yml').replaceAll('__INTEGRATION__', integration));
write('.agents/handoff/README.md', tpl('handoff-README.md'));
write('.agents/task-queue.md', tpl('task-queue.md'));

// devflow files must be committable: a global excludesFile that ignores AGENTS.md / .agents/ / openspec/
// would silently keep handoff notes and the AGENTS.md section out of git, so re-include them here.
const gitignore = join(root, '.gitignore');
const gi = existsSync(gitignore) ? readFileSync(gitignore, 'utf8') : '';
const lines = [];
for (const [probe, line] of [['AGENTS.md', '!AGENTS.md'], ['.agents/handoff/README.md', '!.agents/'], ['openspec/config.yaml', '!openspec/']]) {
  if (ignoredPath(probe) && !gi.split(/\r?\n/).includes(line)) lines.push(line);
}
if (!/^(\*\*\/)?\/?\.agents\/worktrees\/?$/m.test(gi)) lines.push('**/.agents/worktrees/');
// The task queue is one shared file in the main checkout, never committed (queue-lib.mjs).
if (!/task-queue\.md/.test(gi)) lines.push('**/.agents/task-queue.md*');
// Plan-mode drafts (plansDirectory) are scratch; only the approved per-branch plan in .agents/plans/ is committed.
if (!/plans-draft/.test(gi)) lines.push('**/.agents/plans-draft/');
if (lines.some(l => l === '!.agents/') && !/settings\.local\.json/.test(gi)) lines.push('**/.agents/settings.local.json*');
if (!lines.length) did('kept', '.gitignore (already fine)');
else {
  const header = lines.some(l => l.startsWith('!')) ? '# devflow: keep AGENTS.md / .agents / openspec tracked even if a global excludesFile ignores them\n' : '';
  if (!dryRun) appendFileSync(gitignore, `${gi && !gi.endsWith('\n') ? '\n' : ''}${header}${lines.join('\n')}\n`);
  did('updated', `.gitignore (+ ${lines.join(', ')})`);
}

const commitlintFiles = ['commitlint.config.js', 'commitlint.config.cjs', 'commitlint.config.mjs', 'commitlint.config.ts', '.commitlintrc', '.commitlintrc.json', '.commitlintrc.yml', '.commitlintrc.js'];
if (commitlintFiles.some(f => existsSync(join(root, f)))) did('kept', 'commitlint config (exists)');
else write('commitlint.config.cjs', tpl('commitlint.config.cjs'));
if (existsSync(join(root, '.husky')) || flag('create-package-json') || existsSync(pkgFile)) {
  // The hook must be executable or git silently skips it. Use the local commitlint binary directly:
  // `npx --no -- commitlint` breaks on npm >= 10 (bare `--no` is no longer --no-install).
  write('.husky/commit-msg',
    '#!/bin/sh\n' +
    '# generated by devflow install.mjs — lint the commit message with the repo-local commitlint\n' +
    'if [ -x "node_modules/.bin/commitlint" ]; then\n' +
    '  exec node_modules/.bin/commitlint --edit "$1"\n' +
    'fi\n' +
    'exec npx --no-install commitlint --edit "$1"\n');
  if (!dryRun) chmodSync(join(root, '.husky', 'commit-msg'), 0o755);
}

// ---------- 5. integration branch ----------
if (integration === 'dev' && !branchExists('dev')) {
  if (flag('create-dev')) {
    if (!dryRun) spawnSync('git', ['branch', 'dev', release], { cwd: root, stdio: 'inherit' });
    did('created', `branch dev from ${release}`);
  } else did('todo', `branch dev does not exist — rerun with --create-dev (git branch dev ${release})`);
}

console.log(`devflow install into ${root}\n${report.join('\n')}`);
console.log(`\nDetected gate areas: ${areas.length ? areas.map(a => a.name).join(', ') : '(none — add them to .devflow.json)'}`);
for (const h of testHints) console.log(`  ! ${h}`);
console.log(`\nKit: ${resolve(KIT)}`);











