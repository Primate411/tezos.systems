#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { CHAMBER_ROUTES } from './lib/chamber-routes.mjs';
import { protocolSlug } from './lib/page-summary.mjs';
import { cardWords, readPreviewFacts, renderCard, shortName, storyElement, storyRows } from './lib/preview-cards.mjs';
import { WIDGET_CARDS } from './lib/widget-cards.mjs';
import playwrightBrowser from './lib/playwright-browser.cjs';
import rootImage from './generate-og-image.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'og');
const LEDGER = path.join(OUT_DIR, 'cards.json');
const DAY_MS = 86400000;
// Pictures are large and social sites keep a copy for days, so a scheduled run
// redraws a vote as soon as its words change and any other room once a week.
const REDRAW_AFTER_MS = { chamber: 0, default: 6.5 * DAY_MS };
const { launchChromium } = playwrightBrowser;
const { readPublicSupabaseConfig, renderValleyCard } = rootImage;

/** One reading a day of the share of tez staked, for the Cycle History picture. */
async function stakedHistory() {
  const { url, key } = readPublicSupabaseConfig();
  const since = new Date(Date.now() - 30 * DAY_MS).toISOString();
  const response = await fetch(`${url}/rest/v1/tezos_history?select=staking_ratio&timestamp=gte.${since}&order=timestamp.asc&limit=1000`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) return null;
  const values = (await response.json()).map((row) => row.staking_ratio);
  return values.filter((_, index) => index % Math.max(1, Math.floor(values.length / 60)) === 0);
}

/** A card is saved only when every word is whole, inside its margins and in its own font. */
async function inspectCard(page) {
  const problems = await page.evaluate(async () => {
    const found = [];
    for (const font of ['700 33px Orbitron', '900 90px Orbitron', '600 43px "Chakra Petch"']) {
      const faces = await document.fonts.load(font);
      if (!faces.length || faces.some((face) => face.status !== 'loaded')) found.push(`font ${font}`);
    }
    for (const node of document.querySelectorAll('.room, .site, .big, .line, .note, .caption, .picture > *, .row span, .row b, .tile')) {
      const box = node.getBoundingClientRect();
      if (box.left < 58 || box.right > 1142 || box.top < 40 || box.bottom > 522) found.push(`outside the safe area: ${node.className.baseVal ?? node.className} ${JSON.stringify([box.left, box.top, box.right, box.bottom].map(Math.round))}`);
      if (node.scrollWidth > node.clientWidth + 1 && node.clientWidth) found.push(`cut short: ${node.textContent.trim()}`);
    }
    const words = document.querySelector('.words').getBoundingClientRect(), picture = document.querySelector('.picture')?.getBoundingClientRect();
    if (picture && document.querySelector('.big').getBoundingClientRect().right > picture.left) found.push('the headline runs into the picture');
    if (words.top < document.querySelector('.top').getBoundingClientRect().bottom) found.push('the words run into the room name');
    return found;
  });
  if (problems.length) throw new Error(`Preview card is not fit to publish: ${problems.join('; ')}`);
}

/** One card for each protocol story, widget and the year card. They change only with their words. */
async function storyCards() {
  const { protocols } = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'protocol-data.json'), 'utf8'));
  const activated = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  return [
    { slug: 'year-2026', accent: '#ffcf6b', shortTitle: 'Tezos Systems', card: { big: 'Your Tezos 2026', line: 'Paste an address. Get a card of your year.' } },
    ...protocols.map((protocol) => ({
      slug: `protocols/${protocolSlug(protocol.name)}`, accent: '#45e0c8', shortTitle: `Tezos protocol ${protocol.number}`,
      card: { big: protocol.name, line: protocol.headline, note: `Went live ${activated(protocol.date)}`, picture: storyElement(protocol.number, shortName(protocol.name), protocol.name) }
    })),
    ...Object.entries(WIDGET_CARDS).map(([slug, [shortTitle, , line, chips]]) => ({
      slug: `widgets/${slug}`, accent: '#60a5fa', shortTitle: 'Free widget', card: { big: shortTitle, line, picture: storyRows(chips.map((chip) => [chip])) }
    }))
  ];
}

function selectedRoutes(all = CHAMBER_ROUTES) {
  const inline = process.argv.find((arg) => arg.startsWith('--only='));
  const flagIndex = process.argv.indexOf('--only');
  if (!inline && flagIndex < 0) return all;

  const raw = inline?.slice('--only='.length)
    || (flagIndex >= 0 ? process.argv[flagIndex + 1] : '');
  if (!raw || raw.startsWith('--')) throw new Error('--only requires at least one chamber route slug');

  const requested = new Set(raw.split(',').map((slug) => slug.trim()).filter(Boolean));
  const routes = all.filter((route) => requested.has(route.slug));
  const found = new Set(routes.map((route) => route.slug));
  const missing = [...requested].filter((slug) => !found.has(slug));
  if (missing.length) throw new Error(`Unknown chamber route slug(s): ${missing.join(', ')}`);
  return routes;
}

async function readLedger() {
  try { return JSON.parse(await fs.readFile(LEDGER, 'utf8')); } catch { return {}; }
}

async function main() {
  const stories = process.argv.includes('--stories'), onlyChanged = process.argv.includes('--changed');
  const facts = stories ? {} : await readPreviewFacts({ history: stakedHistory });
  const ledger = await readLedger();
  const routes = selectedRoutes(stories ? await storyCards() : CHAMBER_ROUTES).filter((route) => {
    if (!onlyChanged) return true;
    const last = ledger[route.slug];
    return !last || (last.words !== cardWords(route, facts) && Date.now() - Date.parse(last.drawnAt) >= (REDRAW_AFTER_MS[route.slug] ?? REDRAW_AFTER_MS.default));
  });
  if (!routes.length) { console.log('Every preview card still says the right thing'); return; }
  await Promise.all(['', 'protocols', 'widgets'].map((dir) => fs.mkdir(path.join(OUT_DIR, dir), { recursive: true })));
  const browser = await launchChromium(chromium, { headless: true });
  try {
    const queue = [...routes];
    const draw = async () => {
      for (let route = queue.shift(); route; route = queue.shift()) {
        const { slug } = route;
        const { png } = await renderValleyCard(browser, renderCard(route, facts), { inspect: inspectCard })
          .catch((error) => { throw new Error(`${slug}: ${error.message}`, { cause: error }); });
        const small = await sharp(png).png({ compressionLevel: 9, effort: 10, palette: true, quality: 88, dither: 0.6 }).toBuffer();
        await fs.writeFile(path.join(OUT_DIR, `${slug}.png`), small);
        if (!stories) ledger[slug] = { words: cardWords(route, facts), drawnAt: new Date().toISOString() };
        console.log(`Wrote og/${slug}.png (${Math.round(small.length / 1024)}KB)`);
      }
    };
    await Promise.all(Array.from({ length: 4 }, draw));
    if (!stories) await fs.writeFile(LEDGER, `${JSON.stringify(Object.fromEntries(Object.entries(ledger).sort()), null, 1)}\n`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
