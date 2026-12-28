// Run the formatter of the gate area that owns one edited file (`areas[].format`); used by both runtimes'
// format-on-edit hooks. Best effort: a missing or failing formatter is ignored (the land gate still lints).
import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { extname, isAbsolute, join, relative, sep } from 'node:path';

export function formatFile(root, cfg, file) {
  const inRepo = relative(root, file);
  if (isAbsolute(inRepo) || inRepo === '..' || inRepo.startsWith(`..${sep}`)) return;
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return;
  const rel = inRepo.replace(/\\/g, '/');
  const fmt = cfg.areas.find(a => a.format && a.paths.some(p => rel.startsWith(p)))?.format;
  if (!fmt || (fmt.extensions && !fmt.extensions.includes(extname(file)))) return;

  const cwd = join(root, fmt.cwd ?? '');
  const fromCwd = relative(cwd, file);
  const path = fromCwd.startsWith('-') ? `.${sep}${fromCwd}` : fromCwd; // never read as an option
  const options = { cwd, stdio: 'ignore', timeout: 30000 };
  // The path must stay one argument, never shell syntax. cmd.exe has no quoting that stops %VAR% expansion
  // of a literal, so it goes through an environment variable (expanded once, delayed expansion off).
  if (process.platform === 'win32') {
    const command = `${fmt.runWin ?? fmt.run} "%DEVFLOW_FORMAT_FILE%"`;
    spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/v:off', '/s', '/c', `"${command}"`],
      { ...options, windowsVerbatimArguments: true, env: { ...process.env, DEVFLOW_FORMAT_FILE: path } });
  } else {
    spawnSync(`${fmt.run} '${path.replace(/'/g, `'\\''`)}'`, { ...options, shell: true });
  }
}
