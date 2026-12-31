/** The static gate used by local npm commands and every hosted workflow. */
export const STATIC_CHECKS = Object.freeze([
  {
    "script": "scripts/stamp-assets.mjs",
    "args": [
      "--check"
    ]
  },
  { "script": "tests/release-radar-review-check.mjs", "args": [] },
  { "script": "tests/release-radar-publication-check.mjs", "args": [] },
  { "script": "tests/scheduled-publication-check.mjs", "args": [] },
  { "script": "tests/nightly-report-check.mjs", "args": [] },
  { "script": "tests/artifact-upload-check.mjs", "args": [] },
  { "script": "tests/pages-artifact-ready-check.mjs", "args": [] },
  { "script": "tests/tezosx-refresh-race-check.mjs", "args": [] },
  { "script": "tests/vibes-transition-check.mjs", "args": [] },
  { "script": "tests/live-head-motion-check.mjs", "args": [] },
  { "script": "tests/valley-season-check.mjs", "args": [] },
  { "script": "tests/page-sharing-check.mjs", "args": [] },
  { "script": "tests/readable-text-check.mjs", "args": [] },
  { "script": "tests/governance-stage-check.mjs", "args": [] },
  { "script": "tests/actions-recovery-check.mjs", "args": [] },
  { "script": "tests/smoke-server-check.mjs", "args": [] },
  { "script": "tests/stable-json-check.mjs", "args": [] },
  { "script": "tests/tezos-rpc-check.mjs", "args": [] },
  { "script": "tests/public-endpoints-check.mjs", "args": [] },
  { "script": "tests/test-layout-check.mjs", "args": [] },
  { "script": "tests/live-head-stall-check.mjs", "args": [] },
  { "script": "tests/throughput-check.mjs", "args": [] },
  { "script": "tests/unused-code-check.mjs", "args": [] },
  { "script": "tests/text-loading-check.mjs", "args": [] },
  { "script": "tests/maxis-storage-check.mjs", "args": [] },
  { "script": "tests/maxis-objkt-transport-check.mjs", "args": [] },
  { "script": "tests/maxis-career-transport-check.mjs", "args": [] },
  { "script": "tests/maxis-career-consistency-check.mjs", "args": [] },
  { "script": "tests/css-build-check.mjs", "args": [] },
  { "script": "tests/community-funding-check.mjs", "args": [] },
  { "script": "tests/community-funding-recovery-check.mjs", "args": [] },
  { "script": "tests/maxis-l2-governance-recovery-check.mjs", "args": [] },
  { "script": "tests/coingecko-ticker-page-check.mjs", "args": [] },
  { "script": "tests/market-history-check.mjs", "args": [] },
  { "script": "tests/price-cycle-check.mjs", "args": [] },
  { "script": "tests/tax-rewards-check.mjs", "args": [] },
  { "script": "tests/year-card-check.mjs", "args": [] },
  { "script": "tests/stake-check-model-check.mjs", "args": [] },
  { "script": "tests/stake-earn-model-check.mjs", "args": [] },
  { "script": "tests/upgrade-readiness-check.mjs", "args": [] },
  { "script": "tests/proposal-explainers-check.mjs", "args": [] },
  { "script": "tests/price-replay-model-check.mjs", "args": [] },
  { "script": "tests/milestone-cycle-receipt-check.mjs", "args": [] },
  { "script": "tests/optional-tools-lazy-check.mjs", "args": [] },
  { "script": "tests/initial-load-policy-check.mjs", "args": [] },
  { "script": "tests/initial-load-network-check.mjs", "args": [] },
  { "script": "tests/initial-load-report-check.mjs", "args": [] },
  { "script": "tests/initial-load-server-check.mjs", "args": [] },
  { "script": "tests/baker-schedule-check.mjs", "args": [] },
  { "script": "tests/baker-incidents-check.mjs", "args": [] },
  { "script": "tests/chain-comparison-source-check.mjs", "args": [] },
  {
    "script": "tests/static-checks.mjs",
    "args": []
  },
  {
    "script": "tests/smoke-harness-check.mjs",
    "args": []
  },
  {
    "script": "tests/scheduled-refresh-check.mjs",
    "args": []
  },
  {
    "script": "tests/generated-freshness-check.mjs",
    "args": []
  },
  {
    "script": "tests/supabase-write-check.mjs",
    "args": []
  },
  { "script": "tests/global-history-cadence-check.mjs", "args": [] },
  {
    "script": "tests/anniversary-check.mjs",
    "args": []
  },
  {
    "script": "tests/ledger-flow-check.mjs",
    "args": []
  },
  {
    "script": "tests/pulse-history-check.mjs",
    "args": []
  },
  {
    "script": "tests/personal-signal-relevance-check.mjs",
    "args": []
  },
  {
    "script": "tests/live-pulse-curio-check.mjs",
    "args": []
  },
  { "script": "tests/objkt-sales-check.mjs", "args": [] },
  {
    "script": "tests/release-radar-check.mjs",
    "args": []
  },
  {
    "script": "tests/baker-governance-signals-check.mjs",
    "args": []
  },
  {
    "script": "tests/tezoscrp-check.mjs",
    "args": []
  },
  {
    "script": "tests/ecosystem-stats-check.mjs",
    "args": []
  },
  {
    "script": "tests/uranium-check.mjs",
    "args": []
  },
  {
    "script": "tests/metals-check.mjs",
    "args": []
  },
  {
    "script": "tests/minerals-check.mjs",
    "args": []
  },
  {
    "script": "tests/request-lifecycle-check.mjs",
    "args": []
  },
  {
    "script": "tests/chamber-og-check.mjs",
    "args": []
  },
  {
    "script": "tests/root-og-check.mjs",
    "args": []
  },
  {
    "script": "tests/theme-effects-loader-check.mjs",
    "args": []
  },
  {
    "script": "tests/chamber-polling-check.mjs",
    "args": []
  },
  {
    "script": "tests/chamber-snapshot-cache-check.mjs",
    "args": []
  },
  {
    "script": "tests/service-worker-cache-check.mjs",
    "args": []
  },
  {
    "script": "tests/source-payload-check.mjs",
    "args": []
  },
  {
    "script": "tests/widget-refresh-check.mjs",
    "args": []
  },
  {
    "script": "tests/generated-transport-check.mjs",
    "args": []
  },
  {
    "script": "tests/test-catalog-check.mjs",
    "args": []
  },
  {
    "script": "scripts/generate-chamber-routes.mjs",
    "args": [
      "--check"
    ]
  },
  {
    "script": "scripts/generate-anthology-routes.mjs",
    "args": [
      "--check"
    ]
  }
].map(entry => Object.freeze({ ...entry, args: Object.freeze(entry.args) })));
