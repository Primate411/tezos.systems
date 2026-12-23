const DAY = 86_400_000;
const SHOWN = 21;
const HIDDEN = 3;
const WINDOW = SHOWN + HIDDEN;

function seededRandom(seed) {
    let state = 2166136261;
    for (const char of seed) state = Math.imul(state ^ char.codePointAt(0), 16777619);
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

function dailyRounds(rows) {
    const pool = [];
    let streak = [];
    let latest = -Infinity;
    for (const row of rows) {
        const { date, value: price } = row || {};
        const time = typeof date === 'string' ? Date.parse(date) : NaN;
        if (!Number.isFinite(time) || time <= latest || new Date(time).toISOString().slice(0, 10) !== date
            || !Number.isFinite(price) || price <= 0) {
            streak = [];
            continue;
        }
        if (time !== latest + DAY) streak = [];
        latest = time;
        streak.push({ time, price });
        if (streak.length < WINDOW) continue;
        const last = streak[SHOWN - 1].price;
        const changePct = (price - last) / last * 100;
        if (Number.isFinite(changePct) && changePct !== 0) {
            pool.push({
                shown: streak.slice(0, SHOWN),
                hidden: streak.slice(SHOWN),
                changePct,
                direction: changePct > 0 ? 'higher' : 'lower'
            });
        }
        streak.shift();
    }
    return pool;
}

// Reserve enough room for every remaining reveal before sampling a window.
function latestStarts(pool, count, spacing) {
    const limits = [];
    let before = Infinity;
    for (let i = pool.length - 1; i >= 0 && limits.length < count; i--) {
        const start = pool[i].shown[0].time;
        if (start > before) continue;
        limits.push(i);
        before = start - spacing * DAY;
    }
    return limits.length === count ? limits.reverse() : null;
}

export function createRun(input, { seed, rounds = 7 } = {}) {
    const rows = Array.isArray(input) ? input : input?.markets?.xtz?.priceHistory?.usd;
    if (!Array.isArray(rows)) throw new TypeError('Missing daily XTZ/USD prices');
    if (!Number.isSafeInteger(rounds) || rounds < 1) throw new RangeError('Invalid round count');
    const random = seededRandom(String(seed ?? rows.at(-1)?.date));
    const pool = dailyRounds(rows);
    // On short histories share only the past. Chronological play keeps every
    // answer out of all earlier charts, even after their reveals.
    const disjoint = latestStarts(pool, rounds, WINDOW);
    const limits = disjoint || latestStarts(pool, rounds, HIDDEN);
    if (!limits) throw new RangeError('Insufficient daily XTZ/USD history');

    let earliest = 0;
    return limits.map((limit, i) => {
        // Spread the run across different stretches of the market.
        const from = Math.min(limit, Math.max(earliest, Math.floor(i * pool.length / rounds)));
        const to = Math.min(limit, Math.max(from, Math.floor((i + 1) * pool.length / rounds) - 1));
        const index = from + Math.floor(random() * (to - from + 1));
        const round = pool[index];
        const next = round.shown[0].time + (disjoint ? WINDOW : HIDDEN) * DAY;
        earliest = index + 1;
        while (earliest < pool.length && pool[earliest].shown[0].time < next) earliest++;
        return round;
    });
}
