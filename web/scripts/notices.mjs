#!/usr/bin/env node
// node scripts/notices.mjs <package dir> <out file> [--title <text>] [--extra <file>]...
// Licence texts and copyright lines of every package the bundle may ship: the production dependencies of
// <package dir>, walked through node_modules. Run it after `npm ci`; it needs no network and no dependencies.
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const opts = { title: '', extra: [] };
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--title') opts.title = args[++i];
  else if (args[i] === '--extra') opts.extra.push(args[++i]);
  else pos.push(args[i]);
}
if (pos.length !== 2) {
  console.error('usage: notices.mjs <package dir> <out file> [--title <text>] [--extra <file>]...');
  process.exit(2);
}
const [rootDir, outFile] = pos.map((p) => resolve(p));
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

function locate(fromDir, name) {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(candidate)) return realpathSync(dirname(candidate));
    if (dirname(dir) === dir) return null;
  }
}

const found = new Map();
const seen = new Set();
const missing = [];
function walk(dir, root) {
  const real = realpathSync(dir);
  if (seen.has(real)) return;
  seen.add(real);
  const pkg = readJson(join(real, 'package.json'));
  if (!root) found.set(`${pkg.name}@${pkg.version}`, { pkg, dir: real });
  const deps = { ...pkg.dependencies, ...pkg.optionalDependencies };
  for (const name of Object.keys(deps)) {
    if (name.startsWith('@types/')) continue;
    const at = locate(real, name);
    if (at) walk(at, false);
    else if (!(pkg.optionalDependencies && name in pkg.optionalDependencies)) missing.push(`${name} (from ${pkg.name})`);
  }
}
walk(rootDir, true);

const LICENCE_FILE = /^(licen[cs]e|copying|notice)([.-].*)?$/i;
const licenceTexts = (dir) =>
  readdirSync(dir).filter((f) => LICENCE_FILE.test(f)).sort().map((f) => readFileSync(join(dir, f), 'utf8').trim());
function licenceName(pkg) {
  if (typeof pkg.license === 'string') return pkg.license;
  if (pkg.license?.type) return pkg.license.type;
  if (Array.isArray(pkg.licenses)) return pkg.licenses.map((l) => l.type ?? l).join(' OR ');
  return 'UNKNOWN';
}
const person = (p) => (!p ? '' : typeof p === 'string' ? p : [p.name, p.email && `<${p.email}>`].filter(Boolean).join(' '));
function repoUrl(pkg) {
  const r = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  return (r ?? pkg.homepage ?? '').replace(/^git\+/, '').replace(/\.git$/, '');
}

const entries = [...found.values()].sort((a, b) => a.pkg.name.localeCompare(b.pkg.name));
const rule = '='.repeat(78);
const out = [opts.title || 'Third-party software notices', ''];
out.push('This product ships the open-source packages listed below. Each one is used under its licence;');
out.push('the full licence texts and copyright notices follow the list.', '');
for (const { pkg } of entries) out.push(`- ${pkg.name} ${pkg.version} (${licenceName(pkg)})`);
for (const { pkg, dir } of entries) {
  out.push('', rule, `${pkg.name} ${pkg.version}`, `Licence: ${licenceName(pkg)}`);
  const url = repoUrl(pkg);
  if (url) out.push(`Source: ${url}`);
  const texts = licenceTexts(dir);
  if (texts.length) out.push('', ...texts.flatMap((t, i) => (i ? ['', '-'.repeat(40), '', t] : [t])));
  else out.push(`Copyright: ${person(pkg.author) || `${pkg.name} authors`}`, '(the package ships no licence file)');
}
for (const f of opts.extra) out.push('', rule, readFileSync(f, 'utf8').trim());
out.push('');

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, out.join('\n'));
console.log(`notices: ${entries.length} packages -> ${outFile}`);
const risky = entries.filter(({ pkg }) => /\b(A?GPL|SSPL|CC-BY-NC|BUSL|UNKNOWN)\b/.test(licenceName(pkg)));
if (risky.length) console.warn(`notices: check licences: ${risky.map(({ pkg }) => `${pkg.name} (${licenceName(pkg)})`).join(', ')}`);
if (missing.length) console.warn(`notices: not installed: ${missing.join(', ')}`);
