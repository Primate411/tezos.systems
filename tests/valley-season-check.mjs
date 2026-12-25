#!/usr/bin/env node
/** The Valley's calendar, run from the shipped preload script against real dates. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../js/core/theme-preload.js', import.meta.url), 'utf8');
const DAY = 24 * 60 * 60 * 1000;

function boot({ now, theme = 'valley', search = '', session = new Map() }) {
    let clock = now.getTime();
    const listeners = new Map();
    const elements = new Map();
    const attributes = new Map();
    const events = [];
    const timers = [];
    const RealDate = Date;
    class FakeDate extends RealDate {
        constructor(...args) { super(...(args.length ? args : [clock])); }
        static now() { return clock; }
    }
    const on = (type, listener) => listeners.set(type, [...(listeners.get(type) || []), listener]);
    const meta = { content: '#171A12', getAttribute: () => meta.content, setAttribute: (_name, value) => { meta.content = value; } };
    const document = {
        visibilityState: 'visible',
        documentElement: { getAttribute: () => null, setAttribute: () => {} },
        body: { getAttribute: name => attributes.get(name) ?? null, setAttribute: (name, value) => attributes.set(name, value) },
        head: { appendChild: element => elements.set(element.id, element) },
        createElement: () => ({}),
        getElementById: id => elements.get(id) || null,
        querySelector: () => meta,
        querySelectorAll: () => [],
        addEventListener: on
    };
    const window = {
        location: { hash: '', search },
        addEventListener: on,
        dispatchEvent: event => { events.push(event); (listeners.get(event.type) || []).forEach(listener => listener(event)); },
        setTimeout: (callback, delay) => { timers.push({ callback, delay }); return timers.length; },
        clearTimeout: () => {}
    };
    const storage = map => ({ getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) });
    vm.runInNewContext(source, {
        window, document, URLSearchParams, Date: FakeDate,
        localStorage: storage(new Map([['tezos-systems-theme', theme]])), sessionStorage: storage(session),
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } }
    });
    return {
        elements, events, timers, meta, session,
        get season() { return attributes.get('data-valley-season'); },
        setTheme(next) { attributes.set('data-theme', next); window.dispatchEvent({ type: 'themechange', detail: { theme: next } }); },
        travel(date) { clock = date.getTime(); },
        look() { (listeners.get('visibilitychange') || []).forEach(listener => listener()); }
    };
}

const zones = ['UTC', 'America/New_York', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata'];
for (const zone of zones) {
    process.env.TZ = zone;
    for (let year = 2026; year <= 2040; year += 1) {
        for (const [month, day, hour, minute, expected] of [
            [10, 30, 23, 59, 'meadow'], [11, 1, 0, 0, 'winter'], [11, 25, 12, 0, 'winter'], [11, 31, 23, 59, 'winter'],
            [0, 1, 0, 0, 'winter'], [0, 7, 23, 59, 'winter'], [0, 8, 0, 0, 'meadow'], [1, 28, 12, 0, 'meadow'], [6, 4, 12, 0, 'meadow']
        ]) {
            assert.equal(boot({ now: new Date(year, month, day, hour, minute) }).season, expected, `${zone} ${year}-${month + 1}-${day} ${hour}:${minute}`);
        }
    }
}
process.env.TZ = 'UTC';

const summer = boot({ now: new Date(2027, 6, 1) });
assert.ok(!summer.elements.has('valley-winter-css'), 'no winter styles leave the server out of season');
assert.equal(summer.meta.content, '#171A12');
const december = boot({ now: new Date(2027, 11, 24) });
assert.match(december.elements.get('valley-winter-css').href, /^\/css\/valley-winter\.min\.css\?v=\d+$/);
assert.equal(december.meta.content, '#0D1628', 'browser chrome joins the season');
assert.equal(december.events.length, 0, 'first paint is already right, so nothing is announced');

const elsewhere = boot({ now: new Date(2027, 11, 24), theme: 'matrix' });
assert.ok(!elsewhere.elements.has('valley-winter-css'), 'other themes never fetch the winter layer');
elsewhere.setTheme('valley');
assert.ok(elsewhere.elements.has('valley-winter-css'), 'choosing the Valley in season fetches it');
elsewhere.setTheme('matrix');
assert.equal(elsewhere.meta.content, '#171A12');

// An open tab turns with the calendar, both ways, and announces each turn once.
const open = boot({ now: new Date(2027, 10, 30, 23, 59, 50) });
assert.equal(open.timers.at(-1).delay, 10_000, 'wakes exactly at the boundary');
open.travel(new Date(2027, 11, 1));
open.timers.at(-1).callback();
assert.equal(open.season, 'winter');
assert.deepEqual(open.events.map(({ type, detail }) => [type, detail.theme]), [['themechange', 'valley']]);
assert.ok(open.timers.at(-1).delay < DAY, 'long waits are split so sleep and timer overflow cannot skip a boundary');
open.look();
assert.equal(open.events.length, 1, 'returning to the tab mid-season changes nothing');
open.travel(new Date(2028, 0, 8, 9));
open.look();
assert.equal(open.season, 'meadow', 'a tab asleep through January 7 catches up when seen');
assert.equal(open.events.length, 2);

// Previews last for the tab and never override the calendar afterwards.
const preview = boot({ now: new Date(2027, 6, 1), search: '?season=winter' });
assert.equal(preview.season, 'winter');
assert.equal(boot({ now: new Date(2027, 6, 1), session: preview.session }).season, 'winter', 'the preview follows links to Chambers');
assert.equal(boot({ now: new Date(2027, 6, 1), search: '?season=auto', session: preview.session }).season, 'meadow');
assert.equal(preview.session.size, 0);
assert.equal(boot({ now: new Date(2027, 11, 24), search: '?season=monsoon' }).season, 'winter', 'unknown seasons defer to the calendar');

console.log(`ok - Valley season: December 1 through January 7 across ${zones.length} time zones and 15 years, live turnover, previews and no off-season cost`);
