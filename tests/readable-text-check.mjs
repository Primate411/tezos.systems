#!/usr/bin/env node
// Nothing the site writes is set below 10px. Drawings that scale as a whole
// (SVG chart labels) and generated share images are outside this check.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const list = (dir, pattern) => readdirSync(new URL(dir, root), { recursive: true }).filter(file => pattern.test(file)).map(file => dir + file);
const files = [...list('css/', /(?<!\.min)\.css$/), ...list('js/', /\.m?js$/).filter(file => file !== 'js/ui/share-renderer.js'), ...list('compare/', /\.html$/), 'index.html', 'landing.html', '404.html', 'hen/index.html'];
const pixels = (value, unit) => Number(value) * (unit === 'px' ? 1 : 16);

const small = [];
for (const file of files) {
  readFileSync(new URL(file, root), 'utf8').split('\n').forEach((line, index) => {
    for (const [declaration, value] of line.matchAll(/(?:font-size|font)\s*:\s*([^;}"`]*)/g)) {
      const size = value.match(/(?<![\w.#/-])(\d*\.?\d+)(px|rem|em)\b/);
      // A size relative to its parent needs a floor of its own: max(…em, 10px).
      const low = size && (size[2] === 'em' ? Number(size[1]) < .8 && !/max\([^)]*10px/.test(value) : pixels(size[1], size[2]) > 0 && pixels(size[1], size[2]) < 10);
      if (low) small.push(`${file}:${index + 1} ${declaration.trim().slice(0, 70)}`);
    }
  });
}
assert.deepEqual(small, [], `text below 10px:\n${small.join('\n')}`);
assert.match(readFileSync(new URL('css/styles.css', root), 'utf8'), /:where\(small\) \{\s*font-size: max\(0\.8333em, 10px\);/, 'nested <small> needs its 10px floor');
console.log(`ok - no text below 10px in ${files.length} files`);
