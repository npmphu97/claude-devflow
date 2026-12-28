#!/usr/bin/env node
// Generate the Codex package's copies from the Claude plugin, the single source for everything both share:
// kit/scripts (byte-identical, except runtime.mjs which holds the Codex names), kit/templates and install.mjs.
// Codex hooks, skills and manifests are hand-written and not touched.
//   node scripts/sync-codex.mjs           rewrite the generated files
//   node scripts/sync-codex.mjs --check   fail (exit 1) when a generated file is out of date (CI)
import { existsSync, readdirSync, readFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FROM = join(ROOT, 'plugins', 'devflow');
const TO = join(ROOT, '.agents', 'plugins', 'devflow');
const check = process.argv.includes('--check');

const read = file => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const walk = dir => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [])
  .flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);

/** Runtime names in markdown / yaml templates. `<!-- devflow:start|end` are file markers, not skills. */
const toCodex = text => text
  .replace(/\/(openspec-(?:apply-change|archive-change|update-change|propose|explore))\b/g, (_, skill) => `$${skill}`)
  .replace(/\/?\bdevflow:(?!start|end)(?=[a-z])/g, () => '$devflow-')
  .replace(/`\/clear`/g, 'mở phiên mới')
  .replace(/\.claude\//g, '.agents/')
  .replace(/CLAUDE\.md/g, 'AGENTS.md');

const expected = new Map(); // destination → content
const scripts = join('kit', 'scripts', 'devflow');
for (const file of walk(join(FROM, scripts))) {
  if (file.endsWith('runtime.mjs')) continue;
  expected.set(join(TO, relative(FROM, file)), read(file));
}
expected.set(join(TO, scripts, 'runtime.mjs'), read(join(ROOT, 'scripts', 'codex-runtime.mjs')));
const templates = join('kit', 'templates');
for (const file of walk(join(FROM, templates))) {
  const rel = relative(FROM, file).replace(/CLAUDE\.devflow/, 'AGENTS.devflow');
  expected.set(join(TO, rel), toCodex(read(file)));
}
expected.set(join(TO, 'skills', 'devflow-init', 'install.mjs'), read(join(FROM, 'skills', 'init', 'install.mjs')));

// Skills written once for both runtimes (the others are hand-written per runtime).
for (const name of ['tickets']) {
  const text = toCodex(read(join(FROM, 'skills', name, 'SKILL.md'))).replace(`name: ${name}`, `name: devflow-${name}`);
  expected.set(join(TO, 'skills', `devflow-${name}`, 'SKILL.md'), text);
}

const stale = [...walk(join(TO, scripts)), ...walk(join(TO, templates))].filter(f => !expected.has(f));
const outdated = [...expected].filter(([file, content]) => !existsSync(file) || read(file) !== content);

if (!check) {
  for (const [file, content] of outdated) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  for (const file of stale) rmSync(file);
}
for (const [file] of outdated) console.log(`${check ? 'out of date' : 'wrote'}: ${relative(ROOT, file)}`);
for (const file of stale) console.log(`${check ? 'not generated from any source' : 'removed'}: ${relative(ROOT, file)}`);
if (check && (outdated.length || stale.length)) {
  console.error('✖ the Codex package drifted from plugins/devflow — run: node scripts/sync-codex.mjs, then commit.');
  process.exit(1);
}
if (!outdated.length && !stale.length) console.log('Codex package is in sync.');
