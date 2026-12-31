#!/usr/bin/env node
/**
 * One release number for every first-party script and stylesheet.
 *
 * Modules import each other by plain paths, so index.html (and every room page
 * generated from it) carries an import map giving each one the same ?v= stamp.
 * Without it a returning visitor can be handed a new module beside an old copy
 * of the file it imports, which stops a room from opening at all.
 *
 *   node scripts/stamp-assets.mjs           bump when served code changed, then rewrite
 *   node scripts/stamp-assets.mjs --check   fail when either is out of date
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STAMP_FILE = 'js/core/asset-version.js';
// Hand-written pages that load modules without going through a generated room page.
const OWN_PAGES = ['index.html', '2026/index.html'];
const MAP_TAG = /<script type="importmap" data-release-modules>([\s\S]*?)<\/script>/;
const read = file => fs.readFile(path.join(ROOT, file), 'utf8');
const tracked = (...patterns) => execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', ...patterns], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 })
  .trim().split('\n').filter(Boolean).sort();
const isModule = source => /^\s*(?:import\b\s*[\w${*'"]|export\b\s*[\w${*])/m.test(source);

/** The served code itself, with the stamps it carries removed. */
export async function servedCodeDigest() {
  const hash = crypto.createHash('sha256');
  for (const file of tracked('js/*.js', 'js/*.mjs', 'css/*.css')) {
    if (file === STAMP_FILE) continue;
    const source = await read(file).catch(() => null);
    if (source === null) continue;
    hash.update(`${file}\0${source.replace(/\?v=\d+/g, '?v=').replace(/(THEME_CSS_VERSION = ')\d+/g, '$1')}\0`);
  }
  return hash.digest('hex').slice(0, 16);
}

export async function releaseModuleMap(version) {
  const imports = {};
  for (const file of tracked('js/*.js', 'js/*.mjs')) {
    const source = await read(file).catch(() => null);
    if (source === null || !isModule(source)) continue;
    imports[`/${file}`] = `/${file}?v=${version}`;
    // An import with its own marker (sha256.js?serialization=1) is a separate address.
    for (const [, target] of source.matchAll(/\bfrom\s*['"](\.{1,2}\/[^'"]+\?[^'"]+)['"]/g)) {
      const { pathname, search } = new URL(target, `https://tezos.systems/${file}`);
      imports[pathname + search] = `${pathname}?v=${version}`;
    }
  }
  return JSON.stringify({ imports });
}

export const mapHash = map => `'sha256-${crypto.createHash('sha256').update(map).digest('base64')}'`;

export function applyModuleMap(html, map) {
  if (!MAP_TAG.test(html)) throw new Error('A page is missing its release module map');
  return html
    .replace(MAP_TAG, () => `<script type="importmap" data-release-modules>${map}</script>`)
    .replace(/(script-src 'self')(?: 'sha256-[^']+')?/, (_, start) => `${start} ${mapHash(map)}`);
}

async function main() {
  const check = process.argv.includes('--check');
  const stamp = await read(STAMP_FILE);
  const version = stamp.match(/ASSET_VERSION = '(\d+)'/)?.[1];
  const recorded = stamp.match(/served code: ([0-9a-f]{16})/)?.[1];
  if (!version || !recorded) throw new Error(`${STAMP_FILE} must record the release and its served code`);
  const digest = await servedCodeDigest();
  const changed = digest !== recorded;

  if (check) {
    if (changed) throw new Error(`Served code changed since release ${version}. Visitors keep files by release number: run npm run release:stamp`);
    const map = await releaseModuleMap(version);
    for (const page of OWN_PAGES) {
      const html = await read(page);
      if (applyModuleMap(html, map) !== html) throw new Error(`The release module map in ${page} is out of date: run npm run release:stamp`);
    }
    console.log(`Release ${version} matches its served code and module map`);
    return;
  }

  const next = changed ? String(Number(version) + 1) : version;
  if (next !== version) {
    for (const file of tracked('*.html', '*.js', '*.mjs', '*.css')) {
      const source = await read(file).catch(() => null);
      if (source === null || !source.includes(version)) continue;
      const stamped = source
        .replaceAll(new RegExp(`\\?v=${version}\\b`, 'g'), `?v=${next}`)
        .replace(new RegExp(`((?:ASSET_VERSION|THEME_CSS_VERSION) = ')${version}'`, 'g'), `$1${next}'`)
        .replaceAll(`tezos-systems-v${version}'`, `tezos-systems-v${next}'`);
      if (stamped !== source) await fs.writeFile(path.join(ROOT, file), stamped);
    }
  }
  await fs.writeFile(path.join(ROOT, STAMP_FILE), (await read(STAMP_FILE)).replace(/served code: [0-9a-f]{16}/, `served code: ${digest}`));
  const map = await releaseModuleMap(next);
  for (const page of OWN_PAGES) await fs.writeFile(path.join(ROOT, page), applyModuleMap(await read(page), map));
  for (const script of ['generate-chamber-routes.mjs', 'generate-anthology-routes.mjs']) {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', script)], { cwd: ROOT, stdio: 'inherit' });
  }
  console.log(next === version ? `Release ${version} is unchanged` : `Stamped release ${next}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}
