import { SMOKE_MODULE_RULES } from './smoke-module-owners.mjs';

const RULES = [
  { suites: /^throughput-capacity$/, files: ['js/core/throughput.mjs', 'js/features/network-health.js', 'css/hero-search*', 'index.html', 'tests/throughput-smoke.mjs', 'tests/fixtures/throughput-*-receipt.json'], tags: ['live-data', 'quiet-refresh', 'visual'], risk: 'high' },
  ...SMOKE_MODULE_RULES,
  // Generated data reaches the browser only through these suites.
  { suites: /^network-health$/, files: ['data/nakamoto-sources.json'], tags: ['live-data', 'network-health'], risk: 'normal' },
  { suites: /^release-radar-pulse$/, files: ['data/release-radar.json'], tags: ['live-data'], risk: 'normal' },
  { suites: /^(route-search-state|hero-command-bar-(desktop|mobile))$/, files: ['data/search-catalog.json'], tags: ['navigation'], risk: 'normal' },
  { suites: /^cycle-milestone$/, files: ['data/milestone-catalog.json'], tags: ['live-data'], risk: 'normal' },
  { suites: /^(baker-directory|staking-chamber)$/, files: ['data/baker-governance-signals.json'], tags: ['live-data'], risk: 'normal' },
  { suites: /^ux-regressions$/, files: ['tests/lib/chamber-overhaul-smoke.mjs'], tags: ['visual', 'responsive'], risk: 'normal' },
  { suites: /^capital-chamber$/, files: ['tests/lib/serialization-upgrade-smoke.mjs'], tags: ['cache', 'deployment'], risk: 'normal' },
  { suites: /^(widget-builder|route-formatting)$/, files: ['tests/lib/text-contrast.mjs'], tags: ['visual'], risk: 'normal' },
  { suites: /^baker-directory$/, files: ['tests/lib/baker-directory-contrast-smoke.mjs'], tags: ['visual'], risk: 'normal' },
  { suites: /^metals-chamber$/, files: ['tests/lib/metals-heading-smoke.mjs'], tags: ['visual'], risk: 'normal' },
  { suites: /^uranium-chamber$/, files: ['tests/lib/uranium-caption-smoke.mjs'], tags: ['visual'], risk: 'normal' },
  {
    suites: /^dashboard-(desktop|mobile)$/,
    files: ['tests/lib/home-data-ready.mjs'],
    tags: ['live-data', 'loading', 'visual'], risk: 'high'
  },
  {
    suites: /^live-head-stall$/,
    files: ['js/features/network-health.js', 'css/hero-search*', 'index.html', 'tests/lib/live-head-stall-smoke.mjs'],
    tags: ['live-data', 'quiet-refresh', 'visual'], risk: 'high'
  },
  {
    suites: /^chain-continuity$/,
    files: ['js/core/chain-continuity.js', 'js/core/anniversary.js', 'js/core/app.js', 'js/features/network-health.js', 'tests/lib/continuity-hen-smoke.mjs'],
    tags: ['live-data', 'quiet-refresh', 'navigation'], risk: 'high'
  },
  {
    suites: /^hen-styles-lazy$/,
    files: ['js/core/hen-init.js', 'css/hen-mode*', 'css/hen-feed*', 'hen/index.html', 'tests/lib/continuity-hen-smoke.mjs'],
    tags: ['startup', 'visual', 'navigation'], risk: 'high'
  },
  {
    suites: /^dom-affordances$/,
    files: ['js/core/utils.js', 'js/core/app.js', 'js/features/history.js', 'tests/lib/dom-affordances-smoke.mjs'],
    tags: ['navigation', 'history', 'quiet-refresh'], risk: 'high'
  },
  {
    suites: /^viewport-loading$/,
    files: ['js/core/load-priority.js', 'js/core/tzkt-throttle.js', 'js/core/app.js', 'js/core/api.js', 'js/features/network-health.js', 'tests/lib/viewport-loading-smoke.mjs'],
    tags: ['startup', 'live-data', 'quiet-refresh'], risk: 'high'
  },
  {
    suites: /^(tzkt-throttle|lazy-chamber-loading|network-health|network-health-inspector-refresh|optional-startup|hen-mode|hen-standalone|quiet-refresh|overlay-stack)$/,
    files: ['js/core/load-priority.js', 'js/core/tzkt-throttle.js'],
    tags: ['startup', 'live-data', 'navigation'], risk: 'high'
  },
  {
    suites: /^root-og$/,
    files: ['scripts/generate-og-image.js', 'og-image.png', 'tests/root-og-check.mjs', 'tests/lib/root-og-smoke.mjs', 'tests/fixtures/og-fonts/**', 'js/effects/valley-effects.js'],
    tags: ['share', 'visual'], risk: 'normal'
  },
  {
    suites: /^live-time-labels$/,
    files: ['js/core/utils.js', 'tests/lib/live-time-label-smoke.mjs'],
    tags: ['live-data', 'quiet-refresh'], risk: 'high'
  },
  { suites: /^text-loading-/, files: ['js/ui/text-loading.js', 'js/ui/chamber-frame.js', 'js/ui/chamber-plans/**', 'js/ui/chamber-skeleton.js', 'css/loading*', 'js/features/**', 'widgets/**', 'tests/lib/text-loading-smoke.mjs'], tags: ['loading', 'live-data', 'responsive'], risk: 'high' },
  {
    suites: /^baker-roster-loading$/,
    files: ['js/core/app.js', 'js/core/tezos-domains.js', 'css/shell-extras*', 'tests/lib/baker-roster-loading-smoke.mjs'],
    tags: ['live-data', 'quiet-refresh', 'startup'], risk: 'high'
  },
  {
    suites: /^community-funding$/,
    files: ['js/features/community-funding.js', 'js/core/community-funding.mjs', 'css/community-funding*', 'data/community-funding-*', 'funding/**', 'scripts/refresh-community-funding.mjs', 'scripts/lib/community-funding.mjs', 'tests/lib/community-funding-smoke.mjs'],
    tags: ['chamber', 'quiet-refresh', 'funding'], risk: 'high'
  },
  {
    suites: /^lazy-drawer-charts$/,
    files: ['js/core/app.js', 'js/ui/chamber-styles.js', 'js/ui/chart-loader.js', 'js/features/my-tezos*.js', 'js/features/history.js', 'js/features/upgrade-effect.js', 'tests/lib/lazy-drawer-charts-smoke.mjs'],
    tags: ['startup', 'my-tezos', 'navigation'],
    risk: 'high'
  },
  {
    suites: /^(capital-chamber|minerals-chamber|ecosystem-activity|maxis|maxis-domain-passport|launcher-projections|chamber-first-paint|standalone-chamber-expansion|standalone-chamber-completion)$/,
    files: ['js/core/generated-snapshot.js', 'js/core/generated-transport.mjs', 'scripts/generate-chamber-transports.mjs', 'data/transports/**', 'tests/generated-transport-check.mjs', 'tests/generated-transport-browser.mjs'],
    tags: ['chamber', 'data-integrity'],
    risk: 'high'
  },
  {
    suites: /^source-payloads$/,
    files: ['js/core/api.js', 'js/core/tezos-rpc.mjs', 'js/core/request-policy.mjs', 'js/core/source-payloads.mjs', 'js/core/storage.js', 'js/features/price.js', 'tests/lib/source-payload-smoke.mjs', 'tests/source-payload-check.mjs', 'tests/tezos-rpc-check.mjs'],
    tags: ['live-data', 'quiet-refresh'],
    risk: 'high'
  },
  {
    suites: /^optional-tools-lazy$/,
    files: ['js/core/app.js', 'js/ui/share*.js', 'js/features/calculator.js', 'js/features/comparison.js', 'js/features/native-explorer.js', 'js/features/state-of-tezos.js', 'tests/lib/optional-tools-lazy-smoke.mjs', 'tests/optional-tools-lazy-check.mjs'],
    tags: ['startup', 'navigation', 'share'],
    risk: 'high'
  },
  {
    suites: /^share-library-(?:cards|features|clean)$/,
    files: [
      'js/ui/share*.js', 'js/ui/capture-support.js', 'js/features/my-tezos.js', 'js/features/streak.js', 'js/features/calculator.js',
      'js/features/baker-report-card.js', 'js/features/rewards-tracker.js', 'js/features/history.js', 'js/features/network-health.js',
      'js/features/decentralization-strip.js', 'js/features/chamber.js', 'js/features/governance-proposals.js', 'js/features/governance-share.js',
      'tests/lib/share-library-smoke.mjs'
    ],
    tags: ['share', 'visual'],
    risk: 'normal'
  },
  {
    suites: /^card-contrast$/,
    files: ['css/capital.css', 'css/whale-chamber.css', 'css/shell-extras.css', 'css/metals-chamber.css', 'css/minerals-chamber.css', 'css/uranium-chamber.css', 'css/network-pulse.css', 'css/history-chamber.css', 'js/features/rewards-tracker.js', 'tests/lib/card-contrast-smoke.mjs'],
    tags: ['visual'],
    risk: 'normal'
  },
  { suites: /^share-actions$/, files: ['js/ui/share*.js', 'js/ui/capture-support.js', 'tests/lib/section-capture-smoke.mjs'], tags: ['share', 'visual'], risk: 'normal' },
  {
    suites: /^widget-refresh$/,
    files: ['widgets/**', 'tests/lib/widget-refresh-smoke.mjs', 'tests/widget-refresh-check.mjs'],
    tags: ['widgets', 'quiet-refresh', 'live-data'],
    risk: 'high'
  },
  {
    suites: /^tall-screen$/,
    files: ['css/hero-search.css', 'css/shell-extras*', 'js/ui/chamber-accessibility.js', 'tests/tall-screen-smoke.mjs'],
    tags: ['chamber', 'responsive', 'live-data'],
    risk: 'high'
  },
  {
    suites: /^(tezoscrp|standalone-chamber-boot|standalone-chamber-completion|maxis|baker-directory)$/,
    files: ['js/core/tezoscrp-codec.mjs', 'data/tezoscrp-awards.compact.json', 'scripts/refresh-tezoscrp-awards.mjs', 'scripts/refresh-maxis-careers.mjs', 'data/maxis-careers.json', 'tests/lib/tezoscrp-compaction-smoke.mjs'],
    tags: ['chamber', 'data-integrity'],
    risk: 'high'
  },
  { suites: /^archive-polling$/, files: ['js/core/app.js', 'js/features/tezlink.js', 'js/features/tezoscrp.js', 'js/features/governance.js', 'tests/archive-polling-smoke.mjs'], tags: ['visual'], risk: 'high' },
  { suites: /^analytics-polling$/, files: ['js/features/history.js', 'js/features/ledger-flow.js', 'js/features/network-pulse.js', 'js/features/tezos-domains.js', 'tests/analytics-polling-smoke.mjs'], tags: ['chart'], risk: 'high' },
  { suites: /^staking-ctez-polling$/, files: ['js/features/ctez.js', 'js/features/staking-chamber.js', 'tests/staking-ctez-polling-smoke.mjs'], tags: ['wallet'], risk: 'high' },
  { suites: /^maxis-polling$/, files: ['js/features/maxis.js', 'tests/maxis-polling-smoke.mjs'], tags: ['data-integrity'], risk: 'high' },
  {
    suites: /^(archive|analytics|staking-ctez|maxis)-polling$/,
    files: ['js/core/chamber-polling.js', 'js/core/quiet-refresh.js', 'js/ui/chamber-reading.js', 'css/shell-extras.css', 'tests/lib/chamber-clock.mjs'],
    tags: ['chamber', 'quiet-refresh', 'live-data'],
    risk: 'high'
  },
  {
    suites: /^select-affordances$/,
    files: [
      'css/shell-extras.css', 'css/governance-proposals*', 'css/history-chamber*', 'css/whale-chamber*', 'css/staking-chamber*',
      'css/tezoscrp*', 'css/minerals-chamber*', 'css/ledger-flow*', 'tests/lib/select-affordances-smoke.mjs', 'tests/lib/l1-proposals-smoke.mjs'
    ],
    tags: ['chamber', 'visual', 'responsive'],
    risk: 'normal'
  },
  {
    suites: /^chamber-geometry$/,
    files: ['js/ui/chamber-frame.js', 'js/ui/chamber-plans/**', 'js/features/**', 'js/core/governance-stage.mjs', 'js/core/chamber-features.mjs', 'css/loading*', 'css/shell-extras*', 'scripts/lib/standalone-first-paint.mjs', 'scripts/lib/standalone-chamber-shell.mjs', 'js/core/standalone-chamber.js', 'js/ui/chamber-accessibility.js', 'tests/lib/chamber-geometry-smoke.mjs', 'tests/lib/standalone-first-paint-smoke.mjs', 'tests/lib/text-loading-smoke.mjs'],
    tags: ['chamber', 'first-paint', 'loading', 'responsive'],
    risk: 'high'
  },
  {
    suites: /^year-card$/,
    files: ['2026/index.html', 'css/year-card.css', 'js/features/year-card.js', 'js/features/year-card-model.mjs', 'tests/lib/year-card-smoke.mjs']
  },
  {
    suites: /^(quiet-lead|chamber-ux|chamber-reading|standalone-chamber-completion|chamber-first-paint|quiet-refresh)$/,
    files: ['js/ui/chamber-reading.js', 'js/ui/chamber-accessibility.js', 'css/shell-extras.css', 'tests/lib/chamber-reading-smoke.mjs', 'tests/lib/chamber-ux-smoke.mjs', 'tests/lib/quiet-lead-smoke.mjs'],
    tags: ['chamber', 'quiet-refresh', 'accessibility'],
    risk: 'high'
  },
  {
    suites: /^(chamber-first-paint|capital-chamber|minerals-chamber|uranium-chamber|metals-chamber|ecosystem-activity|whale-watch-chamber)$/,
    files: ['js/core/chamber-snapshot-cache.js', 'js/ui/chamber-skeleton.js', 'tests/lib/chamber-first-paint-smoke.mjs', 'js/features/*-chamber.js', 'css/loading.css'],
    tags: ['chamber', 'first-paint', 'quiet-refresh'],
    risk: 'high'
  },
  {
    suites: /^release-mix$/,
    files: ['sw.js', 'js/core/release-guard.js', 'js/core/asset-version.js', 'js/core/standalone-chamber.js', 'js/core/shell-lifecycle.js', 'scripts/stamp-assets.mjs', 'tests/lib/release-mix-smoke.mjs'],
    tags: ['cache', 'deployment'],
    risk: 'high'
  },
  {
    suites: /^(standalone-chamber-boot|standalone-chamber-expansion|standalone-chamber-completion|standalone-chamber-lifecycle|chamber-first-paint|tezoscrp|release-update|route-search-state|overlay-stack)$/,
    files: ['js/core/standalone-chamber.js', 'js/core/chamber-features.mjs', 'js/core/shell-lifecycle.js', 'js/ui/chamber-theme-effects.js', 'js/ui/chart-loader.js', 'js/ui/history-intent.js', 'scripts/lib/standalone-chamber-shell.mjs', 'scripts/generate-chamber-routes.mjs', 'scripts/generate-anthology-routes.mjs', 'tests/lib/standalone-chamber-*-smoke.mjs', '*/index.html'],
    tags: ['shell', 'navigation', 'tezoscrp'],
    risk: 'high'
  },
  {
    suites: /^(optional-startup|hen-mode|hen-standalone)$/,
    files: ['js/core/hen-init.js', 'js/features/hen-mode.js', 'js/ui/changelog-launcher.js', 'js/features/changelog.js', 'css/protocol-anthology.css', 'hen/index.html', 'css/hen-mode*', 'css/hen-feed*', 'css/shell-extras*'],
    tags: ['shell', 'navigation'],
    risk: 'high'
  },
  {
    suites: /^(my-tezos-|octez-connect-sdk-loader)/,
    files: [
      'js/features/my-tezos*',
      'js/features/my-baker.js',
      'js/features/baker-report-card.js',
      'js/features/rewards-tracker.js',
      'js/core/my-tezos*',
      'js/core/baker-schedule.mjs',
      'js/core/attestation-trend.mjs',
      'js/core/baker-incidents.mjs',
      'tests/baker-incidents-check.mjs',
      'tests/lib/baker-incidents-smoke.mjs',
      'tests/baker-schedule-check.mjs',
      'js/core/wallet.js',
      'css/my-tezos*',
      'tests/lib/my-tezos-layout-smoke.mjs',
      'tests/lib/my-tezos-layout-states-smoke.mjs'
    ],
    tags: ['my-tezos'],
    risk: 'high'
  },
  {
    suites: /^(network-health(?:-inspector-refresh)?|my-tezos-block-monitor|quiet-refresh)$/,
    files: [
      'js/features/network-health.js',
      'js/core/octez-versions.js',
      'js/features/decentralization-strip.js',
      'js/core/public-endpoints.mjs',
      'data/public-endpoints.json',
      'scripts/refresh-public-endpoints.mjs',
      'tests/public-endpoints-check.mjs',
      'js/core/block-story.mjs',
      'tests/live-head-readability-smoke.mjs',
      'tests/live-head-depth-smoke.mjs',
      'tests/lib/network-health-harness-check.mjs',
      'css/network-health*'
    ],
    tags: ['live-data', 'network-health'],
    risk: 'high'
  },
  {
    suites: /^(governance-lb-|hash-modal-cleanup|baker-directory|baker-wallet-actions)/,
    files: [
      'js/features/governance*',
      'js/core/proposal-race.mjs',
      'js/core/governance-record.mjs',
      'js/core/governance-careers.js',
      'css/governance-proposals*',
      'tests/lib/l1-proposals-smoke.mjs',
      'tests/lib/l1-history-smoke.mjs',
      'js/features/etherlink-governance.js',
      'js/features/liquidity-baking.js',
      'js/features/tz4-adoption.js',
      'js/features/chamber.js',
      'data/governance-*'
    ],
    tags: ['governance', 'live-data'],
    risk: 'high'
  },
  {
    suites: /^(live-pulse-|release-radar-pulse|hero-command-bar-desktop|cycle-milestone)/,
    files: [
      'js/features/daily-briefing.js',
      'js/core/objkt-sales.mjs',
      'js/ui/pulse-ticker.js',
      'js/core/pulse-history*',
      'js/core/release-radar.mjs',
      'js/features/milestone-*',
      'css/live-pulse*'
    ],
    tags: ['live-pulse', 'live-data'],
    risk: 'high'
  },
  {
    suites: /^(hero-command-bar-|route-search-state|home-layout|first-visit-tour|handoff-question-field)$/,
    files: [
      'js/features/search.js',
      'js/core/search-*',
      'js/ui/home-layout.js',
      'js/features/tooltip-tour.js',
      'css/hero-search*',
      'css/shell-extras*'
    ],
    tags: ['shell', 'navigation']
  },
  {
    suites: /^(themes|theme-effects-lazy|valley-theme|valley-winter|live-number-motion|visit-signal-bloom)$/,
    files: [
      'js/ui/theme.js',
      'js/ui/chamber-theme-effects.js',
      'js/core/theme-preload.js',
      'js/effects/*',
      'tests/lib/theme-effects-lazy-smoke.mjs',
      'tests/theme-effects-loader-check.mjs',
      'css/themes/*',
      'css/valley*'
    ],
    tags: ['themes', 'motion'],
    risk: 'high'
  },
  {
    suites: /^price-replay$/,
    files: [
      'js/features/price.js', 'js/features/price-intelligence.js', 'js/features/price-cycle.mjs',
      'js/features/price-replay.js', 'js/features/price-replay-model.mjs', 'css/price-watch*',
      'assets/price-horizon.svg', 'data/capital-entry-summary.json', 'tests/price-replay-smoke.mjs',
      'tests/price-cycle-check.mjs', 'tests/price-replay-model-check.mjs'
    ],
    tags: ['live-data', 'quiet-refresh', 'responsive', 'accessibility'],
    risk: 'normal'
  },
  {
    suites: /^(capital-chamber|launcher-projections)$/,
    files: ['js/features/capital-chamber.js', 'css/capital*', 'data/capital-*'],
    tags: ['chamber', 'capital']
  },
  {
    suites: /^(minerals-chamber|launcher-projections)$/,
    files: ['js/features/minerals-chamber.js', 'css/minerals*', 'data/minerals-*'],
    tags: ['chamber', 'minerals']
  },
  {
    suites: /^(uranium-chamber|launcher-projections)$/,
    files: ['js/features/uranium-chamber.js', 'css/uranium*', 'data/uranium-*'],
    tags: ['chamber', 'uranium']
  },
  {
    suites: /^(metals-chamber|launcher-projections)$/,
    files: ['js/features/metals-chamber.js', 'css/metals*', 'data/metals-*'],
    tags: ['chamber', 'metals']
  },
  {
    suites: /^(ecosystem-activity|launcher-projections)$/,
    files: ['js/features/ecosystem-chamber.js', 'css/ecosystem*', 'data/ecosystem-*'],
    tags: ['chamber', 'ecosystem']
  },
  {
    suites: /^staking-chamber$/,
    files: ['js/features/staking-chamber.js', 'css/staking*'],
    tags: ['chamber', 'staking'],
    risk: 'high'
  },
  {
    suites: /^(whale-watch-chamber|feature-workflows-desktop)$/,
    files: ['js/features/whale*', 'js/features/sleeping-giants.js', 'data/whale-watch.json', 'css/whale*'],
    tags: ['chamber', 'whales'],
    risk: 'high'
  },
  {
    suites: /^(maxis|launcher-projections|maxis-domain-passport)$/,
    files: ['js/features/maxis.js', 'css/maxis*', 'data/maxis*', 'data/maxis/**'],
    tags: ['chamber', 'maxis'],
    risk: 'high'
  },
  {
    suites: /^tezoscrp$/,
    files: ['js/features/tezoscrp.js', 'css/tezoscrp*', 'data/tezoscrp-*'],
    tags: ['chamber', 'tezoscrp']
  },
  {
    suites: /^ledger-flow$/,
    files: ['js/features/ledger-flow.js', 'css/ledger-flow*'],
    tags: ['chamber', 'ledger-flow'],
    risk: 'high'
  },
  {
    suites: /^cycle-history-chamber$/,
    files: ['js/features/history.js', 'css/history*'],
    tags: ['chamber', 'history']
  },
  {
    suites: /^(tezos-domains|my-tezos-subdomain-input)$/,
    files: ['js/core/tezos-domains.js', 'js/features/tezos-domains.js', 'css/tezos-domains*'],
    tags: ['domains']
  },
  {
    suites: /^(route-formatting|standalone-links)$/,
    files: ['landing.html', '**/*.html', 'css/landing*', 'js/landing/*'],
    tags: ['routes']
  },
  {
    suites: /^app-shell$/,
    files: ['version.json', 'site.webmanifest', 'offline.html', 'robots.txt', 'sitemap.xml', '.well-known/*'],
    tags: ['shell']
  },
  {
    suites: /^octez-connect-sdk-loader$/,
    files: ['package.json', 'package-lock.json'],
    tags: ['live-canary'],
    risk: 'high'
  },
  {
    suites: /^kraken-websocket-canary$/,
    files: ['js/features/uranium-chamber.js'],
    tags: ['live-canary', 'uranium'],
    risk: 'high'
  }
];

export const GLOBAL_SMOKE_PATTERNS = [
  '.github/workflows/ci.yml',
  'index.html',
  'package.json',
  'package-lock.json',
  'sw.js',
  'tests/smoke.mjs',
  'tests/lib/smoke-*',
  'tests/lib/test-source.mjs',
  'scripts/serve.py',
  'tests/fixtures/smoke-*',
  'js/core/app.js',
  'js/core/chamber-features.mjs',
  'js/core/api.js',
  'js/core/config.js',
  'js/core/quiet-refresh.js',
  'js/core/utils.js',
  'css/styles.css',
  'css/styles.min.css'
];

export const NO_BROWSER_IMPACT_PATTERNS = [
  'AGENTS.md',
  'README.md',
  'LICENSE',
  'NOTICE',
  'docs/**',
  '*.md',
  // The governance RSS feed is linked, never rendered; its generator validates it.
  'feed.xml'
];

// The only browser suites that can block a deploy. Each one covers something a
// visitor would notice at once: Home, navigation, opening rooms, My Tezos,
// wallet actions, sharing and updates. Everything else runs in the nightly
// full catalog, which reports to one issue. Add a suite here only when a break
// is worth stopping a release for, and never one that depends on live data,
// runner speed or an exact file count.
export const CORE_SMOKE_SUITES = Object.freeze([
  'app-shell',
  'dashboard-desktop',
  'dashboard-mobile',
  'first-visit-tour',
  'route-search-state',
  'route-formatting',
  'standalone-links',
  'overlay-stack',
  'breakpoint-accessibility',
  'lazy-chamber-loading',
  'launcher-projections',
  'standalone-chamber-lifecycle',
  'chamber-geometry',
  'lazy-drawer-charts',
  'feature-workflows-desktop',
  'feature-workflows-mobile',
  'quiet-refresh',
  'release-update',
  'my-tezos-layout',
  'my-tezos-portfolio',
  'my-tezos-wallet-connect',
  'baker-wallet-actions',
  'octez-connect-sdk-loader',
  'staking-chamber',
  'governance-lb-quiet',
  'capital-chamber',
  'share-actions'
]);

const RISK_WEIGHT = { low: 0, normal: 1, high: 2 };

export function metadataForSmokeSuite(name) {
  const matching = RULES.filter((rule) => rule.suites.test(name));
  const files = [...new Set(matching.flatMap((rule) => rule.files || []))];
  const tags = [...new Set(['browser', ...matching.flatMap((rule) => rule.tags || [])])];
  const risk = matching.reduce((current, rule) => (
    (RISK_WEIGHT[rule.risk || 'normal'] || 0) > (RISK_WEIGHT[current] || 0)
      ? rule.risk
      : current
  ), 'normal');
  return { core: CORE_SMOKE_SUITES.includes(name), files, risk, tags };
}
