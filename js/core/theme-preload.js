/**
 * Theme preload — runs render-blocking, before first paint, to apply the saved
 * (or default) theme and prevent a flash of the wrong theme on load.
 *
 * Must stay a CLASSIC script (not a module) so it executes synchronously, and
 * must mirror the theme list / deep-link + default logic in js/ui/theme.js.
 * Loaded from index.html as <script src="..."></script> (no defer/async).
 *
 * It is also the only owner of the Valley's calendar. From December 1 through
 * January 7, on the visitor's own clock, <body data-valley-season> reads
 * "winter" and the Valley becomes its Snowy Wonderland; otherwise it reads
 * "meadow". Everything else reads that attribute, so no year is ever hardcoded.
 */
(function () {
    var DEFAULT = 'valley';
    var THEME_CSS_VERSION = '745';
    var VALID = ['valley', 'matrix', 'hen', 'default', 'void', 'ember', 'signal', 'nerv', 'clean', 'dark', 'bubblegum', 'abyss', 'moss', 'aurora', 'warzone'];
    var THEME_FONTS = {
        aurora: ['Chakra+Petch:wght@400;600;700'],
        matrix: ['Share+Tech+Mono'],
        default: ['Chakra+Petch:wght@400;600;700'],
        void: ['Exo+2:wght@300;400;600'],
        ember: ['Chakra+Petch:wght@400;600;700'],
        signal: ['IBM+Plex+Mono:wght@400;500;600;700'],
        nerv: ['IBM+Plex+Mono:wght@400;500;600;700', 'Archivo+Black'],
        bubblegum: ['Nunito:wght@400;500;600;700;800;900'],
        abyss: ['Exo+2:wght@300;400;600', 'IBM+Plex+Mono:wght@400;500;600;700'],
        moss: ['Major+Mono+Display', 'Nunito:wght@400;500;600;700;800;900'],
        valley: ['Nunito:wght@400;500;600;700;800;900'],
        warzone: ['Chakra+Petch:wght@400;600;700', 'IBM+Plex+Mono:wght@400;500;600;700', 'Silkscreen:wght@400;700']
    };
    var t = null;
    try {
        var h = new URLSearchParams(window.location.hash.slice(1)).get('theme');
        if (h && VALID.indexOf(h) !== -1) t = h;
        var p = new URLSearchParams(window.location.search).get('theme');
        if (!t && p && VALID.indexOf(p) !== -1) t = p;
    } catch (e) {}
    if (!t) {
        try { t = localStorage.getItem('tezos-systems-theme'); } catch (e) {}
    }
    if (!t || VALID.indexOf(t) === -1) t = DEFAULT;
    document.body.setAttribute('data-theme', t);
    // A link to one view of a room must not first paint the shape of another.
    if (/[?&](?:view|account-route)=/.test(window.location.search)) document.documentElement.setAttribute('data-chamber-view', '');
    var bootRoom = document.documentElement.getAttribute('data-chamber-boot');
    var account = null;
    try { account = localStorage.getItem('tezos-systems-my-baker-address'); } catch (e) {}
    // My Tezos ships its whole drawer in its own page, so its first paint is that
    // drawer, already open on the half this browser will use.
    if (bootRoom === 'my') document.documentElement.setAttribute('data-my-tezos-first-paint', account ? 'account' : 'start');
    // On Home only a returning My Tezos visitor needs its module at startup.
    if (!bootRoom && account) {
        var preload = document.createElement('link');
        preload.rel = 'modulepreload';
        preload.href = '/js/features/my-tezos.js?v=' + THEME_CSS_VERSION;
        document.head.appendChild(preload);
    }
    var fonts = THEME_FONTS[t] || [];
    if (fonts.length) {
        var fontLink = document.createElement('link');
        fontLink.id = 'theme-fonts-' + t;
        fontLink.rel = 'stylesheet';
        fontLink.href = 'https://fonts.googleapis.com/css2?' + fonts.map(function (family) {
            return 'family=' + family;
        }).join('&') + '&display=swap';
        document.head.appendChild(fontLink);
    }
    var link = document.createElement('link');
    link.id = 'theme-css-' + t;
    link.rel = 'stylesheet';
    link.href = '/css/themes/' + t + '.min.css?v=' + THEME_CSS_VERSION;
    document.head.appendChild(link);

    // Preview either season with ?season=winter, ?season=meadow, or return to
    // the calendar with ?season=auto. The choice lasts for this tab only.
    var SEASON_KEY = 'tezos-systems-valley-season';
    var SEASONS = ['winter', 'meadow'];
    var LONGEST_WAIT_MS = 6 * 60 * 60 * 1000;
    var body = document.body;
    var themeColor = document.querySelector('meta[name="theme-color"]');
    var defaultThemeColor = themeColor && themeColor.getAttribute('content');
    var pinnedSeason = null;
    var seasonTimer = null;
    try {
        var requested = new URLSearchParams(window.location.hash.slice(1)).get('season')
            || new URLSearchParams(window.location.search).get('season');
        if (requested === 'auto') sessionStorage.removeItem(SEASON_KEY);
        else if (SEASONS.indexOf(requested) !== -1) {
            pinnedSeason = requested;
            sessionStorage.setItem(SEASON_KEY, requested);
        }
        if (!pinnedSeason && requested !== 'auto') pinnedSeason = sessionStorage.getItem(SEASON_KEY);
    } catch (e) {}
    if (SEASONS.indexOf(pinnedSeason) === -1) pinnedSeason = null;

    function seasonFor(date) {
        var month = date.getMonth();
        return month === 11 || (month === 0 && date.getDate() <= 7) ? 'winter' : 'meadow';
    }

    function nextSeasonChange(date) {
        var year = date.getFullYear();
        if (seasonFor(date) === 'meadow') return new Date(year, 11, 1);
        return new Date(date.getMonth() === 11 ? year + 1 : year, 0, 8);
    }

    /** Fetch the winter layer only for a Valley that is actually in winter. */
    function syncSeasonLayer() {
        var snowy = body.getAttribute('data-theme') === 'valley'
            && body.getAttribute('data-valley-season') === 'winter';
        if (snowy && !document.getElementById('valley-winter-css')) {
            var winterLink = document.createElement('link');
            winterLink.id = 'valley-winter-css';
            winterLink.rel = 'stylesheet';
            winterLink.href = '/css/valley-winter.min.css?v=' + THEME_CSS_VERSION;
            document.head.appendChild(winterLink);
        }
        if (themeColor) themeColor.setAttribute('content', snowy ? '#0D1628' : defaultThemeColor);
    }

    function applySeason() {
        var season = pinnedSeason || seasonFor(new Date());
        if (body.getAttribute('data-valley-season') === season) return false;
        body.setAttribute('data-valley-season', season);
        syncSeasonLayer();
        return true;
    }

    /** Turn the season in an open tab without a reload. */
    function checkSeason() {
        var theme = body.getAttribute('data-theme');
        if (applySeason() && theme === 'valley') {
            window.dispatchEvent(new CustomEvent('themechange', { detail: { theme: theme, isPreview: false } }));
        }
        if (pinnedSeason) return;
        window.clearTimeout(seasonTimer);
        // Long timers drift through sleep and overflow past 24 days, so re-check.
        var wait = nextSeasonChange(new Date()) - Date.now();
        seasonTimer = window.setTimeout(checkSeason, Math.max(1000, Math.min(wait, LONGEST_WAIT_MS)));
    }

    window.addEventListener('themechange', syncSeasonLayer);
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') checkSeason();
    });
    applySeason();
    checkSeason();

    // A Chamber's own page names the sheets its room needs. Adding them here, after
    // the theme, starts them at once without making the page wait: a stalled sheet
    // still leaves a room on screen and a way out of it.
    document.querySelectorAll('link[data-room-style]').forEach(function (preload) {
        var roomLink = document.createElement('link');
        roomLink.id = preload.getAttribute('data-room-style');
        roomLink.rel = 'stylesheet';
        roomLink.href = preload.getAttribute('href');
        // The room asks again for a sheet that failed.
        roomLink.addEventListener('error', function () { roomLink.remove(); });
        document.head.appendChild(roomLink);
    });
})();
