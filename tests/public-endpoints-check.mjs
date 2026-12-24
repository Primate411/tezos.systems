import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { MAX_LAG_BLOCKS, PUBLIC_ENDPOINTS, PUBLIC_ENDPOINTS_STALE_MS, buildEndpointSnapshot, readHeadLevel, summarizeEndpoints, validateEndpointSnapshot } from '../js/core/public-endpoints.mjs';

const root = new URL('../', import.meta.url);
const rpc = { kind: 'rpc' };
const indexer = { kind: 'indexer' };
assert.equal(readHeadLevel(rpc, { level: 5, chain_id: 'NetXdQprcVkpaWU' }), 5);
assert.equal(readHeadLevel(rpc, { level: 5, chain_id: 'NetXnHfVqm9iesp' }), null, 'A testnet node is not mainnet access');
assert.equal(readHeadLevel(rpc, { level: 5 }), null, 'A node must name its chain');
assert.equal(readHeadLevel(indexer, { level: 5, chainId: 'NetXdQprcVkpaWU' }), 5);
assert.equal(readHeadLevel(indexer, [{ network: 'ghostnet', level: 9 }, { network: 'mainnet', level: 5 }]), 5);
assert.equal(readHeadLevel(indexer, [{ network: 'ghostnet', level: 9 }]), null);
assert.equal(readHeadLevel(indexer, { error: 'busy' }), null);
assert.equal(readHeadLevel(rpc, null), null);

const now = Date.parse('2026-12-24T06:00:00Z');
const best = 16_000_000;
const levels = Object.fromEntries(PUBLIC_ENDPOINTS.map(({ id }) => [id, best]));
levels.smartpy = null;
levels.tzbeta = best - MAX_LAG_BLOCKS;
levels.tzkt = best - MAX_LAG_BLOCKS - 1;
const snapshot = buildEndpointSnapshot(levels, new Date(now).toISOString());
const summary = summarizeEndpoints(validateEndpointSnapshot(snapshot, now), now);
const status = Object.fromEntries(summary.endpoints.map((endpoint) => [endpoint.id, endpoint.status]));
assert.equal(status.smartpy, 'down');
assert.equal(status.tzbeta, 'up');
assert.equal(status.tzkt, 'behind', 'An old head is not up');
assert.deepEqual([summary.up, summary.total], [PUBLIC_ENDPOINTS.length - 2, PUBLIC_ENDPOINTS.length]);
assert.deepEqual(summary.rpcs, { up: 5, total: 6 });
assert.deepEqual(summary.indexers, { up: 1, total: 2 });
assert.equal(summary.stale, false);
assert.equal(summarizeEndpoints(snapshot, now + PUBLIC_ENDPOINTS_STALE_MS + 1).stale, true);
assert.throws(() => buildEndpointSnapshot({}, new Date(now).toISOString()), 'Silence from everyone is our own outage, not theirs');
assert.throws(() => validateEndpointSnapshot({ ...snapshot, endpoints: snapshot.endpoints.map((row) => ({ ...row, status: 'up' })) }, now), 'A status must follow from its level');
assert.throws(() => validateEndpointSnapshot({ ...snapshot, checkedAt: new Date(now + 3_600_000).toISOString() }, now));
validateEndpointSnapshot(JSON.parse(await readFile(new URL('data/public-endpoints.json', root), 'utf8')));

// With no network at all, the script keeps the last-good file and asks for a retry.
const before = await readFile(new URL('data/public-endpoints.json', root), 'utf8');
const offline = "data:text/javascript,globalThis.fetch=async()=>{throw new Error('offline')};const wait=globalThis.setTimeout;globalThis.setTimeout=(run)=>wait(run,0);";
const run = spawnSync(process.execPath, ['--import', offline, fileURLToPath(new URL('scripts/refresh-public-endpoints.mjs', root))], { encoding: 'utf8' });
assert.equal(run.status, 75, run.stderr);
assert.equal(await readFile(new URL('data/public-endpoints.json', root), 'utf8'), before);

const strip = await readFile(new URL('js/features/decentralization-strip.js', root), 'utf8');
assert.doesNotMatch(strip, /tz5/i, 'tz5 adoption stays out until a mainnet protocol enables it');
assert.match(strip, /One operator can run several/, 'Address counts keep their caveat');
console.log('ok - public endpoint check and its last-good boundary');
