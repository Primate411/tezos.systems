// One local call per Tezos cycle. A quote's observedAt is its original
// receipt time, even when served from the shared price cache.
const PICKS = 'tezos-systems-predictions';
const STATS = 'tezos-systems-pred-stats';
const LIMIT = 100;
const emptyStats = () => ({ streak: 0, best: 0, total: 0, correct: 0 });
const validCycle = value => Number.isSafeInteger(value) && value > 0;
const validTime = value => Number.isSafeInteger(value) && value > 0 && value <= Date.now();
const validPrice = value => Number.isFinite(value) && value > 0;
const validDirection = value => value === 'higher' || value === 'lower';
let persistent = true;
let record = { picks: [], stats: emptyStats() };

function result(pick, priceEnd, resolvedAt) {
    const draw = priceEnd === pick.priceAt;
    const correct = pick.direction === 'higher' ? priceEnd > pick.priceAt : priceEnd < pick.priceAt;
    return { resolved: true, priceEnd, resolvedAt, draw, correct };
}

function score(stats, pick) {
    if (pick.draw) return;
    stats.total++;
    if (pick.correct) stats.correct++;
    stats.streak = pick.correct ? stats.streak + 1 : 0;
    stats.best = Math.max(stats.best, stats.streak);
}

function readPick(row) {
    const { cycle, direction, priceAt, ts, observedAt = ts, resolved } = row || {};
    if (!validCycle(cycle) || !validDirection(direction) || !validPrice(priceAt)
        || !validTime(ts) || !validTime(observedAt) || observedAt > ts || typeof resolved !== 'boolean') return null;
    const pick = { cycle, direction, priceAt, ts, observedAt, resolved };
    if (!resolved) {
        if (validTime(row.rolledAt) && row.rolledAt >= ts) pick.rolledAt = row.rolledAt;
        return pick;
    }
    // Legacy outcomes have a verdict but no closing price or timestamp.
    if (row.priceEnd == null && row.resolvedAt == null && typeof row.correct === 'boolean') {
        return { ...pick, priceEnd: null, resolvedAt: null, draw: false, correct: row.correct };
    }
    if (!validPrice(row.priceEnd) || !validTime(row.resolvedAt) || row.resolvedAt <= ts) return null;
    return { ...pick, ...result(pick, row.priceEnd, row.resolvedAt) };
}

function readStats(raw, picks) {
    const { streak, best, total, correct } = raw || {};
    // Lifetime counters can include calls older than the retained history.
    if ([streak, best, total, correct].every(n => Number.isSafeInteger(n) && n >= 0)
        && streak <= best && best <= correct && correct <= total) return { streak, best, total, correct };
    const stats = emptyStats();
    for (const pick of picks) if (pick.resolved) score(stats, pick);
    return stats;
}

function parse(text) {
    try { return JSON.parse(text); } catch { return null; }
}

function load() {
    if (!persistent) return record;
    try {
        const raw = parse(localStorage.getItem(PICKS));
        const byCycle = new Map();
        for (const row of Array.isArray(raw) ? raw.slice(-LIMIT) : []) {
            const pick = readPick(row);
            if (pick && !byCycle.has(pick.cycle)) byCycle.set(pick.cycle, pick);
        }
        const picks = [...byCycle.values()].sort((a, b) => a.cycle - b.cycle);
        record = { picks, stats: readStats(parse(localStorage.getItem(STATS)), picks) };
    } catch {
        persistent = false;
    }
    return record;
}

function save(scored = false) {
    if (!persistent) return;
    try {
        localStorage.setItem(PICKS, JSON.stringify(record.picks));
        if (scored) localStorage.setItem(STATS, JSON.stringify(record.stats));
    } catch {
        persistent = false; // Keep playing in this page, including the failed write.
    }
}

export function getCycleRecord(cycle) {
    const { picks, stats } = load();
    const pick = picks.find(row => row.cycle === cycle);
    const latest = picks.findLast(row => row.resolved);
    const pending = picks.findLast(row => !row.resolved && row.cycle < cycle);
    return {
        pick: pick ? { ...pick } : null, latest: latest ? { ...latest } : null,
        pendingCycle: pending?.cycle ?? null, stats: { ...stats }, persistent
    };
}

export function makePrediction(cycle, direction, price, observedAt) {
    if (!validCycle(cycle) || !validDirection(direction) || !validPrice(price) || !validTime(observedAt)) return false;
    const { picks } = load();
    if (picks.some(pick => pick.cycle === cycle)) return false;
    picks.push({ cycle, direction, priceAt: price, observedAt, ts: Date.now(), resolved: false });
    if (picks.length > LIMIT) picks.shift();
    save();
    return true;
}

export function syncCycle(cycle, price, observedAt) {
    if (!validCycle(cycle)) return null;
    const now = Date.now();
    const quote = validPrice(price) && validTime(observedAt);
    const { picks, stats } = load();
    let changed = false;
    let latest = null;
    for (const pick of picks) {
        if (pick.resolved || pick.cycle >= cycle) continue;
        // Remember the first rollover even across reloads. Subsequent stats
        // ticks must neither settle the call nor move the threshold forward.
        if (pick.rolledAt) {
            if (!quote || observedAt <= pick.rolledAt) continue;
        } else if (!quote || observedAt < now || observedAt <= pick.ts) {
            // On a combined cycle + quote update only a simultaneous receipt
            // can prove freshness. An older cache hit must wait for a new quote.
            pick.rolledAt = now;
            changed = true;
            continue;
        }
        Object.assign(pick, result(pick, price, observedAt));
        delete pick.rolledAt;
        score(stats, pick);
        latest = pick;
    }
    if (changed || latest) save(Boolean(latest));
    return latest ? { ...latest } : null;
}
