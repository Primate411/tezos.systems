/**
 * Free public Tezos mainnet endpoints, reviewed by hand because no registry
 * exists. Our scheduled check asks each for its head; browsers only read the result.
 */
export const PUBLIC_ENDPOINTS_PATH = '/data/public-endpoints.json';
export const PUBLIC_ENDPOINTS_STALE_MS = 18 * 60 * 60 * 1000;
/** About two minutes behind the best head we saw. */
export const MAX_LAG_BLOCKS = 20;
const MAINNET_CHAIN_ID = 'NetXdQprcVkpaWU';
const RPC_HEAD = '/chains/main/blocks/head/header';

export const PUBLIC_ENDPOINTS = Object.freeze([
    { id: 'octez', kind: 'rpc', name: 'Octez (Trilitech)', url: 'https://tezos-mainnet.octez.io' },
    { id: 'tzbeta', kind: 'rpc', name: 'Tezos Foundation', url: 'https://rpc.tzbeta.net' },
    { id: 'smartpy', kind: 'rpc', name: 'SmartPy', url: 'https://mainnet.smartpy.io' },
    { id: 'tzkt-rpc', kind: 'rpc', name: 'TzKT node', url: 'https://rpc.tzkt.io/mainnet' },
    { id: 'tez-capital-eu', kind: 'rpc', name: 'Tez Capital EU', url: 'https://eu.rpc.tez.capital' },
    { id: 'tez-capital-us', kind: 'rpc', name: 'Tez Capital US', url: 'https://us.rpc.tez.capital' },
    { id: 'tzkt', kind: 'indexer', name: 'TzKT', url: 'https://api.tzkt.io', head: '/v1/head' },
    { id: 'better-call-dev', kind: 'indexer', name: 'Better Call Dev', url: 'https://api.better-call.dev', head: '/v1/head' }
].map(Object.freeze));

export const endpointHeadUrl = ({ url, head = RPC_HEAD }) => `${url}${head}`;

/** The mainnet head level in a response, or null when it is not one. */
export function readHeadLevel(endpoint, payload) {
    const row = Array.isArray(payload) ? payload.find((entry) => entry?.network === 'mainnet') : payload;
    const chain = row?.chain_id ?? row?.chainId;
    if (chain !== undefined ? chain !== MAINNET_CHAIN_ID : endpoint.kind === 'rpc' || row?.network !== 'mainnet') return null;
    return Number.isSafeInteger(row.level) && row.level > 0 ? row.level : null;
}

/** An endpoint is up when it returned a mainnet head close to the best one seen. */
export function buildEndpointSnapshot(levels, checkedAt) {
    const best = Math.max(...PUBLIC_ENDPOINTS.map(({ id }) => levels[id] || 0));
    if (!best) throw new Error('No public endpoint answered');
    return {
        schemaVersion: 1,
        checkedAt,
        headLevel: best,
        endpoints: PUBLIC_ENDPOINTS.map(({ id }) => {
            const level = levels[id] || null;
            return { id, status: level === null ? 'down' : best - level > MAX_LAG_BLOCKS ? 'behind' : 'up', level };
        })
    };
}

export function validateEndpointSnapshot(snapshot, now = Date.now()) {
    const checked = Date.parse(snapshot?.checkedAt);
    if (snapshot?.schemaVersion !== 1 || !Number.isFinite(checked) || checked > now + 5 * 60 * 1000) throw new Error('Unexpected public endpoint snapshot');
    const levels = Object.fromEntries((Array.isArray(snapshot.endpoints) ? snapshot.endpoints : []).map(({ id, level }) => [id, level]));
    if (JSON.stringify(buildEndpointSnapshot(levels, snapshot.checkedAt)) !== JSON.stringify(snapshot)) throw new Error('Public endpoint snapshot does not match the reviewed list');
    return snapshot;
}

export function summarizeEndpoints(snapshot, now = Date.now()) {
    const endpoints = PUBLIC_ENDPOINTS.map((endpoint) => ({ ...endpoint, ...snapshot.endpoints.find(({ id }) => id === endpoint.id) }));
    const count = (kind) => {
        const rows = endpoints.filter((endpoint) => endpoint.kind === kind);
        return { up: rows.filter(({ status }) => status === 'up').length, total: rows.length };
    };
    return {
        endpoints,
        rpcs: count('rpc'),
        indexers: count('indexer'),
        up: endpoints.filter(({ status }) => status === 'up').length,
        total: endpoints.length,
        checkedAt: snapshot.checkedAt,
        stale: now - Date.parse(snapshot.checkedAt) > PUBLIC_ENDPOINTS_STALE_MS
    };
}
