import assert from 'node:assert/strict';

const PICKS = 'tezos-systems-predictions';
const STATS = 'tezos-systems-pred-stats';
const stored = new Map();
const memory = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value)
};
const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const originalNow = Date.now;
let now = 1_800_000_000_000;
let page = 0;
const reload = () => import(`../js/features/price-cycle.mjs?page=${++page}`);
const empty = { streak: 0, best: 0, total: 0, correct: 0 };

try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memory });
    Date.now = () => now;
    let game = await reload();
    assert.deepEqual(game.getCycleRecord(10), { pick: null, latest: null, pendingCycle: null, stats: empty, persistent: true });
    for (const input of [[0, 'higher', 1, now], [1.5, 'higher', 1, now], [10, 'up', 1, now],
        [10, 'lower', '1', now], [10, 'higher', 0, now], [10, 'lower', 1, now + 1], [10, 'lower', 1]]) {
        assert.equal(game.makePrediction(...input), false);
    }
    assert.equal(game.makePrediction(10, 'higher', 0.12, now - 50), true);
    assert.equal(game.makePrediction(10, 'lower', 0.12, now), false);
    const pick = game.getCycleRecord(10).pick;
    assert.equal(pick.priceAt, 0.12);
    assert.equal(pick.observedAt, now - 50);
    assert.equal(pick.ts, now);
    assert.equal(game.syncCycle(10, 0.13, ++now), null, 'same cycle');

    const rollover = ++now;
    assert.equal(game.syncCycle(11), null, 'stats-only rollover leaves the call open');
    assert.equal(game.getCycleRecord(11).pendingCycle, 10);
    game = await reload();
    now += 100;
    assert.equal(game.syncCycle(11), null);
    assert.equal(game.syncCycle(11, 0.10, rollover - 1), null, 'a pre-rollover quote newer than the pick is still stale');
    assert.equal(game.syncCycle(11, 0.10, rollover), null);
    assert.equal(game.syncCycle(11, NaN, now), null);
    assert.equal(game.syncCycle(11, 0.11, now + 1), null);
    assert.deepEqual(game.getCycleRecord(11).stats, empty);
    const win = game.syncCycle(11, 0.120001, rollover + 1);
    assert.deepEqual(win, { ...pick, priceEnd: 0.120001, resolvedAt: rollover + 1, resolved: true, correct: true, draw: false });
    assert.equal(game.syncCycle(11, 0.09, now), null, 'no second settlement');
    const won = { streak: 1, best: 1, total: 1, correct: 1 };
    assert.deepEqual(game.getCycleRecord(11), { pick: null, latest: win, pendingCycle: null, stats: won, persistent: true });

    assert(game.makePrediction(11, 'lower', 0.12, now));
    assert.equal(game.syncCycle(12, 0.12, now), null, 'a pick cannot resolve against its own quote');
    const draw = game.syncCycle(12, 0.12, ++now);
    assert(draw.draw && !draw.correct);
    assert.deepEqual(game.getCycleRecord(12).stats, won, 'ties do not change accuracy or streaks');
    assert(game.makePrediction(12, 'lower', 0.12, now));
    const loss = game.syncCycle(13, 0.120001, ++now);
    assert(!loss.draw && !loss.correct, 'even sub-mill movements count');
    assert.deepEqual(game.getCycleRecord(13).stats, { streak: 0, best: 1, total: 2, correct: 1 });

    const legacy = { cycle: 20, direction: 'lower', priceAt: 0.3, ts: now - 50, resolved: false };
    const lifetime = { streak: 2, best: 4, total: 127, correct: 66 };
    stored.set(PICKS, JSON.stringify([
        { ...legacy, cycle: 19, resolved: true, correct: true }, legacy, legacy,
        null, { ...legacy, cycle: '21' }, { ...legacy, cycle: 21, direction: '<b>lower</b>' },
        { ...legacy, cycle: 21, priceAt: -1 }, { ...legacy, cycle: 21, ts: now + 100 }
    ]));
    stored.set(STATS, JSON.stringify(lifetime));
    game = await reload();
    const old = game.getCycleRecord(20);
    assert.equal(old.pick.observedAt, legacy.ts);
    assert.equal(old.latest.cycle, 19);
    assert.equal(old.latest.priceEnd, null);
    assert.equal(old.latest.resolvedAt, null);
    assert.equal(game.syncCycle(21, 0.27, now - 10), null, 'a cached quote at first open cannot prove rollover');
    assert(game.syncCycle(21, 0.27, ++now).correct);
    assert.deepEqual(game.getCycleRecord(21).stats, { streak: 3, best: 4, total: 128, correct: 67 });
    assert.equal(JSON.parse(stored.get(PICKS)).length, 2);
    stored.set(STATS, JSON.stringify({ ...lifetime, correct: 150 }));
    assert.deepEqual(game.getCycleRecord(21).stats, { streak: 2, best: 2, total: 2, correct: 2 });

    const history = Array.from({ length: 100 }, (_, i) => ({ ...legacy, cycle: i + 1, resolved: true, correct: true }));
    stored.set(PICKS, JSON.stringify(history));
    stored.set(STATS, JSON.stringify({ streak: 100, best: 100, total: 100, correct: 100 }));
    assert(game.makePrediction(101, 'higher', 1, now));
    assert.equal(JSON.parse(stored.get(PICKS)).length, 100);
    assert(game.syncCycle(102, 2, ++now).correct);
    assert.equal(game.getCycleRecord(102).stats.streak, 101, 'history trimming preserves lifetime scores');

    stored.set(PICKS, 'invalid');
    stored.set(STATS, '[]');
    assert.deepEqual(game.getCycleRecord(21).stats, empty);

    for (const failure of ['getItem', 'setItem']) {
        const blocked = { ...memory, [failure]() { throw new Error('Storage blocked'); } };
        Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: blocked });
        game = await reload();
        assert(game.makePrediction(30, 'higher', 1, now));
        assert.equal(game.getCycleRecord(30).persistent, false);
        assert.equal(game.makePrediction(30, 'lower', 1, now), false);
        assert(game.syncCycle(31, 2, ++now).correct);
        assert.deepEqual(game.getCycleRecord(31).stats, won);
    }
} finally {
    Date.now = originalNow;
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
}

console.log('ok - cycle calls, fresh quote settlement, exact draws, legacy records and blocked storage');
