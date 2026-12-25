#!/usr/bin/env node
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { encodeGeneratedTransport, decodeGeneratedTransport, generatedTransportPath } from '../js/core/generated-transport.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const digest = text => createHash('sha256').update(text).digest('hex');
export const CHAMBER_TRANSPORT_SOURCES = Object.freeze({
    capital: 'data/capital-snapshot.json',
    minerals: 'data/minerals-snapshot.json',
    ecosystem: 'data/ecosystem-stats.json'
});

// Maxis Passport shards are stored in this form already; they need no mirror.
export function transportSources(only = '') {
    if (only && !Object.hasOwn(CHAMBER_TRANSPORT_SOURCES, only)) throw new Error(`Unknown transport family: ${only}`);
    return only ? [CHAMBER_TRANSPORT_SOURCES[only]] : Object.values(CHAMBER_TRANSPORT_SOURCES);
}

export async function generateChamberTransports({ root = ROOT, only = '', check = false } = {}) {
    const sources = transportSources(only);
    for (const source of sources) {
        const original = await fs.readFile(path.join(root, source), 'utf8');
        const sourceDecoded = await decodeGeneratedTransport(original, source, digest);
        const expected = `${JSON.stringify(await encodeGeneratedTransport(sourceDecoded.text, source, digest))}\n`;
        const decoded = await decodeGeneratedTransport(expected, source, digest);
        if (decoded.text !== sourceDecoded.text) throw new Error(`Transport changed source bytes: ${source}`);
        const target = path.join(root, generatedTransportPath(source).slice(1));
        const current = await fs.readFile(target, 'utf8').catch(error => { if (error.code === 'ENOENT') return null; throw error; });
        if (current !== expected) {
            if (check) throw new Error(`Stale or missing transport: ${target}; run node scripts/generate-chamber-transports.mjs`);
            await fs.mkdir(path.dirname(target), { recursive: true });
            const temporary = `${target}.tmp`;
            await fs.writeFile(temporary, expected);
            await fs.rename(temporary, target);
        }
    }
    return sources.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const onlyIndex = process.argv.indexOf('--only');
    const count = await generateChamberTransports({ only: onlyIndex < 0 ? '' : process.argv[onlyIndex + 1], check: process.argv.includes('--check') });
    console.log(`ok - ${count} deterministic transports preserve their exact source bytes`);
}
