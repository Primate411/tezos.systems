import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRun } from '../js/features/price-replay-model.mjs';

const summary = JSON.parse(await readFile(new URL('../data/capital-entry-summary.json', import.meta.url), 'utf8'));
const history = summary.markets.xtz.priceHistory.usd;
const DAY = 86_400_000;
const rows = (count, value) => Array.from({ length: count }, (_, i) => ({
    date: new Date(Date.UTC(2025, 1, 8) + i * DAY).toISOString().slice(0, 10),
    value: value(i)
}));

function checkRun(run, source, disjoint = false) {
    const prices = new Map(source.map(row => [Date.parse(row.date), row.value]));
    let latest = -Infinity;
    assert.equal(run.length, 7);
    for (const { shown, hidden, changePct, direction } of run) {
        assert.equal(shown.length, 21);
        assert.equal(hidden.length, 3);
        assert.ok((disjoint ? shown : hidden)[0].time > latest, 'An earlier chart revealed a later answer');
        for (const [i, { time, price }] of [...shown, ...hidden].entries()) {
            assert.equal(time, shown[0].time + i * DAY);
            assert.equal(time % DAY, 0);
            assert.ok(Number.isFinite(price) && price > 0);
            assert.equal(price, prices.get(time));
        }
        latest = hidden.at(-1).time;
        const before = shown.at(-1).price;
        const after = hidden.at(-1).price;
        assert.notEqual(before, after);
        assert.equal(changePct, (after - before) / before * 100);
        assert.equal(direction, after > before ? 'higher' : 'lower');
    }
}

const original = structuredClone(summary);
const day = history.at(-1).date;
const run = createRun(summary);
checkRun(run, history);
assert.deepEqual(run, createRun(summary, { seed: day }));
assert.deepEqual(summary, original);
const replay = createRun(summary, { seed: day + '/again' });
assert.deepEqual(replay, createRun(summary, { seed: day + '/again' }));
assert.notDeepEqual(run, replay);

for (const [direction, value] of [['higher', i => i + 1], ['lower', i => 400 - i]]) {
    for (const length of [42, 91, 168, 365]) {
        const source = rows(length, value);
        for (let i = 0; i < 12; i++) {
            const rounds = createRun(source, { seed: String(i) });
            checkRun(rounds, source, length >= 168);
            assert.ok(rounds.every(round => round.direction === direction));
        }
    }
}

const one = rows(24, i => i + 1);
const single = source => createRun(source, { rounds: 1 });
assert.equal(single(one).length, 1);
assert.throws(() => createRun({}), TypeError);
assert.throws(() => createRun(summary, { rounds: 0 }), RangeError);
assert.throws(() => createRun(one), RangeError);
assert.throws(() => single(one.slice(1)), RangeError);
assert.throws(() => single(rows(24, i => 1 + i % 3)), RangeError, 'A tied reveal has no direction');
for (const value of [0, -1, NaN, Infinity, null, '2']) {
    assert.throws(() => single(one.with(22, { ...one[22], value })), RangeError);
}
for (const date of ['2025-02-29', '2025-02-28', '2025-03-02', 'invalid']) {
    assert.throws(() => single(one.with(21, { ...one[21], date })), RangeError);
}
const interrupted = rows(91, i => i + 1).filter((_, i) => i !== 43);
checkRun(createRun(interrupted), interrupted);
console.log('ok - daily XTZ replay, deterministic draws, real prices, gap checks and unspoiled reveals');
