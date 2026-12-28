// A task worktree links node_modules (cfg.linkDirs) to the main checkout, so `npm ci` / `npm install` there
// rewrites the packages the main checkout and every other worktree are using. Used by the guard-bash hook.
import { existsSync, lstatSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const ARG = String.raw`("[^"]*"|'[^']*'|[^\s"')]+)`;
const CD = new RegExp(`^(?:cd|chdir|pushd|sl|Set-Location|Push-Location)\\s+(?:-(?:Literal)?Path\\s+)?${ARG}`, 'i');
const NPM = /^(?:\w+=\S*\s+)*(?:timeout\s+\S+\s+)?npm(?:\.cmd)?\s+(.*)$/;
const REWRITES = new Set(['ci', 'install', 'i', 'add', 'uninstall', 'remove', 'rm', 'un', 'update', 'up', 'upgrade', 'prune', 'dedupe']);

const toPath = (dir, raw) => {
  const p = raw.replace(/^["']|["']$/g, '');
  return resolve(dir, process.platform === 'win32' ? p.replace(/^\/([a-z])(?=\/|$)/i, '$1:') : p);
};
const isLink = p => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };

/** The directory npm would install into: the nearest one upwards that has a package.json. */
function packageDir(dir) {
  for (let d = dir; ; d = dirname(d)) {
    if (existsSync(join(d, 'package.json'))) return d;
    if (dirname(d) === d) return dir;
  }
}

/** Return the block message when `cmd`, run from `cwd`, would write through a linked node_modules, else null. */
export function linkedInstallProblem(cmd, cwd) {
  let dir = cwd;
  let unknownDir = false; // cd into a shell variable: the target cannot be checked
  for (const part of cmd.split(/\r?\n|;|&&|\|\|?|&/)) {
    const segment = part.trim().replace(/^[({]\s*/, '');
    const cd = segment.match(CD);
    if (cd) {
      unknownDir = cd[1].includes('$');
      dir = toPath(dir, cd[1]);
      continue;
    }
    const npm = segment.match(NPM);
    if (!npm) continue;
    const prefix = npm[1].match(new RegExp(`--prefix[\\s=]+${ARG}`));
    const words = npm[1].replace(prefix?.[0] ?? '', '').split(/\s+/);
    const sub = words.find(w => w && !w.startsWith('-'));
    if (!REWRITES.has(sub) || words.includes('-g') || words.includes('--global')) continue;
    if (prefix ? prefix[1].includes('$') : unknownDir) {
      return `npm ${sub} in a directory held in a shell variable cannot be checked — write the path literally.`;
    }
    const target = prefix ? toPath(dir, prefix[1]) : packageDir(dir);
    if (isLink(join(target, 'node_modules'))) {
      return `npm ${sub} in ${target} would rewrite the node_modules it shares with the main checkout and every worktree. `
        + 'Instead: the packages are already linked, so just run your command. If they are broken or a dependency must change, '
        + 'run npm in the main checkout while no other session is using it.';
    }
  }
  return null;
}
