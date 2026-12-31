/**
 * Shared cache stamp for first-party runtime assets.
 *
 * HTML and the service worker are checked against this value in CI. Runtime
 * modules should use versionedAsset() instead of carrying private ?v= stamps.
 * `npm run release:stamp` raises it whenever the code below it changed.
 * served code: 70186ca2352ad864
 */
export const ASSET_VERSION = '763';

export function versionedAsset(pathname) {
    const path = String(pathname || '');
    if (!path.startsWith('/') || path.includes('?')) {
        throw new TypeError(`versionedAsset expects an unversioned root path, received: ${path}`);
    }
    return `${path}?v=${ASSET_VERSION}`;
}
