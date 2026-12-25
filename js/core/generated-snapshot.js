import { sha256Text } from './sha256.js?serialization=1';
import { decodeGeneratedTransport, generatedTransportPath } from './generated-transport.mjs';

export async function fetchGeneratedSnapshot(path, { cache = 'no-cache', stored = false } = {}) {
    const canonicalPath = String(path).replace(/^\//, '');
    const options = { cache, headers: { Accept: 'application/json' } };
    // Passport shards are already stored in the transport form, so the source
    // itself is the small download and has no mirror.
    let response = await fetch(stored ? `/${canonicalPath}` : generatedTransportPath(canonicalPath), options);
    // A source without a newly generated transport remains readable during a
    // rollout. Corruption, transient failures, and hash skew must fail closed.
    if (!stored && (response.status === 404 || response.status === 410)) response = await fetch(`/${canonicalPath}`, options);
    if (!response.ok) throw new Error(`${canonicalPath} returned HTTP ${response.status}`);
    return decodeGeneratedTransport(await response.text(), canonicalPath, sha256Text);
}
