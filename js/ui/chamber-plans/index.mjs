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
    // L1 Governance has two shapes, told apart by `shows`. Outside a ballot
    // period the ballot shape is measured from the latest epoch that held one.
    chamber: { route: 'chamber', region: '#chamber-modal .chamber-body', shows: '#chamber-ballot-analysis', latestBallot: true, facts: '.lb-system-strip > :nth-child(3), .proposal-name' },
    'chamber-proposals': { route: 'chamber', region: '#chamber-modal .chamber-body', shows: '.pr-heading' },
    l2chamber: { route: 'l2chamber', region: '#etherlink-governance-body' },
    lb: { route: 'lb', region: '#liquidity-baking-modal .lb-body' },
    maxis: { route: 'maxis', region: '#maxis-modal .maxis-body', views: ['season', 'champions'] },
    tezosx: { route: 'tezosx', region: '#tezlink-chamber-body' },
    domains: { route: 'domains', region: '#tezos-domains-modal .tezos-domains-body' },
    tezoscrp: { route: 'tezoscrp', region: '#tezoscrp-modal .tezoscrp-body', views: ['records', 'latest', 'categories', 'archive'] },
    tz4: { route: 'tz4', region: '#tz4-adoption-modal .tz4-body' },
    health: { route: 'health', region: '#network-health-modal .health-body' },
    leaderboard: { route: 'leaderboard', region: '#baker-directory-body', views: ['directory', 'signals'] },
    funding: { route: 'funding', region: '#funding-panel', views: ['campaigns', 'history'] },
    pulse: { route: 'pulse', region: '#network-pulse-modal .network-pulse-body' },
    whales: { route: 'whales', region: '#whale-watch-panel-overview', views: ['flows', 'dormant', 'awakenings'] },
    stake: { route: 'stake', region: '#staking-tape', serial: true },
    'ledger-summary': { route: 'ledger-flow', region: '#ledger-flow-summary' },
    'ledger-results': { route: 'ledger-flow', region: '#ledger-flow-results' },
    anthology: { route: 'anthology', region: '#protocol-history-anthology-board' }
});
