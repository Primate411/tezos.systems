// Start after the room has opened. The caller owns first paint, source-specific
// failure handling and the final isCurrent() check before publishing a result.
export function startChamberPolling({ intervalMs, refresh, isOpen, immediate = false }) {
    let stopped = false;
    let busy = false;
    let catchUp = false;
    let generation = 0;
    let timer = null;

    const canRead = () => !stopped && document.visibilityState === 'visible' && isOpen();

    async function chamberPollTick() {
        if (busy || !canRead()) return;
        const request = generation;
        busy = true;
        try {
            await refresh({ isCurrent: () => request === generation && canRead() });
        } catch (error) {
            if (request === generation && canRead()) console.warn('Chamber refresh failed', error);
        } finally {
            busy = false;
            if (catchUp) {
                catchUp = false;
                void chamberPollTick();
            }
        }
    }

    function onVisibility() {
        generation++;
        window.clearInterval(timer);
        timer = null;
        catchUp = false;
        if (stopped || document.visibilityState !== 'visible') return;
        timer = window.setInterval(chamberPollTick, intervalMs);
        if (busy) catchUp = true;
        else void chamberPollTick();
    }

    document.addEventListener('visibilitychange', onVisibility);
    if (document.visibilityState === 'visible') {
        timer = window.setInterval(chamberPollTick, intervalMs);
        if (immediate) void chamberPollTick();
    }
    return () => {
        stopped = true;
        catchUp = false;
        document.removeEventListener('visibilitychange', onVisibility);
        window.clearInterval(timer);
    };
}
