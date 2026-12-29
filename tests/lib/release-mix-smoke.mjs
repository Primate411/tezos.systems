import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { applyModuleMap } from '../../scripts/stamp-assets.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const HELPER = '/js/features/governance-proposals.js';
const current = (await fs.readFile(path.join(ROOT, 'js/core/asset-version.js'), 'utf8')).match(/ASSET_VERSION = '(\d+)'/)[1];
const next = String(Number(current) + 1);

/** This checkout, and a following release whose Governance room needs something new from its helper. */
async function serveReleases() {
  const state = { release: current, staleHelper: 0, defect: false };
  const server = http.createServer(async (request, response) => {
    let { pathname } = new URL(request.url, 'http://localhost');
    if (pathname.endsWith('/')) pathname += 'index.html';
    let body;
    try { body = await fs.readFile(path.join(ROOT, path.normalize(pathname))); } catch { return response.writeHead(404).end(); }
    const upcoming = state.release === next;
    if (upcoming && /\.(?:html|m?js|css)$/.test(pathname)) {
      let text = body.toString().replaceAll(`?v=${current}`, `?v=${next}`)
        .replace(new RegExp(`((?:ASSET_VERSION|THEME_CSS_VERSION) = ')${current}'`), `$1${next}'`)
        .replace(`tezos-systems-v${current}'`, `tezos-systems-v${next}'`);
      const map = text.match(/data-release-modules>([\s\S]*?)<\/script>/)?.[1];
      if (map) text = applyModuleMap(text, map);
      if (pathname === '/js/features/chamber.js') text = `import { releaseProbe } from './governance-proposals.js';\nvoid releaseProbe;\n${text}`;
      // The CDN ignores ?v=: just after a deploy it can answer a new number with old bytes.
      if (pathname === HELPER && !state.defect && state.staleHelper-- <= 0) text += '\nexport const releaseProbe = true;\n';
      body = Buffer.from(text);
    }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(pathname)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }).end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { state, server, base: `http://127.0.0.1:${server.address().port}` };
}

export async function smokeReleaseMix(browser) {
  for (const width of [390, 1440]) {
    for (const scenario of ['open tab', 'CDN behind', 'real defect']) {
      const label = `release mix ${width}px, ${scenario}`;
      const { state, server, base } = await serveReleases();
      const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
      try {
        await context.route(url => url.origin !== base, route => route.abort('failed'));
        const open = async route => {
          const page = await context.newPage();
          let loads = 0;
          const plain = [];
          page.on('framenavigated', frame => { if (frame === page.mainFrame()) loads += 1; });
          page.on('request', request => {
            const url = new URL(request.url());
            if (url.origin === base && request.resourceType() === 'script' && /^\/js\/.*\.m?js$/.test(url.pathname) && !url.searchParams.has('v')) plain.push(url.pathname);
          });
          await page.goto(`${base}${route}`, { waitUntil: 'load' });
          return { page, plain, loads: () => loads };
        };
        const ready = page => page.waitForFunction(() => document.documentElement.dataset.chamberReady === 'chamber', null, { timeout: 20000 });

        // A tab left open, as on a phone, keeps the old worker in charge.
        const held = await open('/chamber/');
        await ready(held.page);
        await held.page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 20000 });
        const before = await open('/chamber/');
        await ready(before.page);
        await before.page.close();

        state.release = next;
        if (scenario === 'CDN behind') state.staleHelper = 1;
        if (scenario === 'real defect') state.defect = true;
        // Another room refreshes the shared files first, but not this room's own.
        const other = await open('/chambers/');
        await other.page.close();

        const room = await open('/chamber/');
        if (scenario === 'real defect') {
          await room.page.locator('#standalone-chamber-retry').waitFor({ state: 'visible', timeout: 30000 });
          assert.equal(room.loads(), 2, `${label}: a page that cannot be repaired must reload once, then say so`);
        } else {
          await ready(room.page);
          assert.equal(room.loads(), scenario === 'CDN behind' ? 2 : 1, `${label}: wrong number of page loads`);
          assert.ok(await room.page.locator('#chamber-modal').isVisible(), `${label}: the room did not open`);
        }
        const plain = [...new Set(room.plain)].filter(file => !['/js/core/goatcounter-init.js'].includes(file));
        assert.deepEqual(plain, [], `${label}: scripts requested without a release number`);
        console.log(`ok - ${label}`);
      } finally {
        await context.close();
        server.closeAllConnections?.();
        await new Promise(resolve => server.close(resolve));
      }
    }
  }
}
