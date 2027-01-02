# tezos.systems Agent Map

This file is the durable handoff for future Codex agents working on
`tezos.systems`. It summarizes verified repo knowledge, local conventions, and
the highest-risk gotchas.

## Identity

- Repo: `/Users/primate/Code/tezos.systems`
- Live site: `https://tezos.systems/`
- Remote: `git@github.com:Primate411/tezos.systems.git`
- Branch: `main`
- Hosting: GitHub Pages with custom domain from `CNAME`
- License: Mozilla Public License 2.0 (`MPL-2.0`); preserve `LICENSE` and
  `NOTICE` when distributing covered source.
- Stack: static client-side dashboard, vanilla HTML/CSS/JavaScript, ES modules,
  no framework, no bundler
- Runtime is framework-free, but the repo has tooling dependencies such as
  Playwright and Knip in `package.json`.

## Local Development and Deploy

- Local dev server: `npm run serve`; LAN preview: `npm run serve -- 9998 --bind 0.0.0.0`
- Deploy: push to `main`
- After any served JS/CSS change run `npm run release:stamp`. It raises the shared
  release number everywhere when the code changed, writes the import map that
  gives every module that number, and regenerates the room pages. Never bump
  stamps by hand; the static gate runs `npm run check:release-stamp`.
  Modules keep importing each other by plain path. Without the map, a returning
  visitor could get a new module beside an old copy of its helper, and the room
  would not open. GitHub's CDN ignores `?v=`, so it can briefly answer a new
  number with old bytes: `sw.js` rechecks stored files until 20 minutes after an
  install, and `js/core/release-guard.js` reloads a mixed page once a minute at
  most. Guarded by the `release-mix` smoke.
- Generated distribution surfaces can be refreshed together with
  `npm run refresh:generated`. The pre-commit hook runs the same orchestrator in
  commit mode, stages generated governance/feed and root OG output, and refreshes
  other generated outputs when their source files are already staged. The
  milestone catalog is checked on the same path but regenerates only after 14
  days or 100 commits; `npm run refresh:milestones` forces it manually.
- Scheduled dynamic data uses `scripts/refresh-scheduled-data.mjs`, not the
  manual/pre-commit distribution orchestrator. It runs declared source-family
  lanes in an isolated temporary Git worktree, restores a failed lane to its
  exact last-good files, continues unrelated lanes, and publishes successful
  lanes. A failed source leaves a warning and a machine-readable report, not a
  red Action; the freshness audit opens one issue if published data goes stale.
  Fatal, incomplete or refused refreshes stay red.
- `scripts/publish-scheduled-data.mjs` publishes scheduled data in a separate
  worktree. A moving `main` triggers fresh collection and full static validation
  against its new tree, with three bounded publication attempts. If new data
  fails the static gate, it proves `main` passes alone, then withholds only the
  failing family; families sharing a preview move together. Never replace
  this with forced pushes or an unchecked generated-data rebase. Keep each
  publication attempt and the terminal lane report in the uploaded artifact.
- `.github/workflows/audit-generated-freshness.yml` is a separate read-only
  six-hour alarm. It enforces an 18-hour generated-data ceiling, the completed
  Monday-to-Monday Ecosystem rollover after an 18-hour grace period, and the
  native Release Radar, comparison, milestone, TezosCRP, and Supabase clocks.
  The chamber-history workflow also calls this reusable audit directly after
  both collectors finish, including recovery dispatches and collection failures.
  Do not rely on a downstream workflow_run to confirm recovery. Keep its shared
  job-level concurrency non-cancelling so an audit cannot cancel its caller;
  only both successful freshness checks may close an incident. GitHub schedule
  delays remain an external capture dependency.
- `index.html` currently serves `css/styles.min.css`, not `css/styles.css`.
  Edit `styles.css` first, then regenerate/minify `styles.min.css`.
- Playwright callers should use `scripts/lib/playwright-browser.cjs`. It tries
  bundled Chromium first, falls back to system Chrome/Chromium, and honors
  `BROWSER_EXECUTABLE_PATH`; do not copy browser-candidate lists into new
  scripts. GitHub workflows must resolve the installed package version through
  `scripts/resolve-playwright-version.mjs` and use its matching official browser
  container image. Keep browser libraries and fonts preinstalled; do not restore
  per-job apt installs or nested shell quoting for version resolution.
- `tests/smoke.mjs` supports deterministic runtime-balanced `--shard
  index/total` selection from `tests/fixtures/smoke-suite-costs.json`,
  `--continue-on-failure`, diagnostic fresh-browser assertion retries, typed
  pre-test infrastructure retries, isolated suites, repeat runs, hermetic
  external I/O, affected-file ownership, and trace/result artifacts. Only the 27
  suites in `CORE_SMOKE_SUITES` (`tests/lib/smoke-metadata.mjs`) can block a
  deploy. CI runs them on every push in two fail-independent shards, retries a
  failure once, and blocks only when a suite fails twice. The full catalog runs
  nightly in four shards with one retry; that workflow stays green and
  `.github/scripts/report-nightly-tests.js` keeps one issue for suites that
  failed twice, or that needed a retry on three of the last fourteen nights: fix
  or delete those. Live-upstream suites need two bad nights in a row.
  New suites are nightly by default. A blocking check must not depend on live
  data, data age, runner speed, waits of a few seconds, or an exact file or script count.
  Before pushing a change to a room, HEN, ctez, widgets or a theme, run its own
  suites with `--only` or `npm run test:affected`; the core set may not cover it.
  Initial-load `jsonDecodedBytes` only warns; code budgets stay strict.
  Direct waits of at least one second require a named receipt in
  `tests/fixtures/smoke-intentional-waits.json`. Keep
  animation readiness scoped and bounded through `tests/lib/smoke-animation-ready.mjs`;
  never await every page animation's completion. Each browser suite attempt has
  a ten-minute deadline and retains a red result plus diagnostics on timeout.
  Keep
  the Octez.Connect SDK and Kraken ticker subscription in the separate nightly
  live-upstream canary; normal CI uses pinned hermetic fixtures for both. Keep
  `tests/smoke-harness-check.mjs` in the static gate when changing runner
  semantics. `npm test` uses the same profile through `test:smoke:ci` and its
  `--gate` selection. Keep the local and hosted release selections aligned.
- `README.md` contains some stale guidance. Verify against code before relying
  on README claims.

## Reuse First

Before you build any feature, component, helper, style or data fetch, search the
repo for one that already does the job, then use it or extend it. Write new code
only when nothing fits, and say in the commit message what you looked at and why
it did not fit. Search by behavior as well as by name (`grep -rn` across `js/`,
`css/`, `scripts/` and `tests/`): the same job often has a different name.

Near-identical code is not proof of waste. Some copies exist because one theme,
page or source behaves differently. Before merging two, read `git log -L` or
`git blame` and every caller, compare their output on missing, zero, negative and
malformed input, and keep them apart when the difference is deliberate. Leave a
one-line comment saying why.

Shared building blocks, by job. Paths are checked by `checkReuseMap` in
`tests/static/repository.mjs`; update this map when you move or add one.

- **Read public APIs:** `js/core/api.js` (`fetchWithRetry` shares in-flight reads,
  retries and deadlines), `js/core/tezos-rpc.mjs` (RPC failover),
  `js/core/tzkt-throttle.js` (installed on `fetch`; paces every TzKT read),
  `js/core/request-policy.mjs`, and `js/core/my-tezos-request-broker.mjs` for
  account-sized work. Endpoints live in `js/core/config.js`.
- **Read our own data files:** `js/core/data-assets.js` (one promise per file),
  `js/core/generated-snapshot.js` (compressed snapshots),
  `js/core/chamber-snapshot-cache.js` (last good copy per room), and
  `js/core/pulse-history.mjs` (Supabase history).
- **Governance history:** `js/core/governance-record.mjs` (outcomes, turnout, usual
  record) and `js/core/governance-careers.js` (checks the two voting-record files).
- **Names and addresses:** `js/core/tezos-domains.js` (`.tez` lookups both ways),
  `js/core/wallet.js`, `js/core/my-tezos-entries.mjs` (saved accounts).
- **Format and escape:** `js/core/utils.js`. Use `escapeHtml` on anything remote,
  and `csvText` with `downloadFile` for every export.
- **Live updates:** `js/core/quiet-refresh.js` and `js/core/chamber-polling.js`.
  See the Quiet Live Refresh Contract below.
- **Cards and rooms:** `js/ui/chamber-header.js`, `js/ui/chamber-reading.js`
  (clocks, verdicts, guides), `js/ui/chamber-frame.js` (measured placeholders),
  `js/ui/text-loading.js` (pending text), `js/ui/chamber-accessibility.js`,
  `js/ui/overlay-stack.js` (dialogs, focus, scroll lock),
  `js/ui/chamber-styles.js` (load a room stylesheet), and
  `js/ui/animations.js` (stat cards). Shared classes are in
  `css/shell-extras.css`.
- **Charts and motion:** `js/ui/chart-loader.js` (Chart.js on demand),
  `js/effects/data-magic.js` (live-number motion), `js/ui/gauge.js`.
- **Share cards:** `js/ui/share.js` is the light entry; it loads
  `js/ui/share-renderer.js` only when someone shares. Never import the renderer
  directly or start a second capture path.
- **Theme tokens:** `css/styles.css` and `css/themes/*.css` own the variables;
  scripts read those variables, or key a canvas palette by `getPaletteTheme()`
  from `js/ui/theme.js`. Never hard-code a theme's color in a feature.
- **Links and pages:** `js/core/site-map.js` and `js/core/chamber-features.mjs`.
- **Tests:** `tests/smoke.mjs` with the helpers in `tests/lib/` (hermetic
  fixtures, `smoke-animation-ready.mjs`, `smoke-click-ready.mjs`,
  `text-contrast.mjs`, `browser-source-vm.mjs`), and `tests/static/` for
  contracts. Scripts open a browser through `scripts/lib/playwright-browser.cjs`.

## Core Files

- `index.html`: main SPA shell, CSP, SEO/schema, dashboard DOM, modals, drawers,
  script loading, Chart.js CDN imports.
- `css/styles.css`: source styles and theme rules.
- `css/styles.min.css`: served stylesheet.
- `css/network-health.css`: lazy Network Health Consensus Lens and Nakamoto panel styles.
- `css/minerals-chamber.css`: lazy Critical Minerals atlas, supply, market, and proofbook styles.
- `css/tezoscrp.css`: lazy TezosCRP Recognition Hall styles.
- `css/hen-mode.css`: shared HEN tokens, gifts, corner controls, and price-bar styles.
- `css/hen-feed.css`: HEN feed/overlay styles, loaded on intent before activation.
- `css/landing.css`: landing and SEO page styles.
- `css/site-map.css`: shared complete-map, standalone circulation, and chamber
  wayfinder styles.
- `js/core/app.js`: app orchestrator, DOM wiring, modals, refresh loop, feature
  initialization, service worker registration, deep links.
- `js/core/api.js`: Tezos data fetching, RPC/TzKT/Supabase calls, deduping,
  caching helpers, stats assembly.
- `js/core/config.js`: endpoints, refresh intervals, constants, Supabase anon
  config, chain comparison data.
- `js/core/storage.js`: localStorage/sessionStorage wrappers.
- `js/core/chain-continuity.js`: explicit dashboard continuity observations shared
  with Network Health. A null snapshot leaves standalone Health responsible for
  its own sources; never restore hidden DOM nodes as the ownership interface.
- `js/core/release-radar.mjs`: validated, expiring Release Radar receipt schema
  and Live Pulse signal builder. The browser renders reviewed evidence; it does
  not infer release readiness from repository activity. Keep
  `data/release-radar.json` compact and within its tested 20 KiB startup allowance;
  unchanged re-reviews update evidence clocks, while material release changes
  append history. Preserve prior corrections and source receipts.
- `js/core/site-map.js`: canonical destination, search, sitemap/crawl, nested
  view, alias, and semantic-relations graph used by the command bar, dashboard
  map, standalone pages, XML sitemap, share/copy routes, and journey
  recommendations. Add new first-party wares here instead of creating another
  hard-coded navigation catalog.
- `js/core/tezos-domains.js`: shared multi-label `.tez` validation and forward
  resolution with address-first, owner-fallback semantics.
- `js/core/etherlink-governance-contracts.mjs`: shared reviewed FAST, SLOW, and
  Sequencer mainnet lineage plus current-address/config classification used by
  both the live L2 Chamber and generated L2 Governance Maxi careers. Do not
  revert to creator-only discovery; the corrected current Sequencer deployment
  has a different origin. The current set must match the governance addresses in
  the Etherlink kernel and `governance.etherlink.com/api/<track>/currentPeriod`;
  the L2 Governance refresh stops when the official service names another one.
- `js/core/utils.js`: formatters, debounce/throttle, sanitization helpers.
- `js/ui/pulse-ticker.js`: Live Pulse ticker presentation, phase-preserving CSS
  drift, pause/hold interaction, detail shelf, and reduced-motion fallback.
- `sw.js`: bounded shell/runtime caching and explicit offline navigation. Cross-
  origin API responses are never cached or replayed as current data.
- `version.json`: build metadata.
- `LICENSE`: unmodified Mozilla Public License 2.0 terms.
- `NOTICE`: Tezos Systems / Primate attribution, covered-work scope, and
  third-party/trademark boundary.
- `data/*.json`: protocol history, governance refresh artifacts, protocol
  debates, and tweet/share templates.
- `widgets/*.html`: standalone embeddable widgets.

## Data Sources

- TzKT: `https://api.tzkt.io/v1`
  - Ecosystem Activity exhaustively pages the aliased smart-contract and asset
    catalogs, resolves its disclosed Tezos app families server-side, freezes
    the resolved addresses, and reconstructs applied top-level transaction
    senders into Monday-to-Monday UTC aggregates.
- Etherlink Blockscout: `https://explorer.etherlink.com/api`
  - Ecosystem Activity reconstructs successful inbound transactions for
    reviewed Etherlink contracts; raw wallet cohorts remain generator-only.
    The reviewed exchange slice follows Etherlink's official directory and
    freezes first-party Curve, Hanji, Oku, and IguanaDEX deployment receipts.
  - Critical Minerals retains only bounded xCo, xNi, and RARE token metadata,
    counters, holder-address/latest-transfer pages, and verified proxy lineage;
    addresses are not people and chain state is not backing or market evidence.
- Tez Capital RPC: `https://eu.rpc.tez.capital` and `https://us.rpc.tez.capital`
  - `js/core/tezos-rpc.mjs` pools browser reads with bounded failover and a
    failure cooldown. GET/HEAD and the read-only `run_script_view` POST are
    eligible; wallet writes must never be balanced or replayed.
  - Both public nodes reported rolling history on 2026-09-20. Verify archive
    history and baking-power helper access before moving historical/Nakamoto
    reads from their existing providers; current-head success is insufficient.
- Official Octez mainnet RPC: `https://tezos-mainnet.octez.io`
  - L2 Governance reads only the current voting state on dormant tracks, with
    the configured TzKT archive RPC as fallback. Validate the returned period
    and remaining blocks against TzKT before using a head view. Delay the track
    on a mismatch. An old storage ballot belongs to its own period.
  - current-cycle baking-power distribution for live one-third and two-thirds
    address-level Nakamoto coefficients
- Teztale: `https://teztale-server-mainnet-ro-prd.octez.tech`
  - used as an extra Network Health consensus lens for quorum timing,
    validation/application delay, source count, and operations-report context
  - Teztale is by Nomadic Labs; keep visible credit when surfacing its data
- CoinGecko: XTZ price data
- Federal Register 90 FR 50494
  - canonical final 2025 U.S. critical-minerals list of 60 entries, read on each
    refresh from the official Federal Register API; membership is taxonomy, not proof of a price, reserve, chain asset, or investable product
- U.S. Geological Survey Mineral Commodity Summaries 2026 and data release
  DOI `10.5066/P1WKQ63T`
  - form-specific 2021–2025 supply, import-reliance, annual-price, and world-
    production receipts; preserve exact units, periods, raw qualifiers/codes,
    group context, and unavailable values rather than coercing point estimates
- World Bank Commodity Price Data (Pink Sheet) monthly workbook
  - bounded Critical Minerals history for its exact ten matching products;
    preserve product forms and units, and never substitute thermal coal for
    metallurgical coal
- IMF Primary Commodity Price System, through the public SDMX data service at
  `https://api.imf.org` (dataflow `IMF.RES/PCPS`)
  - The spreadsheet download refuses automated clients. The service starts in
    1992, so earlier months keep the values already committed from the workbook;
    `joinImfHistory` fails closed when the overlap stops matching.
  - canonical comparable Precious Metals history for gold, silver, platinum,
    and palladium is completed-month USD per troy ounce, never a live close
- Gold API public price endpoints
  - generator-only indicative-current observations for gold, silver, platinum,
    and palladium; upstream inputs and weighting are undisclosed, so never call
    these a benchmark, official fixing, dealer quote, or executable price
- U.S. Geological Survey precious-metals publications
  - eight-metal taxonomy plus source-bounded annual specialist PGM context;
    grouped observations stay grouped and missing osmium pricing stays missing
- VNX and Metals.io documentation
  - issuer terms, operational notices, and dated VNXAU procedure receipts plus
    xCo, xNi, and RARE product statements and issuer-described RARE composition
    are attributed claims, not independent proof of backing, custody, commodity
    entitlement, liquidity, reserves, redemption, or execution
  - both sites refuse automated requests: never fetch them. Their sources carry
    status `retired`, keep the last reviewed text and say when it was last read
- Tezos Domains GraphQL: reverse/domain lookups
- OBJKT GraphQL: NFT/profile mode
- Supabase REST: historical snapshots using a public anon key from
  `js/core/config.js`
- Tezos Commons: `https://tezoscommons.org/rewards/` for current TezosCRP
  category definitions/icons and `https://medium.com/feed/tezoscommons` for
  official monthly winner announcements.

Treat the Supabase anon key as public client configuration, not as a secret.
If adding new network domains, update the CSP in `index.html` or fetches,
scripts, images, and frames can fail in-browser.

Licensing boundaries:

- Original source code and repository-authored documentation are covered by
  MPL-2.0 through the root `LICENSE` and `NOTICE`.
- The Tezos Network Statistics dataset schema advertises CC BY 4.0 only for
  original selection, arrangement, and commentary to the extent Primate
  owns those rights; underlying facts and third-party API data retain their
  source terms.
- Public identity: Tezos Systems is built by Primate, whose public contact is
  `primate@tez.capital`; Primate is the baker behind
  [Baking Benjamins](https://x.com/BakingBenjamins) and a co-founding member of
  Tez Capital. Represent Tez Capital as the affiliated brand and RPC
  infrastructure provider.
- Legal metadata: keep Primate as the repository's current copyright holder
  and site/schema creator, and as publisher where publisher metadata is present,
  unless ownership actually changes. Keep `Primate411` only in technical GitHub
  repository, API, issue, security, and source URLs while that remains the
  account name.
- The live footer and document metadata must retain public Source and MPL-2.0
  links when `index.html` or generated chamber shells are refreshed.

## Runtime Flow

- `app.js` initializes dashboard features with safe wrappers. Chamber modules
  load through `js/core/chamber-features.mjs` on launcher visibility or intent;
  standalone routes initialize their own room before handing off to the dashboard.
- Cached stats/protocols are loaded first, then background refresh updates live
  UI.
- My Tezos and its baker tools start with the dashboard only for a visitor with
  a saved address or a My Tezos link. For everyone else `startMyTezos()` in
  `app.js` loads them on hover, focus, opening, or the first My Tezos event, so
  every new entry into the room must go through `prepareMyTezos()`.
- Main refresh path updates hero stats, optional full stats, comparisons, cycle
  pulse, daily briefing, rewards tracker, price intelligence, baker features,
  leaderboard, and My Tezos state.
- Main dashboard cards are updated by DOM id. There is no app state framework.
- Service worker registration happens from `app.js`.
- Useful deep links include:
  - `#my-baker=...`
  - `#baker=...`
  - `#calculator`
  - `#compare`
  - `#leaderboard`
  - `#whales`
  - `#giants`
  - `#history`
  - `#theme=...`
  - `#section=...`
  - `#price`
  - `#minerals` (Critical Minerals Chamber; aliases `#critical-minerals` and
    `#strategic-minerals`; pretty route `/minerals/`)
  - `#metals` (Precious Metals Chamber; pretty route `/metals/`)
  - `#staking` (Staking Chamber; pretty route `/stake/`)

## Quiet Live Refresh Contract

This is the default contract for every new Chamber, dashboard card, feed,
drawer, carousel, and live-data feature. The reference experience is the
Network Health Chamber: **live data changes; the reader does not move**.

- After first render, timed/background updates must reconcile into the existing
  DOM through `js/core/quiet-refresh.js` (`quietlySyncHtml`,
  `quietlySyncElement`, or `quietlyMutate`) or an equivalently tested in-place
  updater. Do not use a timer to replace a whole live surface with `innerHTML`.
- Preserve the exact browsing state across every background update: window
  scroll, Chamber/drawer scroll, horizontal rail position, focused control,
  text selection, compatible DOM nodes, open tab/filter state, and retained
  canvas/chart instances. Chart data should update without animation where the
  library supports it.
- A background update must never reload or navigate the page, change the URL or
  hash, call `scrollTo`/`scrollIntoView`, move focus, auto-rotate a carousel,
  reset a scroller, or replay an entrance/pulse animation. Those behaviors are
  allowed only after a direct user action when they are part of that action.
  The Live Pulse ticker (`js/ui/pulse-ticker.js`) is the one surface with
  intended continuous motion. That motion is a property of the surface, not of
  a refresh: it pauses on hover, tap, focus, search, hidden tabs, and off-screen,
  it is disabled under `prefers-reduced-motion`, and a background refresh must
  restore its exact phase. Every other rule in this contract applies unchanged.
- Live feeds must compensate for prepends/appends so the visible content stays
  under the reader's eyes. Preserve vertical position by the scroll-height
  delta and preserve horizontal position by the scroll-width delta when items
  are inserted before the current view. Never pull the reader to the live edge.
- Gate network polling and DOM mutation so they run only while
  `document.visibilityState === 'visible'`, then perform one quiet catch-up
  when the tab becomes visible.
- On a refresh failure, keep the last-good rendered data and expose freshness or
  retry state without replacing the reading surface or causing an in-flow
  layout shift.
- Background reconciliation must suppress transitions and entrance animations
  while leaving settled content fully visible with `opacity: 1` and
  `transform: none`. Retaining `animation: none` must not strand an element in
  its hidden pre-animation state.
- Initial render and explicit user-triggered view changes may build a surface
  normally. The moment a feature begins polling, its subsequent renders must
  use the quiet-refresh contract.

Required regression coverage for every new live surface:

- Add or extend a static contract proving the timer is visibility-gated and the
  background path uses quiet reconciliation.
- Add a focused browser smoke that shortens/forces the refresh interval and
  asserts unchanged page and nested scroll, DOM identity, focus, selection, tab
  state, and settled animation state. Also assert that a reader scroll made
  immediately after reconciliation is not overwritten by a delayed restore.
- Run rendered desktop and mobile QA in a real browser. Test while scrolled
  inside the surface, not only at its top, and verify that a second/cached
  Chamber render remains visible and does not re-fade.
- Reuse the `quiet-refresh` smoke suite and Network Health implementation as the
  baseline. If a feature cannot use the shared helper, document the reason and
  provide equivalent preservation tests before considering it complete.

## Refresh and Cache Settings

Current verified intervals in `js/core/config.js`:

- Headline telemetry refresh: 15 minutes
- Full dashboard refresh: 2 hours
- Sparkline refresh: 10 minutes
- Price refresh: 30 minutes
- Memory cache TTL: 1 minute
- Storage cache TTL: 4 hours

Cache/build details to verify when relevant:

- Read the current cache stamp from `js/core/asset-version.js`; `sw.js`, root
  HTML, and generated route shells must agree with it. Do not copy a build
  number into this handoff where it will become stale.
- `version.json` contains the served build stamp.
- `git log -1 --oneline` shows the local current commit.

## Version and Footer Sanity Check

The footer marker at the bottom of `index.html` is intentionally faint but
visible. It is rendered by `js/core/app.js`.

It combines:

- served build metadata from `version.json`
- the exact latest `main` commit fetched from GitHub at runtime via
  `https://api.github.com/repos/Primate411/tezos.systems/commits/main`

Display shape:

- `build <build> · latest <github-main-sha> · stamp <version-json-sha> · <date>`

This split is deliberate. A committed file cannot reliably contain its own
final commit SHA because changing the file changes the commit hash. The exact
latest commit therefore comes from GitHub at runtime; the local committed JSON
remains the served build metadata.

`version.json` is pre-commit stamped, not post-commit stamped.

The stamp script is `scripts/stamp-version.sh`. It writes compact JSON to
`version.json`, then stages the file with `git add`.

Current script behavior:

- `build`: `git rev-list --count HEAD + 1`
- `commit`: `git rev-parse --short HEAD`
- `date`: `date -u +%Y-%m-%d`

Important model:

- During a pre-commit hook, `HEAD` is still the previous commit.
- The displayed commit hash is therefore intentionally one commit behind.
- The build number predicts the commit count after the commit being created.
- Treat `build` as the authoritative deployed-version handle.
- Treat `commit` as a breadcrumb to the parent/pre-commit `HEAD`, not the exact
  deployed commit.

Illustrative verified example from the first footer implementation commit:

- `version.json` says `{"build":336,"commit":"0848b45","date":"2026-05-01"}`.
- Local `HEAD` after that commit was `e94e7de`.
- `git rev-list --count HEAD` after that commit was `336`.
- This is consistent with version metadata stamped before commit `e94e7de`,
  when `HEAD` still pointed at `0848b45`.
- On the next normal commit from that state, the script would stamp build `337`
  and commit `e94e7de`.

Frontend rendering:

- `js/core/app.js` fetches `version.json` with `cache: 'no-store'`.
- It also fetches the latest GitHub `main` commit with `cache: 'no-store'`.
- `sw.js` treats `/version.json` as network-first so the footer sanity check is
  not quietly fed stale cache metadata.
- `sw.js` also uses network-first with cache fallback for same-origin shell
  assets. New workers wait for the visible Update action before taking control,
  preventing mixed HTML/module builds. Offline navigations deliberately render
  `offline.html`; cached assets are not presented as an offline live dashboard.
- Cross-origin API requests bypass Cache Storage; failed requests return an
  explicit unavailable response so stale telemetry cannot masquerade as live.

Hook installation caveat:

- The repo now contains a tracked `.githooks/pre-commit` wrapper that runs the
  README sync guard, refreshes commit-relevant generated surfaces through
  `scripts/refresh-generated-surfaces.mjs`, runs focused README contract checks,
  then runs `scripts/stamp-version.sh`.
- This checkout has `core.hooksPath` set to `.githooks`, so the hook is active
  locally.
- Git hooks are local and do not travel with the repo.
- New clones need `git config core.hooksPath .githooks` once, or README sync,
  governance refresh, and `version.json` stamping will not run automatically.
- `npm run install-hooks` runs that config command.

Stamping gotchas:

- `git commit --no-verify` skips local hooks and can deploy stale README,
  governance, or `version.json` metadata.
- `git commit --amend` can keep the same build number because commit count does
  not increase; the hash still points at the pre-amend `HEAD`.
- Rebases and cherry-picks can change the meaning of `build` because it is based
  on commit count. This is acceptable for a linear GitHub Pages flow, but muddy
  on messy branches.
- GitHub Pages serves committed files as-is. There is no current CI deploy step
  that rewrites `version.json` with the final `GITHUB_SHA`.
- Exact final commit hashes would require CI stamping with `GITHUB_SHA` and
  either committing generated changes back or deploying a generated artifact
  instead of raw repo contents.

## Feature Modules

- Governance: `js/features/governance.js`, `js/features/chamber.js`
- Governance turnout: `renderTally()` in `governance-proposals.js` is the one line under
  the answer in every vote stage. In a proposal round a baker's tez counts once however
  many proposals it backs, and the voting list, fixed for the period, is read once.
  `findMyBaker()` resolves the saved account, which is often a delegator's wallet, to its
  baker; never look that address up on a voting list directly. Early turnout is normally
  low, so name missing bakers without calling it a risk.
- Governance history: `js/core/governance-record.mjs` (DOM-free) owns how a stage or round
  ended and how often a baker votes. `js/features/governance-history.js` draws the list of
  rounds from `data/governance-votes.json`, with the live TzKT round over it. Any control
  with `stageAttributes()` opens that stage in the room, and `bakerLink()` opens a baker's
  record (`governance-baker.js`, which alone loads the 1.6 MB careers file). Read voters
  only when a stage opens, and never poll a closed one. Name past proposals with
  `proposalLabel()`: two in a round can share a protocol's hash prefix. Today's streak
  under an old vote needs `USUAL_TODAY` beside it. The careers file is hours behind, so
  an open vote it lacks reads "Open now", never as missed.
- Governance share cards: `js/features/governance-share.js` builds the Proposal,
  Cooldown and Adoption cards, loaded on the first Share click; live votes keep
  `liveVoteShare()` in `chamber.js`. A picture outlives its countdown, so always
  print the closing time in UTC. Cooldown leads to the Promotion vote and must
  never promise activation. The next period, or protocol, starts at
  `lastLevel + 1`. A closed period disables Share through `closeGovernanceShare()`.
- Governance beacon: `js/features/governance-alerts.js` lights `#governance-signal`
  beside the header protocol chip while an L1 or L2 vote is open, with details in
  a native popover. It is absolutely positioned and sheds words to fit measured
  space: a late vote must never move the page, so do not restore an in-flow bar.
  One batched TzKT storage read only flags a possibly live L2 track;
  `readLiveL2Proposals()` in the L2 Chamber verifies it. Each layer keeps its
  last-good reading when its source fails.
  At 800px and below it wears the chip's tile, and the chip glides aside with
  `translate` so the two centre as one pair; keep that shift out of layout.
  Keep "beacon" out of its ids and classes; HEN mode keeps nodes with that name
  visible as Beacon wallet UI.
- Tezos Maxis: `js/features/maxis.js`; source presentation lives in
  `css/maxis.css` rather than the main minified bundle. Maxis is the default
  canonical all-lane room and uses each crown's honest natural clock; Season is
  the separate protocol-bounded game, Passport combines career and season
  progress, and Champions is the finalized archive. Passport career reads one
  verified address shard from every manifest season; it must preserve repeated
  season-scoped badge receipts and keep historical shard failures local.
- Community Funding: `js/features/community-funding.js`; `/funding/` separates
  TezTree and TTCrowd campaigns (`?view=campaigns`, `?view=history`) from HackTez
  project support (`?view=support`, default). Fetch only the same-origin per-platform snapshots in
  the browser. `scripts/refresh-community-funding.mjs` validates full, bounded
  responses in three independent scheduled lanes; retain last-good bytes on failure.
  Closed flags/deadlines override TezTree's generic live status; keep exact mutez,
  missing amounts, and unknown status honest. HackTez must explicitly enable project
  tips; join counters only by exact member plus project slug, never member totals,
  and never combine assets. Preserve both collection and upstream clocks; stale
  after 18 hours. Browse without a wallet and support only on canonical source
  pages. The launcher reads only per-platform `-preview.json` projections (16 KiB
  each, three highlights), validated against its source in the same scheduled lane.
  It offers an open campaign from each platform alongside builder support, then
  fills spare slots; live projects precede work in progress with alphabetical ties.
  This is discovery, never an inferred popularity ranking.
  Preserve launcher geometry, source clocks, visibility gating, and quiet refresh.
  TTCrowd preserves USD/EUR/XTZ catalog valuations and contribution versus treasury
  accounting; closed, capped, paused and non-accepting states override active
  status, and deadlines are optional. Bound its complete public catalog and all
  campaign summaries in one independent lane.
  TezTree external-use expectations remain an undocumented dependency to
  confirm with Flex. Crosslinks belong in `site-map.js`, its relations and footer.
- TezosCRP: `js/features/tezoscrp.js`; this is a separate human-identity
  recognition archive, not a Maxis lane. Count official category listings and
  distinct recognized months separately, never infer missing per-person XTZ
  payouts, and retain an official Tezos Commons source on every award row.
- Cycle History Chamber: `js/features/history.js`; `/history/` exposes fifteen
  captured signals from five Supabase ledgers with 24h/7d/30d/all ranges,
  source-specific cadence and returned coverage. A failed range refresh must
  retain the complete last-good charts and route; a valid empty ledger is an
  empty range, not a source failure. Protocol Anthology remains a separate
  app-shell surface in `js/core/app.js`.
- Ecosystem Activity: `js/features/ecosystem-chamber.js`; `/ecosystem/` ranks
  reviewed Tezos L1 and Etherlink apps by distinct active wallet addresses in
  the last completed UTC week. Keep the current week explicitly partial and
  unranked, never infer cross-layer ownership, and load only
  `data/ecosystem-entry-summary.json` before the room opens.
- Baker tools: `leaderboard.js`, `my-baker.js`, `my-tezos.js`,
  `rewards-tracker.js`, `baker-report-card.js`. The report's attestation trend
  (`js/core/attestation-trend.mjs`) divides attested by attested plus missed slots,
  never by the protocol's estimate, keeps missing cycles as gaps, and rounds down. `leaderboard.js` also owns the
  `/leaderboard/` Baker Directory Chamber: Discover uses disclosed strict
  filters and lexicographic factual ordering, never a blended quality score.
- Rewards for taxes: `js/features/tax-rewards.js` with its pure arithmetic in
  `tax-rewards-model.mjs`, opened from My Tezos Transactions. Suggest payout
  senders but never tick one, keep the reasons visible instead of a score, leave
  a missing price blank, and never export a partial or failed read.
- Your Tezos 2026: `/2026/` with `js/features/year-card.js` and the DOM-free
  `year-card-model.mjs`. It reuses the tax readers, their payout-sender rules and the
  share window, counts a payout sender only once ticked, and draws no card from a failed
  rewards read. The address stays after `#` in the link. It always uses the Valley look.
- Market tools: `price.js`, `price-intelligence.js`, `calculator.js`,
  `comparison.js`
- Critical Minerals Chamber: `js/features/minerals-chamber.js`; `/minerals/`
  preserves the canonical final 2025 U.S. 60-item taxonomy, form-specific
  2021–2025 USGS observations, raw qualifiers, source-native units and clocks,
  group-only REE/PGM context, explicit gaps, and a bounded ten-product World
  Bank monthly market subset. Its Etherlink view keeps Metals.io-attributed xCo,
  xNi, and RARE product statements and RARE composition separate from bounded
  Blockscout token metadata, counters, holder-address, latest-transfer, and
  verified-proxy receipts. Do not infer backing, custody, entitlement, people,
  ownership, liquidity, price, reserves, redemption, or execution; do not fold
  xU3O8, VNXAU, commercial catalogs, token contracts, or thermal-coal prices into
  the taxonomy; provide no execution action; and do not infer element-level
  values from grouped observations.
- Precious Metals Chamber: `js/features/metals-chamber.js`; `/metals/` covers
  gold, silver, platinum, palladium, rhodium, ruthenium, iridium, and osmium.
  IMF gold/silver/platinum/palladium history is completed-month data; any
  separately sourced indicative current observation keeps its own clock and is
  not an executable spot quote or IMF close. Preserve source-native aggregation
  for USGS PGM data and render unavailable osmium pricing as unavailable, never
  zero. Keep VNXAU venue quotes, Tezos and Etherlink contract state, issuer
  terms, operational notices, and dated agreed-upon-procedures evidence
  independent. Never infer custody, ownership, liquidity, redemption,
  cross-chain backing, or execution from token activity or issuer material, and
  provide no buy/sell/swap/bridge/redeem action.
- Whale Watch Chamber: `js/features/whale-chamber.js`, with shared operation
  semantics in `whales.js` and local dormant-account monitoring in
  `sleeping-giants.js`. `/whales/` unifies the generated complete 24-hour
  transfer archive, bounded all-or-nothing live transaction/delegation/stake/
  unstake lanes, grouped flow stories, Deep Sleep, and receipt-to-receipt
  awakenings. TzKT aliases are source context, not inferred ownership; legacy
  `#giants` opens the Chamber's Deep Sleep view.
- Activity feeds: `moments.js`, `cycle-pulse.js`, `daily-briefing.js`
- Network Health: `js/features/network-health.js`; Home Live Head is the compact
  twin of the Chamber's Passing Blocks table. Its newest four desktop or three
  mobile rows always lead with level, round, previous-block delta, attested
  power/committee, horizontal health bar, age, and baker before optional
  catalog-backed contents. Keep the exact next round-zero baking right visibly
  non-guaranteed, keep unavailable supplemental receipts unknown instead of
  `Quiet`, and reserve `Quiet` for complete empty receipts. Give
  every activity category its own color-coded truncated pill. When a row's
  attested power is below 6,969 or its complete activity receipt is `Quiet`,
  render that block's own missed-attester pills, preferring `.tez` or TzKT
  aliases and otherwise truncating `tz1`–`tz4`; never collapse these into a
  global bottom sentence. Render every returned identity and let measured row
  width decide which pills fit; `+N bakers` is an actual overflow receipt, not a
  fixed display cap. Activity pills must also spend measured spare width rather
  than obey a fixed category cap: keep compact category/count text on constrained
  rows, progressively append available TzKT artwork titles, add transfer total
  then largest sender-to-recipient route, and add stake/unstake amounts on wider
  rows. Fit each richer pill independently and reset mobile rows to compact text.
  Treat an open block inspector as a reading lock: keep the exact keyed rows,
  ages, next-right clock, stall state, and visible receipt facts unchanged while
  newer polling results queue behind it. Hover/focus away, Escape, scroll, or a
  click outside must close the inspector and apply only the newest queued result
  as one motionless catch-up; never replace the row being read underneath it.
  Keep full unaliased producer addresses on wide rows and
  allow CSS ellipsis only when their own column is constrained; use the restrained
  JetBrains Mono identity face for aliases. Give every Quiet, gas, activity,
  and missed-attester pill the same stable opaque backing, inset edge, shadow,
  and blur while retaining its category or severity color so every pill remains
  legible on every theme. Put `Quiet` on
  line one immediately after missed power, never among line-two activity pills;
  on every non-quiet row, replace that same slot with a severity-colored `Gas N%`
  pill computed from exact outer plus internal pass-3 manager-operation milligas
  against the active `hard_gas_limit_per_block`. Keep unavailable gas unknown.
  Keep line-one order exact: power fraction, signed safety-margin rail, missed
  power, then `Quiet` or gas. The rail must exclude the two-thirds power every
  passing block needs and visualize only surplus above quorum, or a red deficit
  below it; never restore the white threshold marker or separate Safe/Strong/Risk
  pill, and keep the signed number high-contrast over every fill. First paint is
  opaque skeleton objects; a genuine new level softly fades
  and resolves while retained keyed rows glide together and the outgoing row
  dissolves. Do not stack the old translate-drop or mechanical level tick onto
  that motion. Keep block rows free of horizontal separator lines and
  use generous vertical spacing instead; suppress the
  inherited `lb-panel` top cap. At rest, Search is the card's full-bleed bottom
  edge, not an inset child box, aligns its input and visible usage help with the
  block level and baker column, keeps broad search examples visible, and houses
  Quick tour on its right edge. On focus, move that exact search node into the
  precreated full-visual-viewport Index Chamber: show all six starter actions
  synchronously without waiting for data, keep the field at the screen top and
  results in the remaining space, use opaque theme-aware surfaces without
  backdrop blur, and hide idle-only tour/HEN chips. Use the shared overlay stack
  for inert background, focus containment, Escape, and scroll locking; close
  before launching a nested overlay or route, then restore the exact opener,
  page scroll, and search node at the Live Head floor. Keep two starter columns
  through 320px and follow `visualViewport` while a mobile keyboard is present.
  Keep the complete
  hover/focus block inspector
  truthful: every displayed metric, category, and missed baker links to its TzKT
  receipt, relevant baker identities also link into My Tezos, and the inspector
  footer, row, and non-link inspector space open Network Health without stealing
  clicks from receipt links. Only a successfully confirmed head may start the
  18-second delayed and 24-second stalled clocks; render `CHAIN STALLED` as the
  large red hierarchy override, retain the last-good rows, latch the critical
  state through later source failures, and clear it only after a genuinely newer
  head. Background head and
  supplemental updates must keep keyed row DOM, search focus/selection, reader
  state, last-good data, the visibility gate, one motionless catch-up, reduced-
  motion behavior, first-fact reveal only once, and announcement-only-on-new-
  block behavior.
- Decentralization at a glance: `js/features/decentralization-strip.js`, inside Network
  Health with its own share card. It reuses the live Nakamoto and Octez readings; do not
  fetch them again. `js/core/public-endpoints.mjs` is the reviewed list of free public
  RPCs and indexers. Only the scheduled `public-endpoints` lane contacts them, so always
  print when it last checked. "Up" needs a current mainnet head, not just an HTTP reply.
  Baker counts are by address; keep that caveat on the strip and the card. Keep tz5
  adoption out until a mainnet protocol enables it.
- Staking Chamber: `js/features/staking-chamber.js`; `/stake/` combines strict
  applied explicit stake/unstake moves over 10,000 tez with the explanatory
  delegation/direct-staking guide. `/staking/` is a noindex compatibility
  redirect to `/stake/?view=guide`; do not restore it as a separate content page.
  Tools are entries in that file's `PANELS` list, each with its own `?view=`; their
  modules load when opened and render from state, so room refreshes keep them.
- Rewards check: `js/features/stake-check.js`, with every reason in the DOM-free
  `stake-check-model.mjs`. The first cause that stops rewards by itself wins. An
  incomplete read gives no reason, and an exchange match is only TzKT's label. The
  unstake timeline is the second tool in the same module. `bakerSwitchWarning` in
  `baker-capacity.mjs` is the one wording for the cost of changing baker.
- What would I earn: `js/features/stake-earn.js` with `stake-earn-model.mjs`. Delegation
  fees are not on chain, so delegated figures stay gross and labelled; never estimate a
  fee. Order is staked result, then room, and never a quality score.
- Proposal explainers: `js/core/proposal-explainers.mjs`, keyed by full hash and
  shown during the Proposal period and ballots. Write one from the authors' own text
  when a proposal appears, in plain words, with its criticism; never infer one. A
  draft standard is labelled as not a vote.
- Upgrade readiness: `js/features/upgrade-board.js`, with rules in the DOM-free
  `js/core/upgrade-readiness.mjs`. Add each new proposal's `octez` version to
  `js/core/proposal-race.mjs` from its authors' announcement; leave it out when
  unnamed. Only the Adoption period may alert delegators, and an unreported
  version is never called unready.
- OBJKT/HEN: `objkt.js`, `hen-mode.js`
- Extras: `streak.js`, `state-of-tezos.js`, `upgrade-effect.js`,
  `tooltip-tour.js`, `changelog.js`

## UI and Effects

- `js/ui/pulse-ticker.js`: continuously drifting Live Pulse bar, intent pause,
  two-step touch activation, source shelf, and quiet-refresh phase retention.
- Room layout, the same in every Chamber: one quiet name line from
  `renderChamberHeader()` (glyph, name, one small time, an optional Share); tabs
  if the room has views; then `renderChamberVerdict()`, the room's answer in at
  most about eight plain words, one sentence, and up to four large figures. One
  main view follows. Everything else goes below it in folded rows from
  `renderChamberDisclosure()` inside `.chamber-more-detail`.
  Before adding a fact, ask whether a visitor came for it: if not, fold it, and
  if it is already on the page, leave it out. A figure's explanation goes in
  `FIGURE_NOTES` (`js/ui/chamber-reading.js`), shown on hover, focus or tap; a detail
  that changes how the number reads stays visible. Lists open at about eight rows with
  `renderChamberRows()`, whose Show all choice survives a refresh. Methods,
  limits and sources belong in folds, never in the opening view, and an honesty
  note that changes how a figure reads stays beside that figure.
  Write for a visitor: sentence case, no slogans, breadcrumbs, refresh badges or
  internal words such as receipt, tape, lane or proofbook.
- The name line, side margins and the gap above the answer are the same in every
  room, through `--chamber-pad-top/right/left`; do not restyle them in a room. That
  gap holds the late-figures label, which must come and go without moving the page.
  A failed refresh keeps the last reading and only changes the small time to
  `Delayed, …`, through `markRoomDelayed()` or the room's own label. A room that
  never loaded says what did not load and offers Try again; never print an error
  message or HTTP code. Guarded by the `quiet-lead` smoke, which opens every room at
  1440, 390 and 320px. Checks that read folded detail call `openFolds()`.
- Shared parts are the `.room-*` classes, `.chamber-row`, `.chamber-more` and
  `.chamber-tabs` in the last sections of `css/shell-extras.css`; use them before
  writing a room style. Surfaces come from the theme (`--bg-primary`,
  `--bg-secondary`, `--glass-border`); a room's own colour is an accent only,
  through `--chamber-room-accent`. A phone tab row must fit beside the exit
  without scrolling, so keep tab names to a word or two. A chip whose wording
  changes passes `widest`. Chambers stay dark under the light Clean theme; do not
  add light Clean room surfaces.
- Dropdowns: the shared `select:not([multiple]):not([size])` rule in
  `css/shell-extras.css` owns the arrow. Chrome pins its native arrow against
  the border whatever the padding, so never restore `appearance`, a per-room
  chevron, trailing padding, or the `background` shorthand on a select; use
  `background-color` and leading padding. Light surfaces set
  `--select-chevron: var(--select-chevron-on-light)`. Guarded by the static
  dropdown contract and the `select-affordances` smoke.
- First paint: a room opens in its finished shape through
  `paintChamberFrame()` in `js/ui/chamber-frame.js` and the measured plans in
  `js/ui/chamber-plans/`. Never restore a spinner, a generic skeleton or a
  "Loading…" panel, and never hand-edit a plan: rerun
  `npm run refresh:chamber-plans -- <room>` after a layout change, a few rooms at
  a time because TzKT rate-limits. New `?view=` values belong in
  `chamber-plans/index.mjs`. L1 Governance has a plan per vote stage, chosen by
  `js/core/governance-stage.mjs` from the last-read stage or the generated
  `data/governance-stage.mjs`; both must stay synchronous. A waiting launcher card draws every tile it will
  finish with through `pendingText()`, whose filler must never read as an answer,
  and calls `settlePendingText()` when its first read fails. Reserved card heights
  live in `css/shell-extras.css`. A direct link's page already holds the room's
  window, built by `scripts/lib/standalone-first-paint.mjs` from the same plans:
  a new room needs an entry there, and `npm run routes:chambers` after any new
  measurement. Never put an opening message back in front of a room. Guarded by
  the static frame contract and the `chamber-geometry` smoke.
- Chamber finish: `css/shell-extras.css` gives every room its lit edge (shell
  `::after`), round glass exit (chrome on the exit's `::after`) and tone-carrying
  verdict pills, all derived from `--chamber-room-accent` and the
  shared good/watch/risk tokens. Keep room palettes local and change chrome
  there, not per room. Never reference an undefined `--font-*` token; it falls
  back to Courier. Guarded by the static Chamber finish contract and the
  `select-affordances` smoke. Its "bodies" section owns the frosted scrolled
  exit band, `align-items: start` for paired panel grids (never let a short
  panel stretch into a void), `.lb-panel` depth and the wayfinder cards. Room
  tables built on `.lb-table-row` must declare their desktop columns at higher
  specificity: the generic template is declared later in `styles.css`.
- `js/ui/theme.js`: theme registry, picker, first-visit landing redirect.
- `js/ui/wayfinder.js`: injects four semantic next steps into chamber overlays
  that do not already provide a native adjacent-room map. Keep contextual
  recommendations visible, but keep exhaustive directories behind an explicit
  disclosure on standalone/mobile surfaces.
- `js/ui/share.js`: html2canvas-powered branded 1200x630 captures, tweet
  picker, card/dashboard/protocol/history sharing.
- `js/ui/capture-support.js`: installed by `loadHtml2Canvas()` for every capture.
  Converts modern CSS colors html2canvas 1.4.1 cannot parse and drops shadows it
  paints as solid bands, and restores the stylesheet geometry of `::before` and
  `::after` and SVG sizes, which the library freezes at live-page pixels. Also
  finishes entrance animations, drops closed `<details>` content, and pins a
  multi-size photo to one file, because the library draws only the corner of a
  `srcset` photo above 1x. Check share images at 2x and 3x, never only 1x. All in the clone only. Never call html2canvas without it.
- Share text comes from `compactShareText()`, which skips `[data-text-pending]`:
  a card shared while loading must never print its filler as a figure.
- Share images are guarded by the real library in `share-actions` and the three
  `share-library-*` suites; every other suite stubs it. Chamber cards are fitted
  inside the clone by `fitChamberSharePanel()`; its scale must stay on the
  `.chamber-share-fit` wrapper because the library clips a scaled element at its
  unscaled size. Give share headings `!important` colors: Clean overrides `h1`.
- Clean is the one light theme and fills every `.stat-value` with dark ink through
  `-webkit-text-fill-color`. A card with a fixed dark well or a pale accent needs a
  Clean rule beside it; a card that stays dark in Clean needs `currentColor` on its
  headline. Guarded by the `card-contrast` smoke and the `share-library-*` suites.
- `js/ui/gauge.js`: Stake-O-Meter canvas gauge.
- `js/ui/title.js`: dynamic rotating page title.
- `js/effects/matrix-effects.js`: Matrix rain.
- `js/effects/bg-effects.js`: animated themed backgrounds.
- `js/effects/theme-loader.js`: early dashboard entrypoint for the shared
  `js/ui/chamber-theme-effects.js` loader. Keep initialization idempotent across
  standalone-to-home handoff; load Matrix/grouped painters only on theme demand,
  and retry failed imports only on a later theme or motion-preference event.
- `js/effects/valley-loader.js`: race-guarded lazy loader for the Valley
  painterly background in `js/effects/valley-effects.js`. Keep its early root
  subscription so it remembers statistics published before Valley is selected.
- `js/effects/valley-winter.js` and `css/valley-winter.css`: the Valley's Snowy
  Wonderland, December 1 through January 7 in visitor-local time every year.
  `js/core/theme-preload.js` is the only owner of that calendar; everything else
  reads `body[data-valley-season]`. Keep both files unrequested out of season
  and keep every winter rule behind both attributes. The stylesheet
  owns the landscape as flat vector art in `--valley-*` variables; the canvas adds
  only stars, moon and snow at the screen's own resolution. Keep both hard-edged:
  no blur, glow, haze or translucent panel. Scenery stays at the edges and home
  rows, cards and footer stay solid, so nothing shows behind text or controls; the
  one tableau sits below the footer's last line. The painter shares the meadow's
  lifecycle and data mapping, not its landforms.
  JavaScript colour maps use `getPaletteTheme()`, which returns `valley-winter`
  in season. Preview with `?season=winter|meadow|auto`. The hermetic smoke
  harness pins the meadow so no result depends on the date; `valley-winter`
  and `tests/valley-season-check.mjs` cover the season itself. The root social
  card deliberately stays the meadow.
- `js/effects/arcade-effects.js`, `audio.js`, `vibes.js`: playful effects.

Verified theme list in `theme.js`:

- `aurora`
- `matrix`
- `hen`
- `default`
- `void`
- `ember`
- `signal`
- `nerv`
- `clean`
- `dark`
- `bubblegum`
- `abyss`
- `moss`
- `valley`
- `warzone`

Theme support is scattered. When changing themes, check `theme.js`, CSS
variables/overrides, `share.js`, `gauge.js`, `history.js`, `bg-effects.js`, and
inline modal styles in `app.js`.

Some theme-aware modules do not fully cover newer themes. In particular,
`gauge.js`, `history.js`, `share.js`, and some `app.js` protocol modal styles
fall back for themes such as `nerv`, `abyss`, `moss`, and `warzone`.

## Data Files

- `data/protocol-data.json`: protocol timeline from Athens through Ushuaia.
- `data/protocol-debates.json`: debate and rejection narratives.
- `data/governance-votes.json`: generated TzKT voting epochs plus
  Exploration/Promotion vote rows, including failed windows.
- `data/governance-refresh-report.json`: generated stale-data audit with live
  current protocol/period, lore coverage, active proposal watch notes, and
  blocker/warning status.
- `data/whale-watch.json`: generated complete TzKT large-account and exact
  trailing-24-hour applied-transfer snapshot. It keeps operation ids distinct
  from group hashes, last-activity timestamps distinct from block levels, and
  awakening moved amounts limited to applied transfers or actual processed
  stake/unstake amounts. Coverage and receipt semantics are validated offline.
- `data/ecosystem-apps.json`: reviewed L1/L2 app identity, start, contract
  discovery, and proof manifest. TzKT names few new contracts, so an alias family
  may also list `addresses`, and `creators` adds every contract a factory deploys
  (Aleatory pieces, Objkt galleries). Take addresses from the app's own code,
  contract metadata or Objkt's `marketplace_contract` API. Leave out tokens people
  only move or approve: selling an old piece elsewhere is not using the app.
  After a Tezos-only change run `npm run refresh:ecosystem -- --backfill-tezos`,
  which rebuilds Tezos history and keeps the published Etherlink numbers.
- `data/ecosystem-stats.json`: generated complete weekly app and ecosystem
  aggregates, completed-week rankings, partial current-week pulse, frozen
  contract receipts, and stable content hash. Raw wallet sets are never
  published.
- `data/ecosystem-entry-summary.json`: compact integrity-checked launcher
  projection generated from the complete Ecosystem artifact.
- `data/minerals-snapshot.json`: generated canonical 60-item Critical Minerals
  atlas, form-specific USGS supply and annual-price receipts, bounded World Bank
  monthly market history, separate xCo/xNi/RARE product and chain receipts,
  explicit gaps, and stable content/source hashes.
- `data/minerals-entry-summary.json`: compact integrity-checked Critical
  Minerals launcher projection. The complete source and methodology ledger
  loads only after the room opens.
- `data/metals-snapshot.json`: generated eight-metal market, annual-context,
  and VNXAU receipt ledger. It keeps completed-month IMF observations,
  indicative current references, USGS reporting periods, issuer
  evidence dates, and chain observations on separate source clocks with stable
  content and source hashes.
- `data/metals-entry-summary.json`: compact integrity-checked Precious Metals
  launcher projection. The complete source and methodology ledger loads only
  after the room opens.
- `data/maxis-leaders.json`: canonical lane-native-clock Maxis snapshot. It
  intentionally mixes explicitly labeled all-time, all-time-active, live,
  rolling, and cross-lane clocks rather than pretending every crown shares one
  window.
- `data/maxis-careers.json`: mutable canonical career layer, currently covering
  the complete applied ballot/proposal history, voting-period ledger, streaks,
  and current active-delegate ranks. It is deliberately independent of frozen
  protocol-season evaluators and artifacts.
- `data/maxis-l2-governance.json`: independent exact Etherlink governance
  career and all-time-active crown. Official FAST, SLOW, and Sequencer
  `pastPeriods` responses define completed canonical windows; complete TzKT
  participant big-map keys prove applied participation. Score one distinct
  window per represented baker, regardless of extra receipts, proposal count,
  ballot choice, or voting power. Attribute a delegated voting-key transaction
  to the baker stored in governance state, never to its sender. Retain inactive
  careers but rank only the current complete active-delegate set. This artifact
  must not change immutable v2 Season, Season Unicorn, frozen Passport shards,
  or Champions.
- `data/tezoscrp-awards.json`: full official TezosCRP archive from October 2020
  onward. Recipients are merged only through the evidence-backed
  `data/tezoscrp-identity-aliases.json` registry because the program does not
  publish a verified wallet for each winner. Preserve raw published names,
  handles, aliases, categories, periods, and source receipts; keep uncertain
  lookalikes in `pending_review` rather than guessing.
- `data/tezoscrp-summary.json`: compact launcher/latest-winners projection of
  the full TezosCRP archive. Its totals must reconcile exactly to the full file.
- `data/maxis/manifest.json`: protocol-season catalog and active/settling/final
  lifecycle entry point. Each `data/maxis/seasons/<season-id>/` directory keeps
  its frozen rules, summary, integrity-checked Passport shards, and resumable
  season-owned `transaction-state.json`. A long first scan may also leave a
  signed `transaction-state.building.json` resume sidecar; it is never a
  publishable receipt and must not advance the manifest, summary, or Passport
  hashes until atomically promoted. Both checkpoints are generator input, not
  browser payloads. Final archives must validate from their own
  frozen lane catalog rather than current category constants.
- Maxis Governance has three non-interchangeable clocks: the canonical crown is
  all-time participation among currently active delegates, the current voting
  period supplies live actionable/quiet context, and the protocol-season result
  is an episodic race. A quiet season must not erase the enduring Governance
  Maxi or be presented as evidence that governance participation does not exist.
- Maxis L2 Governance uses its own all-time-active clock and tie-breaks by
  distinct completed windows, track breadth, Promotion windows, receipt count,
  recency, then raw address. It is an ongoing career surface and an independent
  Passport career card, not a new v2 protocol-season lane.
- `data/tweets.json`: share-copy templates used by the share system.
- `data/release-radar.json`: short-lived reviewed forecast receipt for separate
  Tezos X mainnet, Octez, and EVM-node release lanes, including the six Tezos X
  readiness gates, explicit confidence/horizon semantics, exact blockers, and
  primary evidence. Live Pulse keeps the default card compact and opens the
  complete receipt in a dedicated accessible overlay. Expired receipts disappear
  from Live Pulse. During daily Actions audits, perform a substantive primary-source
  review whenever this receipt would exceed its 36-hour review limit before the
  next daily audit (current review age plus 24 hours). Renew the review and 14-day
  expiry only after checking the sources; preserve upstream publication clocks
  and keep the 36-hour freshness alarm unchanged.
- `data/release-radar-review.json`: substantively reviewed source fingerprints bound to
  the exact Radar facts. `review-release-radar.yml` rechecks all canonical sources
  after 12 hours, on a four-hour schedule and trusted delivery events. Unchanged,
  complete evidence can renew clocks; changed/unavailable evidence preserves
  last-good data and opens one early review issue. Technical failures stay red.
  Never accept `--collect` output without reading sources. Update this baseline
  and the honest Radar receipt together after substantive review; preserve any
  `notAfter` future-event boundary until its outcome is reviewed. Dispatch the
  workflow with `force_review=true` to verify a new baseline. See README's review
  procedure. Keep the independent 36-hour freshness contract unchanged.
- `data/nakamoto-sources.json`: dated external Nakamoto reports with their
  original thresholds, windows, entity bases, and source provenance.

## Version History Log

- `js/features/changelog.js` contains the in-app version history shown from the
  Changelog button.
- Any time an agent fixes, adds, removes, or materially changes behavior, update
  the `CHANGELOG` array in `js/features/changelog.js` in the same change set.
- Add the newest date section at the top of the array, or append entries to the
  current date section if one already exists.
- Keep entries concise and user-facing. Use the existing `type` conventions:
  `✨` for features, `🔧` for fixes/behavior changes, `🎨` for visual work,
  `⚡` for performance/caching, and `🔒` for security.
- Do not use `version.json` as the human changelog. `version.json` is only the
  build/footer sanity metadata.

## Widgets and Standalone Pages

- `widgets/*.html`: standalone embeds for baker cards, baker count, block
  height, widget builder, combo widget, governance, price, protocol, and staking
  ratio.
- SEO/landing pages include:
  - `staking/index.html`
  - `governance/index.html`
  - `bakers/index.html`
  - `hen/index.html`
  - `compare/index.html`
  - `compare/tezos-vs-*.html`

## Automation and Scripts

- `.github/workflows/collect-data.yml`: scheduled historical data collector,
  currently every 2 hours, also reused independently by the chamber-history
  workflow for catch-up. Both paths share one concurrency lock and skip source
  collection when the latest stored global row is less than two hours old.
- `.github/workflows/refresh-tezoscrp.yml`: checks the official Tezos Commons
  Medium feed on the 10th and 25th monthly and commits only a new official award
  period. The read-only freshness audit watches its 45-day delivery envelope;
  the six-hour data writer does not poll this feed again.
- `.github/workflows/refresh-governance-surfaces.yml`: six-hour dynamic-data
  writer using failure-isolated lanes. One upstream or validator failure must
  not suppress unrelated successful data; failed lanes retain last-good files
  and the run stays green with a warning; the freshness audit owns the alert.
- `.github/actions/upload-artifact/action.yml`: shared three-attempt report and
  test-artifact upload with 20/60-second backoff. Keep names unique per job,
  overwrite only on retry, preserve cancellation, and fail after exhaustion.
- `.github/workflows/actions-recovery.yml`: hourly and workflow-completion
  delivery supervisor. `scripts/actions-recovery.mjs` is read-only unless passed
  `--apply`. It catches up two-hour-old history clocks (30-minute cooldown),
  missed eight-hour full refreshes, and only explicitly temporary failed lanes
  (at most two recoveries, after 30 then 60 minutes). New full runs supersede old
  chains. Preserve main-only trust, report validation, disabled workflows,
  concurrency locks, static publication gate, and independent freshness alarms.
  `tests/actions-recovery-check.mjs` guards these boundaries. GitHub event
  triggers reduce cron dependence but do not provide an independent scheduler.
  `scripts/lib/github-recovery-transport.mjs` retries temporary GitHub reads and
  confirms newly accepted trusted runs before repeating ambiguous dispatches.
  Preserve the three-attempt cap, fail-closed confirmation, independent actions,
  and failure report before the supervisor exits red.
  Smoke traces now start on every attempt and retain failures plus diagnostic
  retries; successful first-attempt traces are discarded.
- `.github/workflows/audit-generated-freshness.yml`: independent read-only
  six-hour audit of committed generated and Supabase delivery clocks, also run
  after successful trusted main data deliveries. Check current main, require both
  clocks to pass before closing the incident, and retain recovery evidence in its
  body without posting redundant comments.
- `.github/scripts/collect-data.js`: collects TzKT/Octez stats and writes to
  Supabase, with guardrails against critical zero values.
- `scripts/refresh-governance-data.mjs`: canonical governance refresh entry
  point. It updates generated governance vote artifacts from TzKT and fails when
  an accepted/current protocol is missing curated lore in
  `data/protocol-data.json`.
- `scripts/check-generated-refresh-cadence.mjs`: avoids a duplicate scheduled
  full scan immediately after successful catch-up. Require a complete successful
  report less than two hours old and only declared generated changes since that
  run's ancestor SHA. Manual dispatches, failures and uncertain evidence still
  run normally; freshness ceilings and source rules remain unchanged.
- `scripts/refresh-generated-surfaces.mjs`: manual/pre-commit generated-surface orchestrator.
  Commit mode refreshes governance/feed and root OG on every normal commit, plus
  staged-source outputs for CSS bundles, pretty chamber route shells, sitemap,
  chamber OG images, and compare pages; manual all mode refreshes the full
  generated set. `scripts/lib/page-summary.mjs` writes each room's and protocol's no-
  JavaScript summary into its page. Every preview picture is one drawn card in the
  front page's look: the words come from `scripts/lib/preview-cards.mjs` (rooms and
  protocols) and `scripts/lib/widget-cards.mjs`, never from a screenshot of the room.
  A card says one thing in large type, never prints "unavailable", and keeps its words
  out of the lower left, where X lays its title. `generate-chamber-og-images.mjs
  --changed` redraws only cards whose words differ from the ledger `og/cards.json`;
  the scheduled `preview-cards` lane runs it, and `--stories` covers protocols and
  widgets. After changing the design raise `PREVIEW_VERSION` in
  `scripts/lib/chamber-routes.mjs`, because X and Discord cache a picture by its
  address. `sitemap.xml` is rendered from `js/core/site-map.js`, while
  pretty Chamber shells remain generated from `scripts/lib/chamber-routes.mjs`;
  static contracts keep those two route identities aligned.
- `scripts/refresh-scheduled-data.mjs`: scheduled dynamic-data runner. Its lane
  catalog and rollback/publish mechanics live in
  `scripts/lib/scheduled-refresh-lanes.mjs` and
  `scripts/lib/scheduled-refresh-runner.mjs`. Each source family owns its
  derived previews in the same rollback unit. Targets must be declared; exact
  shared preview paths require `sharedTargets` on every owning lane, and each
  owner regenerates/checks the preview against the current workspace sources.
  A failed owner restores the preceding matching source/preview pair, including
  earlier successful updates. Undeclared writes are fatal and publish nothing.
  Exit 75 marks a temporary source failure. Only opted-in lanes receive one
  deferred retry after independent lanes, with a fresh rollback snapshot that
  preserves intervening shared-preview updates. Validation and scope failures
  never qualify. The workflow uploads all attempt receipts and recovery outcomes.
  The Maxis season and governance-career lanes opt in. Career TzKT reads use
  1,000-row pages, 30-second deadlines and three bounded request attempts;
  count/order/schema failures and provider cooldowns over one minute stay red
  without a deferred retry. Preserve the complete count and ordering receipts.
  Ecosystem previews use compact JSON with both 26-week histories and retain
  per-row week-end timestamps only in the full source to stay within 16 KiB.
- `scripts/check-generated-freshness.mjs`: read-only operational audit for
  committed artifact age and semantic rollover. Keep deterministic boundary
  coverage in `tests/generated-freshness-check.mjs` and failure injection in
  `tests/scheduled-refresh-check.mjs`.
- `scripts/refresh-tezoscrp-awards.mjs`: parses the official Tezos Commons
  Medium RSS, adds only unseen winner periods, preserves historical category
  names, applies the evidence-backed identity registry, rebuilds the
  full/compact derived summaries, and validates offline with `npm run
  check:tezoscrp`. Parser/alias coverage lives in
  `tests/tezoscrp-check.mjs`.
- `scripts/refresh-whale-watch-data.mjs`: rebuilds `data/whale-watch.json` from
  complete paged TzKT ledgers with a generated-at-bounded 24-hour window and
  receipt-to-receipt awakening intervals. `npm run check:whales` validates the
  committed artifact without network access; scheduled/full generated runs
  refresh it, while normal pre-commit checks it.
- `scripts/refresh-minerals-data.mjs`: rebuilds
  `data/minerals-snapshot.json` and `data/minerals-entry-summary.json` from the
  final 2025 federal list, USGS MCS 2026/data-release receipts, and the bounded
  World Bank monthly subset plus reviewed Metals.io/Blockscout receipts through
  `npm run refresh:minerals`. `npm run check:minerals` validates taxonomy,
  hashes, payload budgets, forms, units, qualifiers, clocks, group context,
  market membership, explicit gaps, contracts, and product-versus-chain
  non-inference boundaries without network access.
- `scripts/refresh-metals-data.mjs`: rebuilds `data/metals-snapshot.json` and
  `data/metals-entry-summary.json` from the reviewed IMF, USGS,
  token-market, issuer, and chain receipts through `npm run refresh:metals`.
  `npm run check:metals` validates the eight-metal taxonomy, hashes, units,
  payload budgets, independent clocks, unavailable values, contracts, and
  non-inference boundaries without network access. Failed sources preserve only
  their own last-good section as stale.
- `scripts/refresh-ecosystem-stats.mjs`: exhaustively pages aliased TzKT
  contracts, resolves and freezes the reviewed contract universe, reconstructs
  complete weekly Tezos/Etherlink active-wallet and interaction history, and
  uses one complete Blockscout transaction CSV export per reviewed Etherlink
  contract for full backfills. Incremental runs use the paginated
  REST transaction API, follow explicit cursors to the fixed lower boundary,
  and rebuild a warm-up week plus the latest three completed weeks.
  `scripts/lib/blockscout-history.mjs` rejects incomplete pages, cursor loops,
  malformed receipts, and changed ordering. The public explorer
  answers scripts with a browser check, so scheduled jobs need the
  `BLOCKSCOUT_API_KEY` Actions secret (free plan). Route every scripted explorer
  read through `blockscoutFetch()`/`blockscoutApiUrl()`; never work around the
  check, and never ship the key to the browser. Shared pacing and reset-aware
  cooldowns live in `scripts/lib/blockscout-client.mjs`. Failed scans retain
  last-good artifacts. Newly discovered alias contracts remain append-only and move the rebuild boundary
  to their first eligible week. `npm run check:ecosystem`
  validates the manifest, content, and exact contract-universe receipts without
  network access; scheduled/full generated runs refresh it before launcher
  projections.
- `scripts/refresh-maxis-l2-governance.mjs`: rebuilds the independent L2
  Governance career artifact from all three official Etherlink canonical-period
  ledgers and complete TzKT big-map key receipts. The command
  `npm run check:maxis-l2-governance` validates the committed reconstruction and
  stable content hash without network access. Pre-commit checks it before other
  Maxis artifacts; the isolated scheduled lane and manual all-mode refresh it
  before the remaining Maxis family.
- `scripts/refresh-maxis-data.mjs`: generates the canonical mixed-clock Maxis
  board and frozen protocol-season artifacts. It must run after governance refresh,
  preserve active rules and finalized archives byte-for-byte, open a new season
  at activation while the prior one settles for 24 hours, and fail closed on a
  non-adjacent protocol jump rather than assigning an ending season the wrong
  boundary. `npm run check:maxis` validates without rescanning live sources.
- `scripts/lib/maxis-objkt-transport.mjs`: operational recovery beneath the
  unchanged frozen adapters. Serialize/pace OBJKT reads and adapt only the
  physical `limit`/`after` of the exact reviewed keyset documents; reconstruct
  each complete logical page without changing filters, windows, fields or row
  values. Keep 650ms between completed requests and the next request: OBJKT's
  documented limit is 120 requests/minute, including small-page retries.
  Honor `Retry-After`; never shrink pages in response to rate limiting or
  502/503/504 provider unavailability. Those responses establish a shared
  five-second, then ten-second cooldown before releasing the request queue;
  query/database errors still adapt the physical page size.
  After four complete healthy logical pages, cautiously increase the
  physical page size; another transient failure reduces it again. A resumed
  checkpoint must respect any smaller size learned in the same process.
  Eight transient failures within two minutes open a process-local circuit;
  no more OBJKT requests are sent until the deferred lane starts a new process.
  Keep cause, operation and cursor in retry logs to distinguish provider errors
  from queue/deadline interruptions without dumping rows.
  Integrity-checked, 20-minute checkpoints resume an identical query
  and all variables only; never cache completed history under a new clock.
  Do not split mint time windows: the same bounds also define token eligibility.
  Reject malformed, duplicate, out-of-order or partial responses. A typed
  temporary outage exits 75; hard errors stay hard. Keep equivalence, interrupted
  recovery and corruption tests in `tests/maxis-objkt-transport-check.mjs`.
- `scripts/refresh-maxis-careers.mjs`: rebuilds the separate all-history
  Governance career artifact from TzKT count receipts and terminal period
  exhaustion. `npm run check:maxis-careers` validates the committed artifact,
  and normal pre-commit runs check it without rewriting frozen season data.
  Votes land mid-refresh: read every vote up to one block, and compare with the
  season only at its recorded cutoff. `currentProtocolContext` must keep the
  season's count, which the static gate cross-checks; later votes go in
  `sinceReceipt`. Guarded by `tests/maxis-career-consistency-check.mjs`.
- `scripts/lib/maxis-evaluator-v2.mjs` and
  `scripts/lib/maxis-source-v2.mjs`: immutable v2 scoring plus source/build
  semantics. `scripts/lib/maxis-transactions-v2.mjs` owns the resumable exact
  transaction state, and `scripts/lib/maxis-artifact-budget.mjs` measures the
  legacy committed UTF-8 envelope. `scripts/lib/maxis-storage.mjs` adds the
  approved lossless `chamber-json-shapes-v1` Passport storage migration and a
  separate physical-byte budget receipt. The v3 storage measurement uses compact
  transaction-state JSON without changing its parsed values or integrity hash;
  the frozen v2 source receipt and readiness limit still measure pretty JSON.
  Active/settling migration leaves source clocks and finalized archives intact.
  Its three archived pre-migration storage
  adapters in `maxis-storage-legacy-v2.json` preserve the historical evaluator
  hash; do not add scoring or source functions to this exception. Rules and
  finalized archives remain byte-for-byte unchanged. Both legacy schema-2 JSON
  and compressed storage decode to the same source bytes and SHA-256 receipts.
  Future evaluators must register as new
  versioned modules; changing a v2 semantic dependency invalidates
  active/settling v2 rules and is not a routine refactor. Active artifacts are
  capped at 16 MiB for the transaction state, 1 MiB per Passport shard, and 64
  MiB for rules + summary + state + shards; a budget fallback may withhold
  Transaction but must never truncate its eligible-wallet Passport set.
- `scripts/generate-milestone-catalog.mjs`: refreshes
  `data/milestone-catalog.json` from an Octez block/cycle head plus TzKT indexed
  statistics when either 14 days or 100 commits have elapsed. The pre-commit
  path projects the pending commit; scheduled runs use wall-clock age, and
  `--force` bypasses both gates. Preserve unexpired `recentCrossings` receipts
  across refreshes so every visitor shares the same 72-hour celebration window;
  block-height milestones use their target block timestamp and every 100th
  cycle uses its exact Octez boundary timestamp, falling back to the official
  Octez archive when the primary RPC has pruned that historical level. Cycle
  1250 remains a curated landmark.
- `scripts/refresh-nakamoto-sources.mjs`: refreshes reproducible Chainspect and
  Edinburgh EDI rows server-side, preserves manual/secondary reports and
  last-known-good data, and validates locally with `--check` during pre-commit.
- `scripts/update-governance-votes.mjs`: compatibility wrapper around
  `scripts/refresh-governance-data.mjs`.
- `scripts/stamp-version.sh`: updates `version.json` and stages it.
- `scripts/generate-og-image.js`: uses Playwright to generate OG imagery from
  live data. TzKT can leave a new protocol unnamed, so its name falls back to
  `data/protocol-data.json` by hash, then to the head block's protocol hash. With
  no verified name the Protocol tile and subtitle name are dropped. Never restore
  a placeholder name. X caches the picture by address: when a published image was
  wrong, or the protocol changes, change the shared `og-image.png?v=` key on every
  page that uses it.
- `scripts/lib/playwright-browser.cjs`: shared Playwright Chromium launcher for
  smoke and OG scripts, including system-browser fallback.

## Governance Stale-Data Control

- Use `npm run refresh:governance` as the single command before touching
  governance/protocol data. It refreshes `data/governance-votes.json` and
  `data/governance-refresh-report.json`.
- The tracked `.githooks/pre-commit` runs
  `scripts/refresh-generated-surfaces.mjs --mode precommit --stage` before
  version stamping, so generated governance/feed artifacts and other
  source-relevant generated outputs are refreshed on every normal commit.
- `npm run update:governance-votes` remains as an alias for older instructions,
  but new work should name `refresh:governance`.
- If Exploration or Promotion fails, the generated vote history should pick it
  up automatically from TzKT and The Chamber should show it in historical
  context.
- If a proposal reaches Adoption or becomes the current protocol and
  `data/protocol-data.json` does not have lore for it, the refresh report should
  block the commit. Add a balanced, sourced protocol entry before proceeding.
- For accepted protocol lore, use official Octez/changelog docs for technical
  facts, then steelman the TezosAgora and X/community debate on both sides.
  Keep `headline`, `changes`, `debate`, `contention`, and `history` aligned so
  the front page, tooltips, share cards, and Chamber names do not drift.

## Known Stale or Risky Claims

- README is guarded by `scripts/guard-readme-sync.mjs` plus
  `tests/static-checks.mjs --readme-only`; staged changes to documented
  contracts should stage `README.md` too, or use `SKIP_README_GUARD=1` after a
  deliberate no-docs-needed audit.
- Mainnet age and anniversaries use the Block 1 timestamp
  `2018-06-30T17:39:57Z` from `js/core/mainnet.mjs`, re-exported by `config.js`.
- A comment near the comparison section says it defaults visible, but the local
  storage toggle defaults to hidden unless explicitly set to `true`.
- TzKT filters can be surprising. The shared Whale archive uses complete paged
  server-side thresholds, while its explicitly bounded live tape filters large
  delegation balances and processed staking amounts client-side. All four live
  lanes must succeed before a new snapshot is committed; keep the last-good
  tape on any lane failure. Sleeping Giants remains a bounded local monitor,
  while the generated artifact is the shared Deep Sleep source.
- Share captures are fragile. Test visually after touching share UI, chart
  rendering, gradient text, canvas conversion, or word spacing.
- Service worker cache can hide changes during QA. Hard refresh or unregister
  the service worker if behavior looks stale.

## Visual regression rule

Every visual defect found during rendered browser QA that the existing harness
missed must receive a regression check in the standard harness as part of its fix.
Reproduce the defect with a failing check, then verify the fix passes; cover the
relevant viewport, theme, populated/loading state and interaction. A screenshot
alone is evidence, not an automated regression check. Preserve existing assertions
and do not hide failures behind broad warning filters or empty fixtures.

Data-dependent acceptance checks must wait for and assert the expected populated
content and completed loading state. Missing data, stuck skeletons and unexpected
empty/error states are failures to investigate, not acceptable visual results.
Keep deliberate unavailable/empty-source tests separate from successful-data tests.

Text minimum: nothing is set below 10px (`tests/readable-text-check.mjs`, and
the rendered size in `chamber-geometry`). Give an `em` size a floor with
`max(…em, 10px)`. SVG labels scale with their drawing and are not covered.

## Browser QA Checklist

Use a real browser for visual verification. The app is heavily theme-dependent
and localStorage-dependent.

Check at least:

- fresh load with default state
- one dark theme and one light theme
- mobile width and desktop width
- live stats render without CSP errors
- share capture opens and produces a sane image
- protocol history modal remains readable
- Tezos Maxis opens on its scannable all-lane canonical crown overview, while
  Season keeps one lane expanded at a time. The circular selector appears only
  where selecting a season changes the result and remains contained on mobile.
  Passport separates career records from current-season progress, shard/hash
  errors stay local, and no active/settling result appears as a finalized
  champion
- My Baker / My Tezos drawer still opens
- service worker/cache does not serve stale edited assets
