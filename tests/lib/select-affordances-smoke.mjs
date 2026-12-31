import { openFolds } from './open-folds.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { standaloneFeatureForRoute } from '../../js/core/chamber-features.mjs';
import { installProposalWindow } from './l1-proposals-smoke.mjs';

// Chrome's native menulist arrow ignores author padding and sits against the
// border. Every single-choice dropdown must instead draw the shared inset
// chevron, reserve room for it, and keep the chevron legible on its surface.
const MIN_CHEVRON_INSET = 12;
const MAX_CHEVRON_INSET = 20;
const MIN_TEXT_GAP = 8;
const MIN_START_PADDING = 8;
const MIN_CHEVRON_CONTRAST = 3;

export async function measureSelectAffordances(page) {
    return page.evaluate(() => {
        const parse = value => (String(value).match(/[\d.]+/g) || []).map(Number);
        const channel = value => {
            const c = value / 255;
            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        };
        const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
        const over = (top, alpha, bottom) => top.map((value, index) => value * alpha + bottom[index] * (1 - alpha));
        const rgba = value => {
            const parts = parse(value);
            if (/^color\(srgb/.test(value)) return [parts[0] * 255, parts[1] * 255, parts[2] * 255, parts[3] ?? 1];
            return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
        };
        // Composite translucent room surfaces until an opaque layer is found.
        const surface = node => {
            const layers = [];
            for (let current = node; current; current = current.parentElement) {
                const [r, g, b, a] = rgba(getComputedStyle(current).backgroundColor);
                if (a > 0) layers.push([[r, g, b], a]);
                if (a >= 0.98) break;
            }
            return layers.reduceRight((below, [color, alpha]) => over(color, alpha, below), [255, 255, 255]);
        };
        const chevron = image => {
            const uri = decodeURIComponent((image.match(/url\("?(.*?)"?\)$/) || [])[1] || '');
            const stroke = uri.match(/stroke=['"]#([0-9a-f]{6})['"]/i)?.[1];
            const opacity = Number(uri.match(/stroke-opacity=['"]([\d.]+)['"]/i)?.[1] ?? 1);
            return stroke ? { color: [0, 2, 4].map(index => parseInt(stroke.slice(index, index + 2), 16)), opacity } : null;
        };
        return [...document.querySelectorAll('select:not([multiple]):not([size])')]
            .filter(node => {
                const box = node.getBoundingClientRect();
                return box.width > 0 && box.height > 0 && getComputedStyle(node).visibility !== 'hidden';
            })
            .map(node => {
                const style = getComputedStyle(node);
                const positionX = style.backgroundPositionX;
                const inset = Number((positionX.match(/(?:right\s+|100% - )([\d.]+)px/) || [])[1] ?? NaN);
                const width = parse(style.backgroundSize)[0] ?? NaN;
                const background = surface(node);
                const mark = chevron(style.backgroundImage);
                const markColor = mark ? over(mark.color, mark.opacity, background) : null;
                const lighter = markColor ? Math.max(luminance(markColor), luminance(background)) : 0;
                const darker = markColor ? Math.min(luminance(markColor), luminance(background)) : 0;
                return {
                    name: node.id || node.getAttribute('aria-label') || node.className,
                    appearance: style.appearance,
                    image: style.backgroundImage.slice(0, 32),
                    repeat: style.backgroundRepeat,
                    positionX,
                    positionY: style.backgroundPositionY,
                    inset,
                    width,
                    paddingLeft: parseFloat(style.paddingLeft),
                    paddingRight: parseFloat(style.paddingRight),
                    textRoom: node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
                    contrast: markColor ? Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2)) : 0
                };
            });
    });
}

export function assertSelectAffordance(receipt, label) {
    const where = `${label} ${receipt.name}: ${JSON.stringify(receipt)}`;
    assert.equal(receipt.appearance, 'none', `${where} keeps the native arrow, which Chrome pins against the border`);
    assert.match(receipt.image, /^url\("data:image\/svg\+xml/, `${where} must draw the shared chevron`);
    assert.equal(receipt.repeat, 'no-repeat', `${where} chevron must not tile`);
    assert.equal(receipt.positionY, '50%', `${where} chevron must be vertically centered`);
    assert(receipt.inset >= MIN_CHEVRON_INSET && receipt.inset <= MAX_CHEVRON_INSET, `${where} chevron must sit ${MIN_CHEVRON_INSET}–${MAX_CHEVRON_INSET}px from the border`);
    assert(receipt.paddingRight >= receipt.inset + receipt.width + MIN_TEXT_GAP, `${where} must reserve room so the label never runs under the chevron`);
    assert(receipt.paddingLeft >= MIN_START_PADDING, `${where} label must not touch the leading border`);
    assert(receipt.textRoom >= 32, `${where} must leave readable room for its label`);
    assert(receipt.contrast >= MIN_CHEVRON_CONTRAST, `${where} chevron must stay legible on its surface`);
}

export async function assertSelectAffordances(page, label, { expect = 1 } = {}) {
    const receipts = await measureSelectAffordances(page);
    assert(receipts.length >= expect, `${label}: expected at least ${expect} visible dropdowns, found ${receipts.length}`);
    for (const receipt of receipts) assertSelectAffordance(receipt, label);
    // One anatomy everywhere: rooms tune colour and type, never arrow geometry.
    const anatomy = new Set(receipts.map(receipt => `${receipt.inset}/${receipt.width}`));
    assert.equal(anatomy.size, 1, `${label}: every dropdown shares one chevron inset and size ${JSON.stringify([...anatomy])}`);
    return receipts;
}

// Room chrome found cheap in review: a square exit box, a title running into
// the exit on phones, Courier verdict labels and a mono placeholder glyph.
export async function measureChamberChrome(page) {
    return page.evaluate(() => {
        const visible = node => node && node.getBoundingClientRect().width > 0;
        const shell = [...document.querySelectorAll('.chamber-overlay.active .chamber-room-shell')].find(visible);
        if (!shell) return null;
        const exit = shell.querySelector(':scope > :is(.chamber-close, .modal-close)');
        const title = shell.querySelector('.chamber-header .chamber-title');
        const state = [...shell.querySelectorAll('.chamber-reading-verdict .chamber-reading-state')].find(visible);
        const rect = node => {
            const box = node.getBoundingClientRect();
            return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
        };
        // The title's text extent, not its full-width flex box.
        const textRect = node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const boxes = [...range.getClientRects()];
            const before = getComputedStyle(node, '::before');
            const glyph = before.content && before.content !== 'none' ? parseFloat(before.width) + parseFloat(before.marginRight) : 0;
            return boxes.length ? {
                left: Math.min(...boxes.map(box => box.left)) - glyph,
                right: Math.max(...boxes.map(box => box.right)),
                top: Math.min(...boxes.map(box => box.top)),
                bottom: Math.max(...boxes.map(box => box.bottom))
            } : rect(node);
        };
        const glyph = title ? getComputedStyle(title, '::before') : null;
        return {
            exit: exit ? { radius: getComputedStyle(exit).borderTopLeftRadius, chrome: getComputedStyle(exit, '::after').borderTopLeftRadius, box: rect(exit) } : null,
            title: title ? textRect(title) : null,
            glyph: glyph && glyph.content !== 'none' ? { radius: parseFloat(glyph.borderTopLeftRadius), transform: glyph.textTransform } : null,
            state: state ? { font: getComputedStyle(state).fontFamily.split(',')[0].replace(/["']/g, '').trim(), border: getComputedStyle(state).borderTopStyle } : null
        };
    });
}

export function assertChamberChrome(receipt, label) {
    const where = `${label}: ${JSON.stringify(receipt)}`;
    assert(receipt, `${label}: an active Chamber room shell must be on screen`);
    assert(receipt.exit, `${where} must render the shared exit`);
    assert.equal(receipt.exit.radius, '50%', `${where} exit must be round so its focus ring is not a square box`);
    assert.equal(receipt.exit.chrome, '50%', `${where} exit must draw its round glass chrome`);
    if (receipt.title) {
        const { title, exit: { box } } = receipt;
        const sharesRow = title.top < box.bottom && title.bottom > box.top;
        assert(!sharesRow || title.right <= box.left - 4, `${where} title must stay clear of the exit`);
        // Every room opens on one line: its name centred on the exit beside it.
        if (sharesRow) assert(Math.abs((title.top + title.bottom) / 2 - (box.top + box.bottom) / 2) <= 3, `${where} title must be centred on the exit`);
    }
    if (receipt.glyph) {
        assert(receipt.glyph.radius >= 6, `${where} room sigil must be a cut tile, not a square mono box`);
        assert.equal(receipt.glyph.transform, 'uppercase', `${where} room sigil reads as a mark, not a terminal prompt`);
    }
    if (receipt.state) {
        // Themes choose the data face; an undefined token falls to the browser's Courier.
        assert(!/^(monospace|courier|courier new)$/i.test(receipt.state.font), `${where} verdict state must not fall back to Courier`);
    }
}

const ROOMS = [
    { route: 'chamber/', selects: ['#proposal-filter'], proposals: true },
    { route: 'whales/?view=live', selects: ['#whale-watch-minimum', '#whale-watch-type'] },
    { route: 'stake/', selects: ['#staking-archive-sort'] },
    { route: 'tezoscrp/', selects: ['#tezoscrp-hall-sort'] },
    { route: 'tezoscrp/?view=archive', selects: ['#tezoscrp-archive-period', '#tezoscrp-archive-category'] },
    { route: 'minerals/?view=markets', selects: ['[data-minerals-series]'] },
    { route: 'ledger-flow/', selects: ['#ledger-flow-counterparty-sort'] }
];

export async function smokeSelectAffordances(browser, baseUrl, { installFeatureMocks, artifactsDir = '' }) {
    if (artifactsDir) await mkdir(artifactsDir, { recursive: true });
    const ledger = [];
    // Matrix is a dark room theme; Clean is the light theme that keeps rooms dark.
    for (const [width, height, theme] of [[1440, 900, 'matrix'], [390, 844, 'clean']]) {
        const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' });
        try {
            await installFeatureMocks(context, { whaleChamberMocks: true, ledgerFlowMocks: true });
            await installProposalWindow(context);
            await context.addInitScript(theme => {
                localStorage.setItem('tezos-systems-theme', theme);
                localStorage.setItem('tezos-toured', '1');
                localStorage.setItem('tezos-welcomed', '1');
                localStorage.setItem('tezos-systems-my-tezos-dismissed', '1');
            }, theme);
            const page = await context.newPage(), errors = [];
            page.on('pageerror', error => errors.push(error.message));
            for (const room of ROOMS) {
                const label = `${room.route} ${width} ${theme}`;
                const slug = room.route.split('/')[0];
                await page.goto(`${baseUrl}/${room.route}`, { waitUntil: 'domcontentloaded' });
                await page.waitForFunction(id => document.documentElement.dataset.chamberReady === id, standaloneFeatureForRoute(slug), { timeout: 35000 });
                // Second-order filters wait inside folds; the reader opens them first.
                for (const selector of room.selects) await page.locator(selector).first().waitFor({ state: 'attached', timeout: 20000 });
                await openFolds(page);
                for (const selector of room.selects) {
                    const select = page.locator(selector).first();
                    await select.waitFor({ state: 'visible', timeout: 20000 });
                    // Populated, not a loading shell: a real label is selected.
                    await page.waitForFunction(selector => {
                        const node = document.querySelector(selector);
                        return node?.options.length > 1 && node.selectedOptions[0]?.textContent.trim();
                    }, selector);
                }
                await page.evaluate(() => document.fonts.ready);
                const receipts = await assertSelectAffordances(page, label, { expect: room.selects.length });
                assertChamberChrome(await measureChamberChrome(page), label);
                ledger.push({ route: room.route, width, theme, receipts });
                if (artifactsDir) {
                    const select = page.locator(room.selects[0]).first();
                    await select.scrollIntoViewIfNeeded();
                    const box = await select.boundingBox();
                    await page.screenshot({
                        path: path.join(artifactsDir, `select-affordances-${slug}-${width}.png`),
                        clip: { x: Math.max(0, box.x - 16), y: Math.max(0, box.y - 12), width: Math.min(box.width + 32, width - Math.max(0, box.x - 16)), height: box.height + 24 }
                    });
                }
            }
            assert.deepEqual(errors, [], `${width}: dropdown rooms render without page errors`);
        } finally {
            await context.close();
        }
    }
    if (artifactsDir) await writeFile(path.join(artifactsDir, 'select-affordances.json'), JSON.stringify(ledger, null, 2));
}
