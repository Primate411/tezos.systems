/** Completed-cycle attestation rates for one baker, from TzKT baker reward rows. */
export const ATTESTATION_TREND_CYCLES = 8;

// TzKT lists the current cycle and the ones already assigned rights before any
// completed cycle, so a request for only eight rows would miss finished ones.
export const ATTESTATION_TREND_ROWS = ATTESTATION_TREND_CYCLES + 4;

function cycleSlots(row) {
    if (row?.attestations == null || row?.missedAttestations == null) return null;
    const attested = Number(row.attestations);
    const missed = Number(row.missedAttestations);
    // expectedAttestations is the protocol's estimate; these two are the slots drawn.
    return attested >= 0 && missed >= 0 && attested + missed > 0 ? { attested, total: attested + missed } : null;
}

/**
 * The eight cycles before `currentCycle`, oldest first. A cycle with no usable
 * receipt stays in place with a null rate, so a gap never reads as 100%.
 */
export function attestationTrend(rows, currentCycle) {
    const current = currentCycle == null ? NaN : Number(currentCycle);
    if (!Array.isArray(rows) || !Number.isInteger(current) || current < 1) return null;
    const byCycle = new Map(rows.map((row) => [Number(row?.cycle), cycleSlots(row)]));
    let attested = 0;
    let total = 0;
    const first = Math.max(0, current - ATTESTATION_TREND_CYCLES);
    const points = Array.from({ length: current - first }, (_, index) => {
        const cycle = first + index;
        const slots = byCycle.get(cycle);
        if (!slots) return { cycle, rate: null };
        attested += slots.attested;
        total += slots.total;
        return { cycle, rate: slots.attested / slots.total * 100 };
    });
    const measured = points.filter((point) => point.rate !== null);
    if (!measured.length) return null;
    return {
        points,
        measured: measured.length,
        rate: attested / total * 100,
        latest: measured.at(-1),
        lowest: measured.reduce((low, point) => (point.rate < low.rate ? point : low))
    };
}

/** Rounds down, so one missed slot never prints as 100%. */
export function formatAttestationRate(rate) {
    if (!Number.isFinite(rate)) return 'Unavailable';
    return rate === 100 ? '100%' : `${(Math.floor(rate * 100 + 1e-6) / 100).toFixed(2)}%`;
}

/** The highest round chart floor that still shows every point. */
export function attestationTrendFloor(trend) {
    return [99, 95, 90, 75, 50, 0].find((floor) => floor < trend.lowest.rate) ?? 0;
}
