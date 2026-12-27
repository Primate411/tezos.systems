/**
 * Every region that paints a measured first-paint frame. Rooms import their own
 * plan file directly; this list is for the generator and the tests only. A view
 * a link can open (`?view=`) has a plan of its own, fetched when it is wanted.
 */
export const CHAMBER_PLANS = Object.freeze({
    capital: { route: 'capital', region: '#capital-chamber-body', views: ['markets', 'assets', 'art'] },
    ecosystem: { route: 'ecosystem', region: '#ecosystem-chamber-body' },
    minerals: { route: 'minerals', region: '#minerals-chamber-body', views: ['supply', 'markets', 'etherlink', 'proofbook'] },
    metals: { route: 'metals', region: '#metals-chamber-body', views: ['markets', 'vnxau', 'proofbook'] },
    uranium: { route: 'uranium', region: '#uranium-chamber-body', views: ['markets', 'onchain', 'proofbook'] },
    // L1 Governance has a shape for each stage of a vote (js/core/governance-stage.mjs).
    // `replay` measures one from a real past period, as if it were open now.
    chamber: { route: 'chamber', region: '#chamber-modal .chamber-body', replay: { epoch: 90, kind: 'exploration' }, facts: '.lb-system-strip > :nth-child(3), .proposal-name' },
    'chamber-between': { route: 'chamber', region: '#chamber-modal .chamber-body', replay: { epoch: 90, kind: 'testing' }, facts: '.lb-system-strip > :nth-child(3), .proposal-name' },
    'chamber-proposals': { route: 'chamber', region: '#chamber-modal .chamber-body', replay: { epoch: 103, kind: 'proposal' } },
    'chamber-proposals-one': { route: 'chamber', region: '#chamber-modal .chamber-body', replay: { epoch: 90, kind: 'proposal' } },
    'chamber-proposals-none': { route: 'chamber', region: '#chamber-modal .chamber-body', replay: { epoch: 102, kind: 'proposal' } },
    l2chamber: { route: 'l2chamber', region: '#etherlink-governance-body' },
    lb: { route: 'lb', region: '#liquidity-baking-modal .lb-body' },
    maxis: { route: 'maxis', region: '#maxis-modal .maxis-body', views: ['season', 'champions'] },
    tezosx: { route: 'tezosx', region: '#tezlink-chamber-body' },
    domains: { route: 'domains', region: '#tezos-domains-modal .tezos-domains-body', facts: '.proposal-name' },
    tezoscrp: { route: 'tezoscrp', region: '#tezoscrp-modal .tezoscrp-body', views: ['records', 'latest', 'categories', 'archive'] },
    tz4: { route: 'tz4', region: '#tz4-adoption-modal .tz4-body' },
    health: { route: 'health', region: '#network-health-modal .health-body', serial: true },
    leaderboard: { route: 'leaderboard', region: '#baker-directory-body', views: ['directory', 'signals', 'upgrade'] },
    funding: { route: 'funding', region: '#funding-panel', views: ['campaigns', 'history'] },
    pulse: { route: 'pulse', region: '#network-pulse-modal .network-pulse-body', serial: true },
    whales: { route: 'whales', region: '#whale-watch-panel-overview', views: ['flows', 'dormant', 'awakenings'] },
    stake: { route: 'stake', region: '#staking-tape', serial: true },
    'ledger-summary': { route: 'ledger-flow', region: '#ledger-flow-summary' },
    'ledger-results': { route: 'ledger-flow', region: '#ledger-flow-results' },
    anthology: { route: 'anthology', region: '#protocol-history-anthology-board' },
    // These rooms draw their own header around a measured region. `shell` measures
    // the whole room for its page's first paint (scripts/lib/standalone-first-paint.mjs).
    'funding-room': { route: 'funding', region: '#funding-modal .funding-body', shell: true },
    'whales-room': { route: 'whales', region: '#whale-watch-body', serial: true, shell: true },
    'stake-room': { route: 'stake', region: '#staking-chamber-modal .staking-chamber-body', serial: true, shell: true },
    'ledger-room': { route: 'ledger-flow', region: '#ledger-flow-modal .ledger-flow-body', serial: true, shell: true },
    'anthology-room': { route: 'anthology', region: '#protocol-history-chamber-modal .protocol-history-body', shell: true },
    'history-room': { route: 'history', region: '#history-modal .cycle-history-content', shell: true }
});
