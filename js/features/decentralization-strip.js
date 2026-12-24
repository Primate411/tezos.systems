/** Decentralization at a glance: five Network Health facts and their share card. */
import { fetchWithDeadline } from '../core/api.js';
import { PUBLIC_ENDPOINTS_PATH, summarizeEndpoints, validateEndpointSnapshot } from '../core/public-endpoints.mjs';
import { escapeHtml, formatUtcDateTime } from '../core/utils.js';

const ENDPOINTS_TTL = 10 * 60 * 1000;
const DIRECT_URL = 'https://tezos.systems/health/';
const STATUS_LABEL = { up: 'Up', behind: 'Behind', down: 'No answer' };
const PENDING = 'Unavailable';

let endpointsCache = null;
let endpointsCacheAt = 0;
let latestData = {};
let sharing = false;

/** The last scheduled check. Keeps the last good reading when a fetch fails. */
export async function fetchPublicEndpoints() {
    if (endpointsCache && Date.now() - endpointsCacheAt < ENDPOINTS_TTL) return endpointsCache;
    try {
        const response = await fetchWithDeadline(PUBLIC_ENDPOINTS_PATH, { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        endpointsCache = validateEndpointSnapshot(await response.json());
        endpointsCacheAt = Date.now();
    } catch (error) {
        console.warn('Network Health public endpoint check failed:', error);
    }
    return endpointsCache;
}

const percent = (value) => `${value.toFixed(1)}%`;
const holders = (count) => (Number(count) === 1 ? 'largest baker holds' : 'largest bakers hold');
const oldReading = (reading) => (reading ? 'Last good reading: ' : '');

function facts({ nakamoto, octezVersions, publicEndpoints }) {
    const live = nakamoto?.live;
    const old = oldReading(live?.stale);
    const holds = (threshold, line) => (threshold
        ? { value: String(threshold.count), note: `${old}${holders(threshold.count)} over ${line} of baking power` }
        : { value: '--', note: PENDING });
    const topTen = live?.topTen;
    const octez = octezVersions?.available && octezVersions.latestPower > 0 ? octezVersions : null;
    const endpoints = publicEndpoints ? summarizeEndpoints(publicEndpoints) : null;
    return {
        endpoints,
        tiles: [
            { key: 'halt', label: 'Can halt', ...holds(live?.thresholds?.oneThird, '1/3') },
            { key: 'quorum', label: 'Can finalize', ...holds(live?.thresholds?.twoThirds, '2/3') },
            { key: 'top-ten', label: 'Top 10 bakers', value: topTen ? percent(topTen.share) : '--', note: topTen ? `${old}of baking power` : PENDING },
            { key: 'octez', label: 'Latest Octez', value: octez ? percent(octez.latestPowerShare) : '--', note: octez ? `of baking power runs ${octez.latestVersion}` : PENDING },
            {
                key: 'endpoints', label: 'Public access up', value: endpoints ? `${endpoints.up} of ${endpoints.total}` : '--',
                note: endpoints ? `${endpoints.rpcs.up}/${endpoints.rpcs.total} RPCs, ${endpoints.indexers.up}/${endpoints.indexers.total} indexers` : PENDING,
                alert: Boolean(endpoints && endpoints.up < endpoints.total)
            }
        ]
    };
}

export function renderDecentralizationStrip(data, { ageLabel }) {
    latestData = data;
    const { tiles, endpoints } = facts(data);
    const rows = endpoints ? endpoints.endpoints.map(({ kind, name, url, status }) => `
                    <li data-endpoint-status="${escapeHtml(status)}"><span>${escapeHtml(name)} <small>${kind === 'rpc' ? 'RPC' : 'Indexer'}</small><code>${escapeHtml(url.replace('https://', ''))}</code></span><strong>${STATUS_LABEL[status]}</strong></li>`).join('') : '';
    return `
        <section class="lb-panel health-panel health-decentralization-panel chamber-anim-fade" id="health-decentralization" aria-label="Decentralization at a glance" style="animation-delay:100ms">
            <div class="lb-panel-title">
                Decentralization at a glance
                <button type="button" class="health-nc-action share health-decentralization-share" id="health-decentralization-share" aria-label="Share the decentralization card"><span aria-hidden="true">𝕏</span> Share</button>
            </div>
            <div class="health-decentralization-tiles chamber-stats">
                ${tiles.map(({ key, label, value, note, alert }) => `<div data-decentralization-fact="${key}"${alert ? ' data-alert="true"' : ''}><span>${label}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(note)}${key === 'endpoints' && endpoints ? `, checked ${ageLabel(endpoints.checkedAt)}` : ''}</small></div>`).join('')}
            </div>
            <details class="chamber-disclosure" data-chamber-disclosure data-quiet-key="health-decentralization-method">
                <summary>How this is measured</summary>
                <div class="chamber-disclosure-content">
                    <p>Bakers are counted by address in the current cycle. One operator can run several, so real control may be more concentrated.</p>
                    ${endpoints ? `<p>${endpoints.stale ? 'This check is overdue. ' : ''}Tezos Systems asked these free public services for their latest block ${ageLabel(endpoints.checkedAt)}. "Behind" means more than two minutes behind the others.</p>
                    <ul class="health-endpoint-list">${rows}
                    </ul>` : '<p>The public RPC and indexer check is unavailable right now.</p>'}
                </div>
            </details>
        </section>
    `;
}

export function wireDecentralizationShare() {
    const button = document.getElementById('health-decentralization-share');
    if (button) button.onclick = () => shareDecentralization(button);
}

async function shareDecentralization(button) {
    if (sharing) return;
    sharing = true;
    button.setAttribute('aria-busy', 'true');
    let card = null;
    try {
        const { appendCardSeal, loadHtml2Canvas, showShareModal } = await import('../ui/share.js');
        await loadHtml2Canvas();
        const { tiles, endpoints } = facts(latestData);
        const colors = { halt: '#f5d65b', quorum: '#4dd4ff', 'top-ten': '#c3a6ff', octez: '#50e888', endpoints: '#ff9f6b' };
        const tile = ({ key, label, value, note }, size) => `
            <div style="min-width:0;padding:${size > 60 ? 24 : 20}px 24px;border:1px solid ${colors[key]}47;border-left:5px solid ${colors[key]};border-radius:12px;background:${colors[key]}0e;">
                <div style="color:${colors[key]};font-size:15px;font-weight:900;text-transform:uppercase;">${label}</div>
                <div style="margin:10px 0 8px;color:${colors[key]};font-size:${size}px;font-weight:900;line-height:1;">${escapeHtml(value)}</div>
                <div style="color:rgba(220,235,249,.78);font-size:17px;line-height:1.35;">${escapeHtml(note)}</div>
            </div>`;
        card = document.createElement('div');
        card.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1200px;height:630px;padding:40px 52px 54px;background:#08111d;color:#f7fbff;border:1px solid rgba(77,212,255,.2);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-sizing:border-box;overflow:hidden;';
        card.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:flex-start;">
                <div>
                    <div style="color:#4dd4ff;font-family:Orbitron,sans-serif;font-size:20px;font-weight:900;">TEZOS SYSTEMS</div>
                    <h1 style="margin:10px 0 0;color:#f7fbff !important;font-size:42px;line-height:1.1;">How decentralized is Tezos?</h1>
                </div>
                <div style="color:rgba(220,235,249,.78);font-size:16px;line-height:1.45;text-align:right;">${escapeHtml(formatUtcDateTime(new Date().toISOString()))} UTC<br><span style="color:#4dd4ff;font-weight:850;">tezos.systems/health/</span></div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:26px;">${tiles.slice(0, 3).map((fact) => tile(fact, 66)).join('')}</div>
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:16px;">${tiles.slice(3).map((fact) => tile(fact, 46)).join('')}</div>
            <div style="margin-top:18px;color:rgba(220,235,249,.72);font-size:15px;line-height:1.4;">Bakers are counted by address; one operator can run several.${endpoints ? ` <span>Public access checked ${escapeHtml(formatUtcDateTime(endpoints.checkedAt))} UTC.</span>` : ''}</div>
        `;
        appendCardSeal(card);
        document.body.appendChild(card);
        const canvas = await window.html2canvas(card, { backgroundColor: '#08111d', scale: 1, useCORS: true, logging: false, width: 1200, height: 630, windowWidth: 1200 });
        const [halt, quorum, topTen, octez, access] = tiles;
        const known = (fact, line) => (fact.value === '--' ? '' : line);
        const lines = [
            known(halt, `${halt.value} ${holders(halt.value)} over 1/3 of baking power, ${quorum.value} over 2/3`),
            known(topTen, `Top 10 bakers: ${topTen.value}`),
            known(octez, `Baking power on the latest Octez: ${octez.value}`),
            known(access, `Public RPCs and indexers up: ${access.value}`)
        ].filter(Boolean);
        showShareModal(canvas, [{
            label: '🌐 At a glance',
            text: ['How decentralized is Tezos right now?', lines.join('\n'), `Bakers counted by address.\n${DIRECT_URL}`].filter(Boolean).join('\n\n')
        }], 'Tezos decentralization');
    } catch (error) {
        console.warn('Decentralization share failed', error);
    } finally {
        card?.remove();
        button.removeAttribute('aria-busy');
        sharing = false;
    }
}
