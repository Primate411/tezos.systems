import { escapeHtml } from '../core/utils.js';

function snapshotStatus(saved, error, behind = 0) {
    if (error) return 'Update failed, showing the last good data';
    if (saved) return 'Saved copy, checking for an update';
    return behind ? `${behind} ${behind === 1 ? 'source is' : 'sources are'} behind` : 'Every source answered';
}

/** Sources whose last read was not a good one; a retired source is no longer read at all. */
const sourcesBehind = (sources) => Object.values(sources || {}).filter((source) => source?.status && !['ok', 'retired', 'current', 'observed', 'reviewed'].includes(source.status)).length;

export function snapshotStatusMarkup(saved, error, sources = {}) {
    const behind = sourcesBehind(sources);
    const rows = Object.entries(sources || {}).map(([key, source]) => {
        const clockKey = ['observedAt', 'lastGoodAt', 'retrievedAt', 'reviewedAt'].find(field => source?.[field]);
        const label = escapeHtml(source?.label || key);
        const link = /^https?:\/\//.test(source?.url || '')
            ? `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener">${label} ↗</a>` : label;
        return `<li><strong>${link}</strong> · ${escapeHtml(source?.status === 'retired' ? 'no longer checked' : source?.status || 'status unavailable')}${source?.credit ? `<p>${escapeHtml(source.credit)}</p>` : ''}${clockKey ? `<time datetime="${escapeHtml(source[clockKey])}">${escapeHtml(clockKey.replace(/At$/, ''))}: ${escapeHtml(source[clockKey])}</time>` : ''}${source?.error || source?.note ? `<p>${escapeHtml(source.error || source.note)}</p>` : ''}</li>`;
    }).join('');
    const content = ( `<p>Each source keeps its own date and limits. What an issuer says stays marked as the issuer’s claim.</p>${rows ? `<ul class="chamber-source-list">${rows}</ul>` : '<p>Source receipts are attached to the observations in this room.</p>'}`);
    return `<details class="chamber-disclosure chamber-source-status" data-chamber-disclosure data-quiet-key="snapshot-sources"><summary>Sources<small class="chamber-snapshot-status" data-snapshot-status data-quiet-key="snapshot-status" data-behind="${behind}" role="status">${snapshotStatus(saved, error, behind)}</small></summary><div class="chamber-disclosure-content">${content}</div></details>`;
}

export function syncSnapshotStatus(body, saved, error) {
    const status = body?.querySelector('[data-snapshot-status]');
    const text = snapshotStatus(saved, error, Number(status?.dataset.behind) || 0);
    if (status && status.textContent !== text) status.textContent = text;
}
