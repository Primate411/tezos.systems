/**
 * Recovers a page whose files come from two releases.
 *
 * A classic deferred script, so it is listening before any module links: when an
 * entry module fails, no other code on the page runs. Rooms call
 * tezosRelease.recover(error) when their own module fails. It reloads at most
 * once a minute per release and page, so a real defect still reaches the reader.
 */
(function () {
    const KEY = 'tezos-systems-release-recovery';
    const release = new URL(document.currentScript.src).searchParams.get('v');
    // Chrome and Firefox name the missing export; Safari names the binding.
    const isMixed = error => /provide an export|importing binding/i.test(error?.message || '');
    let recovering = null;

    async function liveRelease() {
        try {
            const response = await fetch('/sw.js', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
            return response.ok ? (await response.text()).match(/tezos-systems-v(\d+)/)?.[1] || null : null;
        } catch { return null; }
    }

    async function dropStoredCode() {
        const isCode = url => new URL(url).origin === location.origin && /\.(?:m?js|css)$/.test(new URL(url).pathname);
        try {
            for (const name of (await caches.keys()).filter(key => key.startsWith('tezos-systems-v'))) {
                const cache = await caches.open(name);
                await Promise.all((await cache.keys()).filter(({ url }) => isCode(url)).map(request => cache.delete(request)));
            }
        } catch { /* Cache Storage can be unavailable; the reload still helps. */ }
        // The browser's own cache keeps files for ten minutes: replace what this page used.
        const used = [...new Set(performance.getEntriesByType('resource').map(({ name }) => name))].filter(isCode);
        await Promise.race([
            Promise.allSettled(used.map(url => fetch(url, { cache: 'reload' }).then(response => response.arrayBuffer()))),
            new Promise(resolve => setTimeout(resolve, 8000))
        ]);
    }

    async function attempt(error, { destination = '', force = false } = {}) {
        const live = await liveRelease();
        // Offline, or a passing network fault on a current page: the caller's own message and Retry are right.
        if (!live || !(force || isMixed(error) || live !== release)) return false;
        const receipt = `${live}:${destination || location.pathname}`;
        try {
            const [last, at] = (sessionStorage.getItem(KEY) || '').split('@');
            if (!force && last === receipt && Date.now() - Number(at) < 60_000) return false;
            sessionStorage.setItem(KEY, `${receipt}@${Date.now()}`);
        } catch { if (!force) return false; }
        await dropStoredCode();
        if (destination) location.assign(destination);
        else location.reload();
        return true;
    }

    window.tezosRelease = {
        isMixed,
        recover(error, options) {
            recovering ||= attempt(error, options).then(done => { if (!done) recovering = null; return done; });
            return recovering;
        }
    };

    window.addEventListener('error', event => {
        const script = event.target instanceof HTMLScriptElement && event.target.type === 'module' ? event.target : null;
        if (script ? new URL(script.src).origin === location.origin : isMixed(event.error || event)) window.tezosRelease.recover(event.error || event);
    }, true);
}());
