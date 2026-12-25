#!/usr/bin/env node
// What a page tells a search engine, a link preview and a reader without
// JavaScript: a summary of its own, an image that exists, and words for it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { CHAMBER_ROUTES } from '../scripts/lib/chamber-routes.mjs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const decode = value => value.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
const meta = (html, key) => decode(html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1] || '');
const { protocols } = JSON.parse(read('data/protocol-data.json'));
const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

const stories = protocols.map(({ name }) => `anthology/${slug(name)}/index.html`);
const widgets = readdirSync(new URL('widgets/', root)).filter(file => file.endsWith('.html')).map(file => `widgets/${file}`);
const rooms = CHAMBER_ROUTES.map(route => `${route.slug}/index.html`);
const compared = readdirSync(new URL('compare/', root)).filter(file => file.endsWith('.html')).map(file => `compare/${file}`);

for (const file of ['index.html', 'landing.html', 'hen/index.html', 'bakers/index.html', 'governance/index.html', ...compared, ...rooms, ...stories, ...widgets]) {
  const html = read(file), image = meta(html, 'og:image');
  assert.ok(image.startsWith('https://tezos.systems/'), `${file}: no preview image`);
  assert.ok(existsSync(new URL(new URL(image).pathname.slice(1), root)), `${file}: preview image ${image} does not exist`);
  assert.ok(meta(html, 'og:image:alt').length > 30, `${file}: the preview image has no description`);
  assert.equal(meta(html, 'twitter:image:alt') || meta(html, 'og:image:alt'), meta(html, 'og:image:alt'), `${file}: two descriptions of one image`);
}
for (const list of [stories, widgets]) {
  const images = list.map(file => meta(read(file), 'og:image'));
  assert.equal(new Set(images).size, list.length, `${list[0]} and its siblings must not share a preview image`);
}

for (const [file, facts] of [
  ...CHAMBER_ROUTES.map(route => [`${route.slug}/index.html`, [route.description]]),
  ...protocols.map((protocol, index) => [stories[index], [protocol.headline, ...protocol.changes, protocol.debate || protocol.name]])
]) {
  const html = read(file), summary = html.match(/<div class="standalone-page-summary">[\s\S]*?<\/div>/)?.[0];
  assert.ok(summary, `${file}: no summary without JavaScript`);
  const words = decode(summary.replace(/<[^>]+>/g, ' '));
  for (const fact of facts) assert.ok(words.includes(fact.replace(/[.\s]+$/, '')), `${file}: the summary leaves out "${fact.slice(0, 60)}"`);
  assert.ok(/<a href="\//.test(summary), `${file}: the summary links nowhere`);
}
const anthology = read('anthology/index.html');
for (const { name } of protocols) assert.ok(anthology.includes(`<a href="/anthology/${slug(name)}/">${name}</a>`), `anthology/: ${name} is not listed`);

// Small print on the comparison pages reaches the 4.5:1 contrast its size needs.
const luminance = hex => hex.match(/[0-9a-f]{2}/gi).map(part => parseInt(part, 16) / 255).map(value => (value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
for (const file of compared.filter(name => /tezos-vs/.test(name))) {
  const css = read(file), note = css.match(/\.cp-val-note \{[^}]*\}/)[0];
  assert.ok(!/opacity/.test(note), `${file}: comparison notes are faded`);
  const contrast = (luminance(css.match(/--text-secondary: #([0-9a-f]{6})/)[1]) + .05) / (luminance('1a1a2e') + .05);
  assert.ok(contrast >= 4.5, `${file}: note contrast is ${contrast.toFixed(2)}`);
}

// Home asks GitHub for a hash, not the whole commit record.
assert.match(read('js/core/shell-lifecycle.js'), /'Accept': 'application\/vnd\.github\.sha'/);
console.log(`ok - ${rooms.length + stories.length} page summaries, ${rooms.length + stories.length + widgets.length + compared.length + 5} described preview images, and readable comparison notes`);
