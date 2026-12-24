#!/usr/bin/env node
/** Asks each reviewed public RPC and indexer for its mainnet head. */
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PUBLIC_ENDPOINTS, PUBLIC_ENDPOINTS_PATH, buildEndpointSnapshot, endpointHeadUrl, readHeadLevel, validateEndpointSnapshot } from '../js/core/public-endpoints.mjs';

const OUTPUT = fileURLToPath(new URL(`..${PUBLIC_ENDPOINTS_PATH}`, import.meta.url));
const ATTEMPTS = 3;

async function headLevel(endpoint) {
    for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
        try {
            const response = await fetch(endpointHeadUrl(endpoint), { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const level = readHeadLevel(endpoint, await response.json());
            if (level === null) throw new Error('no mainnet head in the response');
            return level;
        } catch (error) {
            console.warn(`${endpoint.name} attempt ${attempt}/${ATTEMPTS}: ${error.message}`);
            if (attempt < ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
        }
    }
    return null;
}

if (process.argv.includes('--check')) {
    validateEndpointSnapshot(JSON.parse(await fs.readFile(OUTPUT, 'utf8')));
    console.log('Public endpoints: verified');
} else {
    const levels = Object.fromEntries(await Promise.all(PUBLIC_ENDPOINTS.map(async (endpoint) => [endpoint.id, await headLevel(endpoint)])));
    if (!Object.values(levels).some(Boolean)) {
        // Every operator failing at once means our own network did.
        console.error('No public endpoint answered; last-good file retained');
        process.exit(75);
    }
    const snapshot = validateEndpointSnapshot(buildEndpointSnapshot(levels, new Date().toISOString()));
    await fs.writeFile(OUTPUT, `${JSON.stringify(snapshot, null, 2)}\n`);
    console.log(`Public endpoints: ${snapshot.endpoints.filter(({ status }) => status === 'up').length} of ${snapshot.endpoints.length} up`);
}
