#!/usr/bin/env node
/**
 * Measures finished Chambers and writes the first-paint plans in
 * js/ui/chamber-plans/. Run it after a room's layout changes:
 *
 *   npm run refresh:chamber-plans                 every room
 *   npm run refresh:chamber-plans -- capital lb   named plans only
 *
 * It opens each room in a real browser against its live sources, so it is a
 * deliberate command and never part of the pre-commit or scheduled refresh.
 */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAMBER_FEATURES } from '../js/core/chamber-features.mjs';
import { CHAMBER_PLANS } from '../js/ui/chamber-plans/index.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { launchChromium } = require('./lib/playwright-browser.cjs');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'js/ui/chamber-plans');
const VIEWPORTS = [[390, 844], [820, 1180], [1440, 900]];
const CONCURRENCY = 4;
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };

function serve() {
    const server = createServer(async (request, response) => {
        let file = path.join(ROOT, decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
        try {
            if (!file.startsWith(ROOT)) throw new Error('outside root');
            if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
            const body = await fs.readFile(file);
            response.writeHead(200, { 'content-type': TYPES[file.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
        } catch { response.writeHead(404).end(); }
    });
    return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** Runs in the page. Returns content-box-relative geometry for one region. */
function capture({ selector, cutoff, fold, facts }) {
    const region = document.querySelector(selector);
    const style = getComputedStyle(region), rect = region.getBoundingClientRect();
    const left = rect.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
    const top = rect.top + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth);
    const width = region.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const seen = new Set(), panels = [], texts = [];
    const rel = r => [Math.round((r.left - left) / width * 1000), Math.round(r.top - top), Math.round(r.width / width * 1000), Math.round(r.height)];
    const add = (list, kind, r) => {
        const value = rel(r);
        if (value[2] < 1 || value[3] < 2 || value[0] < -40 || value[0] + value[2] > 1040) return;
        const token = kind + value.join(',');
        if (!seen.has(token)) { seen.add(token); list.push([value[1], token]); }
    };
    // A closed disclosure still gives its hidden text a box.
    const visible = el => { const c = getComputedStyle(el); return el.checkVisibility() && c.display !== 'none' && c.visibility !== 'hidden' && c.position !== 'fixed' && el.getClientRects().length; };
    const alpha = color => color === 'transparent' ? 0 : Number(/(?:,|\/)\s*([\d.]+)\)$/.exec(color)?.[1] ?? 1) * (/^rgb\(|^color\([^/]*\)$/.test(color) ? 1 : 1);
    const surfaced = c => (parseFloat(c.borderTopWidth) >= 1 && parseFloat(c.borderLeftWidth) >= 1 && c.borderTopStyle !== 'none' && alpha(c.borderTopColor) > .04)
        || alpha(c.backgroundColor) > .04 || (c.backgroundImage !== 'none' && c.webkitBackgroundClip !== 'text');
    let height = 0, head = null;
    const readHead = el => {
        const text = node => (node?.textContent || '').replace(/\s+/g, ' ').trim();
        const row = el.querySelector('.chamber-title-row'), title = row?.querySelector('.chamber-title'), summary = el.querySelector('.proposal-name');
        // Header words that depend on the source are held as bars, never quoted.
        const fact = node => /\d/.test(text(node).replace(/\b(L[12]|tz4)\b/i, '')) || Boolean(facts && node.matches(facts));
        const held = node => fact(node) ? { pending: text(node).length } : text(node);
        const wrappers = [];
        for (let node = el.parentElement; node && node !== region; node = node.parentElement) {
            if (node.id || node.className) wrappers.unshift([node.id, node.className]);
        }
        const r = el.getBoundingClientRect(), named = summary && (!/\d/.test(text(summary)) || (facts && summary.matches(facts))) ? summary : null;
        head = {
            // Real text wraps in this box, so its width cannot be rounded like a bar's.
            box: [Math.round((r.left - left) / width * 1e5) / 100, Math.round(r.top - top), Math.ceil(r.width / width * 1e5) / 100, Math.round(r.height)],
            chips: row ? [...row.children].filter(node => node !== title && visible(node)).map(node => {
                const b = node.getBoundingClientRect(), stamp = node.querySelector('[data-chamber-stamp]');
                const words = node.dataset.widest || (stamp ? text(node).replace(text(stamp), '{age}') : text(node));
                const size = [Math.round(b.width), Math.round(b.height)];
                // Its longest wording, digits held as zeros; every badge takes the neutral tone.
                return !words || node.matches('button, :has(button)') ? size : [...size, words.replace(/\d/g, '0'), `${[...node.classList].filter(name => /^(?:chamber-badge|lb-live-pill|lb-refresh-pill)$|-freshness$/.test(name)).join(' ')}${node.matches('.chamber-badge') ? ' current' : ''}`];
            }) : [],
            // Room styles reach their header through its wrapper, so the frame keeps it.
            head: { ...(wrappers.length ? { wrappers } : {}), className: [...el.classList].filter(name => name !== 'chamber-anim-fade').join(' '), tag: title?.tagName.toLowerCase() || 'h2',
                strip: [...el.querySelectorAll('.lb-system-strip > *')].map(held), title: title ? held(title) : '', titleId: title?.id || '', glyph: title?.dataset.glyph || '',
                summary: named ? held(named) : '', summaryClass: named?.className || '' }
        };
        const drawn = new Set([el.querySelector('.lb-system-strip'), row, named].filter(Boolean));
        for (const child of el.children) if (!drawn.has(child)) walk(child, 0, drawn);
    };
    const walk = (el, depth, skip = new Set()) => {
        if (skip.has(el) || !visible(el) || el.matches('.site-wayfinder:not([data-site-wayfinder-native]), .modal-close, script, style, template')) return;
        if (!head && el.matches('.chamber-header')) { readHead(el); return; }
        const r = el.getBoundingClientRect(), c = getComputedStyle(el), y = r.top - top;
        if (r.width < 2 || r.height < 2) return;
        if (el.matches('canvas, svg, img, video')) { if (y < cutoff && r.width > 11 && r.height > 11) add(panels, 'm', r); return; }
        if (surfaced(c) && !el.matches('[role="tablist"]') && r.width >= 24 && r.height >= 14 && r.width * r.height > 900) {
            if (depth < (y < cutoff ? 3 : 1)) { add(panels, 'p', r); depth += 1; }
        }
        for (const node of el.childNodes) {
            if (node.nodeType === Node.TEXT_NODE && node.textContent.trim() && y < fold) {
                const range = document.createRange(); range.selectNodeContents(node);
                for (const line of [...range.getClientRects()].slice(0, 3)) {
                    // A bar covers the letters, not the whole line box.
                    const trim = Math.round(line.height * .18);
                    // Text cut off with an ellipsis ends where its cell does.
                    const shown = c.textOverflow === 'ellipsis' ? Math.min(line.right, r.right) - line.left : line.width;
                    if (shown > 6 && line.height > 6) add(texts, 't', new DOMRect(line.left, line.top + trim, shown, line.height - trim * 2));
                }
            } else if (node.nodeType === Node.ELEMENT_NODE) walk(node, depth, skip);
        }
    };
    for (const child of region.children) {
        if (child.matches('.site-wayfinder:not([data-site-wayfinder-native])') || !visible(child)) continue;
        walk(child, 0);
        height = Math.max(height, child.getBoundingClientRect().bottom + parseFloat(getComputedStyle(child).marginBottom) - top);
    }
    // Collapsed margins never reach the page, so the region's own box wins.
    if (region.scrollHeight <= region.clientHeight + 1) height = Math.min(height, rect.bottom - parseFloat(style.paddingBottom) - parseFloat(style.borderBottomWidth) - top);
    // The wayfinder is appended to a framed room too; never reserve it twice.
    const wayfinder = region.querySelector('.site-wayfinder:not([data-site-wayfinder-native])');
    if (wayfinder && visible(wayfinder)) height = Math.min(height, wayfinder.getBoundingClientRect().top - parseFloat(getComputedStyle(wayfinder).marginTop) - top);
    // Neighbouring runs of one line read as one bar.
    const merged = [];
    for (const [, token] of texts.sort((a, b) => a[0] - b[0] || Number(a[1].slice(1).split(',')[0]) - Number(b[1].slice(1).split(',')[0]))) {
        const [x, y, w, h] = token.slice(1).split(',').map(Number), last = merged.at(-1);
        if (last && Math.abs(last[1] - y) <= 2 && x - (last[0] + last[2]) < 9 && x >= last[0]) { last[2] = Math.max(last[2], x + w - last[0]); last[3] = Math.max(last[3], h); }
        else merged.push([x, y, w, h]);
    }
    return { head: head?.head || null, wayfinder: Boolean(region.querySelector('[data-site-wayfinder-native]')), layout: {
        height: Math.round(height), ...(head ? { head: head.box, chips: head.chips } : {}),
        boxes: [...panels.sort((a, b) => a[0] - b[0]).slice(0, 90).map(item => item[1]), ...merged.slice(0, 80).map(value => `t${value.join(',')}`)].join(';')
    } };
}

/** Shows a past voting period as the open one, a week before it ends. */
async function replayPeriod(page, { epoch, kind }) {
    const response = await fetch(`https://api.tzkt.io/v1/voting/epochs/${epoch}`);
    if (!response.ok) throw new Error(`a source refused to answer (${response.status} from api.tzkt.io)`);
    const past = await response.json(), at = past.periods.findIndex(period => period.kind === kind), day = 86_400_000;
    past.periods.length = at + 1;
    Object.assign(past.periods[at], { epoch, status: 'active', startTime: new Date(Date.now() - 7 * day).toISOString(), endTime: new Date(Date.now() + 7 * day).toISOString() });
    past.status = 'voting';
    await page.route(/\/voting\/periods\/current/, route => route.fulfill({ json: past.periods[at] }));
    await page.route(new RegExp(`/voting/epochs/(${epoch}|current)([?]|$)`), route => route.fulfill({ json: past }));
}

async function measure(browser, base, key, spec, [width, height]) {
    const room = Object.values(CHAMBER_FEATURES).find(feature => feature.standalone?.route === spec.route).standalone;
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    try {
        await context.addInitScript(() => {
            for (const name of ['toured', 'welcomed', 'systems-my-tezos-dismissed']) localStorage.setItem(`tezos-${name}`, '1');
            localStorage.setItem('tezos-systems-theme', 'matrix');
        });
        const page = await context.newPage();
        // A throttled or unavailable source leaves a shorter room that still
        // looks finished, so its geometry must never become a plan.
        const refused = [];
        page.on('response', response => {
            if (response.status() === 429 || response.status() >= 500) refused.push(`${response.status()} from ${new URL(response.url()).host}`);
        });
        if (spec.replay) await replayPeriod(page, spec.replay);
        await page.goto(`${base}/${room.route}/${spec.query || ''}`, { waitUntil: 'domcontentloaded' });
        await page.locator(spec.region).first().waitFor({ state: 'attached', timeout: 30_000 });
        // A region whose plan is still empty has no height until its data lands.
        // Finished means: no frame, no pending text, and two quiet seconds.
        const finished = () => page.waitForFunction(({ region }) => {
            const root = document.querySelector(region), now = performance.now();
            if (!root) return false;
            const busy = root.querySelector('[data-chamber-frame], .chamber-loading') || [...root.querySelectorAll('[data-text-pending="true"]')].some(node => node.getClientRects().length);
            const key = `${root.scrollHeight}/${root.querySelectorAll('*').length}`;
            if (busy || window.__planKey !== key) { window.__planKey = key; window.__planSince = now; return false; }
            return root.children.length > 0 && now - window.__planSince > 2000;
        }, { region: spec.region }, { timeout: 90_000, polling: 100 });
        await finished();
        if (await page.locator(`${spec.region} .chamber-error, ${spec.region} .chamber-state-error`).count()) throw new Error('room rendered an error state');
        if (refused.length) throw new Error(`a source refused to answer (${refused[0]})`);
        return await page.evaluate(capture, { selector: spec.region, cutoff: height * 1.4, fold: height, facts: spec.facts || '' });
    } finally { await context.close(); }
}

const acceptShorter = process.argv.includes('--accept-shorter');
const requested = process.argv.slice(2).filter(argument => argument !== '--accept-shorter');
// Every linkable view is one more layout, stored beside its room.
const PLANS = Object.fromEntries(Object.entries(CHAMBER_PLANS).flatMap(([key, spec]) => [[key, spec],
    ...(spec.views || []).map(view => [`${key}-${view}`, { ...spec, views: undefined, query: `?view=${view}`, region: spec.region.replace(/-overview$/, `-${view}`) }])]));
const unknown = requested.filter(key => !PLANS[key]);
if (unknown.length) throw new Error(`Unknown plan: ${unknown.join(', ')}. Known: ${Object.keys(PLANS).join(', ')}`);
const queue = Object.entries(PLANS).filter(([key]) => !requested.length || requested.includes(key));
// A new room imports its plan before one exists, so give it an empty one.
for (const [key] of queue) {
    await fs.writeFile(path.join(OUT, `${key}.mjs`), 'export default null;\n', { flag: 'wx' }).catch(error => { if (error.code !== 'EEXIST') throw error; });
}
const server = await serve();
const browser = await launchChromium(chromium, { logger: null });
const failures = [];
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (let job; (job = queue.shift());) {
        const [key, spec] = job;
        try {
            const open = viewport => measure(browser, `http://127.0.0.1:${server.address().port}`, key, spec, viewport);
            const results = [];
            // Three copies of a full-history scan at once would be rate limited.
            if (spec.serial) for (const viewport of VIEWPORTS) results.push(await open(viewport));
            else results.push(...await Promise.all(VIEWPORTS.map(open)));
            const plan = { key, ...(spec.views ? { views: spec.views } : {}), head: results.at(-1).head, ...(results.at(-1).wayfinder ? { wayfinder: true } : {}), at: Object.fromEntries(VIEWPORTS.map(([width], index) => [width, results[index].layout])) };
            // A room caught in a partial or unavailable state is far shorter than
            // its last plan. A deliberate redesign passes --accept-shorter.
            const previous = (await import(`../js/ui/chamber-plans/${key}.mjs`)).default;
            const shrunk = VIEWPORTS.find(([width]) => plan.at[width].height < (previous?.at[width]?.height || 0) / 2);
            if (shrunk && !acceptShorter) throw new Error(`${shrunk[0]}px layout is less than half its last height; rerun with --accept-shorter if that is intended`);
            await fs.writeFile(path.join(OUT, `${key}.mjs`), `// Generated by scripts/refresh-chamber-plans.mjs. Do not edit.\nexport default ${JSON.stringify(plan)};\n`);
            console.log(`${key.padEnd(12)} ${VIEWPORTS.map(([width], index) => `${width}: ${results[index].layout.height}px`).join('  ')}`);
        } catch (error) {
            // Keep the last good plan; a slow source must not blank a frame.
            failures.push(key);
            console.error(`${key.padEnd(12)} kept the existing plan: ${error.message.split('\n')[0]}`);
        }
    }
}));
await browser.close();
server.close();
if (failures.length) process.exitCode = 1;
