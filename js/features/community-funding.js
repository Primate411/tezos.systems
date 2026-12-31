import { pendingText } from '../ui/text-loading.js';
import { chamberFrame, framePlanFor } from '../ui/chamber-frame.js';
import framePlan from '../ui/chamber-plans/funding.mjs';
import { escapeHtml } from '../core/utils.js';
import { versionedAsset } from '../core/asset-version.js';
import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { FUNDING_MAX_BYTES, FUNDING_PREVIEW_MAX_BYTES, FUNDING_SOURCES, isFundingCampaign, campaignState, campaignProgress, fundingStale, formatFundingAmount, validateFundingSnapshot, validateFundingPreview, fundingPreviewPath } from '../core/community-funding.mjs';
import { activateChamberDialog, deactivateChamberDialog, wireChamberLauncher, requestChamberClose, bindChamberVisibility, getChamberScrollContainer } from '../ui/chamber-accessibility.js';
import { ensureChamberStylesheet } from '../ui/chamber-styles.js';
import { renderChamberDisclosure, renderChamberRows, renderChamberStamp, renderChamberVerdict, syncChamberVerdict } from '../ui/chamber-reading.js';
import { renderChamberHeader } from '../ui/chamber-header.js';

const VIEWS = { support: 'Projects', campaigns: 'Campaigns', history: 'Past' };
const REFRESH_MS = 5 * 60 * 1000;
const sourceMap = value => Object.fromEntries(Object.keys(FUNDING_SOURCES).map(source => [source, value]));
const receipts = sourceMap(null);
const errors = sourceMap(false);
let view = 'support';
let query = '';
let refreshWork = null;
let pending = null;
let lastReadAt = 0;
let timer = null;
let initialized = false;
const previews = sourceMap(null);
const previewErrors = sourceMap(false);
let previewWork = null;
let pendingPreview = null;
let lastPreviewReadAt = 0;
let entryInView = false;

const e = escapeHtml;
const active = () => document.getElementById('funding-modal')?.classList.contains('active');
const mayRefresh = () => document.visibilityState === 'visible' && active();
const external = (url, label, className = '') => `<a class="${className}" href="${e(url)}" target="_blank" rel="noopener noreferrer">${label}<span aria-hidden="true"> ↗</span></a>`;
const shortAddress = value => /^tz[1-4]/.test(value) ? `${value.slice(0, 7)}…${value.slice(-5)}` : value;
const dateLabel = value => value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : 'Not provided';
const projectStatus = item => ({ live: 'Live project', wip: 'In development', idea: 'Idea', paused: 'Paused', archived: 'Archived' }[item.status] || 'Tips enabled');
const mayPreview = () => document.visibilityState === 'visible' && entryInView && !active()
    && !document.getElementById('funding-entry-card')?.closest('[inert]');

function platformCredits(labels = {}) {
    return Object.entries(FUNDING_SOURCES).map(([source, platform]) => `<span class="funding-platform-credit">${external(platform.home, `<strong>${platform.name}</strong>`)}<small>${e(labels[source] || (isFundingCampaign(source) ? 'Campaign data' : 'Project listings'))}</small></span>`).join('');
}

// These are platform valuations, not raw token amounts. Keep full receipt precision
// in the tooltip while rounding the compact display to two fractional digits.
const crowdAmount = (value, currency) => value === null ? 'Unavailable' : `${Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency}`;
const crowdBasis = item => item.progressBasis === 'contributions' ? 'Contributions' : 'Treasury accounting';

function wireArtworkFallback(surface) {
    surface.addEventListener('error', event => { if (event.target.tagName === 'IMG') event.target.dataset.quietImageFailed = 'true'; }, true);
    surface.addEventListener('load', event => { if (event.target.tagName === 'IMG') delete event.target.dataset.quietImageFailed; }, true);
}

function previewItem(item, source) {
    const campaign = isFundingCampaign(source);
    const progress = campaign ? campaignProgress(item) : null;
    const state = campaign ? campaignState(item) : null;
    const stale = previewErrors[source] || fundingStale(previews[source]);
    const status = campaign ? state === 'open' ? (stale ? 'Open at check' : 'Open campaign') : state === 'ended' ? 'Ended campaign' : 'Check status' : projectStatus(item);
    const amount = source === 'ttcrowd' ? `${crowdAmount(item.reportedAmount, item.currency)} · ${crowdBasis(item).toLowerCase()}`
        : source === 'teztree' ? item.raisedMutez === null ? 'Amount unavailable' : `${formatFundingAmount(item.raisedMutez, 6)} ꜩ raised`
            : item.suggestedAmounts.length ? `${formatFundingAmount(item.suggestedAmounts[0])} ꜩ suggested` : 'Support project';
    return external(item.url, `${imageMarkup(item)}<span class="funding-preview-copy"><strong>${e(item.title)}</strong><span class="funding-preview-description">${e(plainSummary(item.summary))}</span><small>${FUNDING_SOURCES[source].name} · ${e(shortAddress(item.builder))}</small></span><span class="funding-preview-fact"><span>${status}</span><strong>${e(amount)}</strong>${campaign && progress !== null ? `<progress max="100" value="${Math.min(100, progress)}" aria-label="${e(item.title)}: ${progress}% of goal"></progress>` : ''}</span>`, `funding-preview-item ${campaign ? 'is-campaign' : 'is-project'}`)
        .replace('<a ', `<a data-quiet-key="preview-${source}-${e(item.id)}" `);
}

const PREVIEW_PENDING = `<div class="funding-preview-item is-campaign" aria-hidden="true"><div class="funding-art"></div><span class="funding-preview-copy"><strong>${pendingText('Community project')}</strong><span class="funding-preview-description">${pendingText('What the project makes and why it matters')}</span><small>${pendingText('Platform · tz1abc…defg')}</small></span><span class="funding-preview-fact"><span>${pendingText('Open campaign')}</span><strong>${pendingText('00.00 XTZ · contributions')}</strong></span></div>`.repeat(3);

function renderFundingPreview() {
    if (!mayPreview()) return;
    const card = document.getElementById('funding-entry-card');
    const campaigns = Object.keys(FUNDING_SOURCES).filter(isFundingCampaign).flatMap(source => (previews[source]?.highlights || []).map(item => ({ item, source })));
    const open = campaigns.filter(({ item }) => campaignState(item) === 'open');
    const projects = (previews.hacktez?.highlights || []).map(item => ({ item, source: 'hacktez' }));
    const firstByPlatform = Object.keys(FUNDING_SOURCES).map(source => [...open, ...projects].find(pick => pick.source === source)).filter(Boolean);
    const picks = [...firstByPlatform, ...open, ...projects].filter((pick, index, all) => all.findIndex(other => other.item === pick.item) === index).slice(0, 3);
    if (!picks.length && campaigns.length) picks.push(campaigns[0]);
    const rows = picks.length ? picks.map(({ item, source }) => previewItem(item, source)).join('')
        : !Object.values(previewErrors).some(Boolean) && !Object.values(previews).some(Boolean) ? PREVIEW_PENDING
        : `<div class="funding-preview-empty">${Object.values(previewErrors).some(Boolean) ? 'Project previews are unavailable. Open the chamber to check the platforms.' : 'No support opportunities in the latest snapshots.'}</div>`;
    const clocks = Object.keys(FUNDING_SOURCES).map(source => {
        const receipt = previews[source];
        const label = previewErrors[source] ? receipt ? 'Saved snapshot · refresh failed' : 'Unavailable'
            : receipt && fundingStale(receipt) ? 'Stale snapshot' : '';
        return `<span data-quiet-key="preview-clock-${source}">${FUNDING_SOURCES[source].name}: ${receipt ? renderChamberStamp(receipt.generatedAt, 'checked') : 'checking'}${label ? ` · ${label}` : ''}</span>`;
    }).join('');
    quietlySyncHtml(card.querySelector('.funding-entry-preview'), `<div class="funding-preview-heading"><h3>Worth a look</h3><span>Support on the original platform ↗</span></div><div class="funding-preview-list">${rows}</div><div class="funding-preview-clocks">${clocks}</div>`);
    const labels = Object.fromEntries(Object.keys(FUNDING_SOURCES).map(source => {
        const receipt = previews[source];
        const current = receipt && !previewErrors[source] && !fundingStale(receipt) && (!receipt.nextDeadline || Date.parse(receipt.nextDeadline) > Date.now());
        return [source, !receipt ? '' : isFundingCampaign(source) ? current ? `${receipt.openCount} open · ${receipt.availableCount - receipt.openCount} in history` : `${receipt.availableCount} campaigns · check status` : `${receipt.availableCount} projects accepting tips`];
    }));
    quietlySyncHtml(card.querySelector('.funding-entry-platforms'), platformCredits(labels));
}

async function refreshFundingPreview() {
    if (!mayPreview()) return;
    if (previewWork) return previewWork;
    previewWork = (async () => {
        const sources = Object.keys(FUNDING_SOURCES);
        if (Date.now() - lastPreviewReadAt >= REFRESH_MS) pendingPreview = null;
        if (!pendingPreview) lastPreviewReadAt = Date.now();
        const results = pendingPreview || await Promise.allSettled(sources.map(source => readSnapshot(source, true)));
        if (!mayPreview()) { pendingPreview = results; return; }
        pendingPreview = null;
        results.forEach((result, index) => {
            const source = sources[index];
            previewErrors[source] = result.status === 'rejected' || Boolean(previews[source] && Date.parse(result.value.generatedAt) < Date.parse(previews[source].generatedAt));
            if (!previewErrors[source]) previews[source] = result.value;
        });
        renderFundingPreview();
    })().finally(() => { previewWork = null; });
    return previewWork;
}

function imageMarkup(item) {
    return `<div class="funding-art" aria-hidden="true"><span>${e(item.title.slice(0, 1))}</span>${item.image ? `<img src="${e(item.image)}" alt="" width="400" height="200" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}</div>`;
}

// Descriptions are untrusted platform text. Never render embedded links or images.
function plainSummary(value) {
    return String(value || '')
        .replace(/!\[[^\]]*\]\([^)]*(?:\)|$)/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]*(?:\)|$)/g, '$1')
        .replace(/\*\*|__|^#{1,6}\s+/gm, '')
        .replace(/\s+/g, ' ').trim();
}

/** One card for every platform: what it is, how far along, and where to help. */
function supportCard({ key, source, item, builder, note = '', tag = '', fact, action, className }) {
    const summary = plainSummary(item.summary);
    const text = summary.startsWith(`${item.title} `) ? summary.slice(item.title.length).trimStart() : summary;
    return `<article class="funding-card ${className}" data-quiet-key="${e(key)}">
        ${imageMarkup(item)}<div class="funding-card-main">
        <h3>${e(item.title)}${tag ? ` <span class="funding-tag">${e(tag)}</span>` : ''}</h3>
        <p class="funding-builder">${builder} · ${FUNDING_SOURCES[source].name}</p>
        ${text ? `<p class="funding-description">${e(text)}</p>` : ''}
        <div class="funding-card-foot"><div class="funding-fact">${fact}</div>${external(item.url, action, 'funding-action')}</div>
        ${note ? `<p class="funding-deadline">${note}</p>` : ''}
        </div></article>`;
}

function progressMarkup(item, amount, goal, word) {
    const progress = campaignProgress(item);
    return `<strong>${amount}</strong> <span>${word}${goal ? ` of ${goal}` : ''}</span>
        ${progress === null ? '' : `<progress max="100" value="${Math.min(100, progress)}" aria-label="${e(item.title)}: ${progress}% of goal">${progress}%</progress>`}`;
}

const CAMPAIGN_TAGS = { ended: 'Ended', suspended: 'Suspended', paused: 'Paused', 'not-accepting': 'Not accepting' };

function campaignCard(item, source = 'teztree') {
    const status = campaignState(item);
    const stale = fundingStale(receipts[source]) || errors[source];
    const crowd = source === 'ttcrowd';
    const platform = FUNDING_SOURCES[source].name;
    const amount = crowd ? `<span title="${e(item.reportedAmount === null ? 'Unavailable' : `${item.reportedAmount} ${item.currency}`)}">${crowdAmount(item.reportedAmount, item.currency)}</span>`
        : item.raisedMutez === null ? 'Amount unavailable' : `${formatFundingAmount(item.raisedMutez, 6)} ꜩ`;
    const goal = crowd ? item.targetAmount === null ? '' : crowdAmount(item.targetAmount, item.currency)
        : item.goalMutez === null ? '' : `${formatFundingAmount(item.goalMutez, 6)} ꜩ`;
    // TTCrowd reports either what came in or what its treasury holds; the word says which.
    const word = crowd && item.progressBasis === 'balance' ? 'held' : 'raised';
    const backers = crowd || item.backers === null ? '' : ` · ${item.backers} backer${item.backers === 1 ? '' : 's'}`;
    return supportCard({
        key: crowd ? `campaign-ttcrowd-${item.id}` : `campaign-${item.id}`, source, item,
        className: `funding-campaign${crowd ? ' funding-crowd' : ''}`,
        builder: `<span title="${e(item.builder)}">By ${e(shortAddress(item.builder) || 'an unlisted creator')}</span>`,
        tag: status === 'open' ? stale ? 'Open at last check' : '' : CAMPAIGN_TAGS[status] || 'Check status',
        fact: progressMarkup(item, amount, goal, word),
        note: `${item.deadline ? `${status === 'open' ? 'Ends' : 'Deadline'} ${e(dateLabel(item.deadline))}` : 'No deadline'}${backers}${word === 'held' ? ' · counts starting funds and rewards' : ''}`,
        action: status === 'open' && !stale ? 'Support' : `View on ${platform}`
    });
}

function projectCard(item) {
    const totals = item.tipCounters?.totals || [];
    const tips = item.tipCounters ? `${item.tipCounters.count} tip${item.tipCounters.count === 1 ? '' : 's'} so far${totals.map(total => ` · <span class="funding-asset-total" title="${e(total.asset)}">${formatFundingAmount(total.total)} ${e(total.symbol || total.asset)}</span>`).join('')}` : '';
    return supportCard({
        key: `project-${item.id}`, source: 'hacktez', item, className: 'funding-project',
        builder: `By ${external(item.builderUrl, e(item.builder))}`,
        tag: { wip: 'In development', idea: 'Idea', paused: 'Paused', archived: 'Archived' }[item.status] || '',
        fact: item.suggestedAmounts.length ? `<strong>${item.suggestedAmounts.map(value => formatFundingAmount(value)).join(' / ')} ꜩ</strong> <span>suggested</span>` : '<span>Any amount</span>',
        note: tips, action: 'Tip'
    });
}

function sourceStatus(source) {
    const receipt = receipts[source];
    const platform = FUNDING_SOURCES[source];
    const state = !receipt ? (errors[source] ? 'Unavailable' : 'Loading') : errors[source] ? 'Update failed, showing the last good list' : fundingStale(receipt) ? 'Out of date' : 'Up to date';
    return `<div class="funding-source-status" data-quiet-key="status-${source}" data-stale="${Boolean(errors[source] || fundingStale(receipt))}">
        <div><strong>${platform.name}</strong><span${!receipt && !errors[source] ? ' data-text-pending="true"' : ''}>${state}</span></div>
        <div>${receipt ? renderChamberStamp(receipt.generatedAt, 'Checked') : `<span${!errors[source] ? ' data-text-pending="true"' : ''}>Waiting for a successful check</span>`}${receipt?.sourceGeneratedAt ? renderChamberStamp(receipt.sourceGeneratedAt, 'Platform data') : ''}</div>
    </div>`;
}

/** Counts describe only the platforms that answered, and say when one is old or missing. */
function fundingReading() {
    const sources = view === 'support' ? ['hacktez'] : Object.keys(FUNDING_SOURCES).filter(isFundingCampaign);
    const available = sources.filter(source => receipts[source]);
    const old = source => errors[source] || fundingStale(receipts[source]);
    const missing = sources.filter(source => !receipts[source] && errors[source]).map(source => FUNDING_SOURCES[source].name);
    if (!available.length) return missing.length
        ? { key: 'funding', state: 'unavailable', sentence: 'The listings are not loading.', note: 'You can still browse the platforms directly.' }
        : { key: 'funding', state: 'guide', pending: true, sentence: 'Projects you can support.', note: 'Reading the latest listings.' };
    const stale = available.some(old);
    const count = viewRows().length;
    const plural = count === 1 ? '' : 's';
    const sentence = view === 'support' ? `${count} project${plural} you can support.`
        : view === 'campaigns' ? count ? `${count} campaign${plural} ${count === 1 ? 'is' : 'are'} open.` : 'No campaign is open right now.'
            : `${count} past campaign${plural}.`;
    return {
        key: 'funding',
        state: missing.length ? 'partial' : stale ? 'watch' : 'snapshot',
        sentence,
        note: `${missing.length ? `${missing.join(' and ')} did not answer. ` : ''}${stale ? 'This is from the last check and may have changed. ' : ''}You pay on the project’s own platform.`
    };
}

function viewRows() {
    return Object.keys(FUNDING_SOURCES).filter(source => isFundingCampaign(source) !== (view === 'support')).flatMap(source => (receipts[source]?.items || [])
        .filter(item => {
            if (view === 'support') return true;
            const checkedAt = errors[source] || fundingStale(receipts[source]) ? Date.parse(receipts[source].generatedAt) : Date.now();
            return (campaignState(item, checkedAt) === 'open') === (view === 'campaigns');
        })
        .map(item => ({ item, source })));
}

function render() {
    if (!mayRefresh()) return;
    const overlay = document.getElementById('funding-modal');
    const sources = view === 'support' ? ['hacktez'] : Object.keys(FUNDING_SOURCES).filter(isFundingCampaign);
    const available = sources.some(source => receipts[source]);
    const rows = viewRows();
    const shown = rows.filter(({ item, source }) => `${item.title} ${plainSummary(item.summary)} ${item.builder} ${FUNDING_SOURCES[source].name}`.toLowerCase().includes(query.trim().toLowerCase()));
    quietlySyncHtml(overlay.querySelector('#funding-source-status'), Object.keys(FUNDING_SOURCES).map(sourceStatus).join(''));
    syncChamberVerdict(overlay, fundingReading());
    for (const [key] of Object.entries(VIEWS)) {
        const button = overlay.querySelector(`[data-funding-view="${key}"]`);
        button.setAttribute('aria-selected', String(view === key));
        button.tabIndex = view === key ? 0 : -1;
    }
    const panel = overlay.querySelector('#funding-panel');
    panel.setAttribute('aria-labelledby', `funding-tab-${view}`);
    let markup;
    if (!available) {
        markup = sources.some(source => errors[source])
            ? `<div class="funding-empty">${sources.map(source => external(FUNDING_SOURCES[source].home, `Open ${FUNDING_SOURCES[source].name}`, 'funding-action')).join('')}</div>`
            : chamberFrame(framePlanFor(framePlan, view, render), { label: 'Loading opportunities' });
    } else if (shown.length) {
        const list = renderChamberRows(`funding-${view}`, shown.map(({ item, source }) => source === 'hacktez' ? projectCard(item) : campaignCard(item, source)), { limit: 8, noun: view === 'support' ? 'projects' : 'campaigns' });
        markup = `<div class="funding-grid">${list.rows}</div>${list.more}`;
    } else {
        const heading = query ? 'Nothing matches.' : view === 'campaigns' ? 'Nothing is open right now.' : view === 'support' ? 'No project is taking tips right now.' : 'No past campaigns yet.';
        markup = `<div class="funding-empty"><h3>${heading}</h3><p>${query ? 'Try another project, builder or platform.' : view === 'campaigns' ? 'Look at past campaigns, or support a project instead.' : 'New ones appear after the next check.'}</p>
            ${!query && view === 'campaigns' ? '<div class="funding-empty-actions"><button type="button" data-funding-switch="history">Past campaigns</button><button type="button" data-funding-switch="support">Projects</button></div>' : ''}</div>`;
    }
    // A changed card above the reading position must not displace the card
    // being read. Compensation is synchronous; the next user scroll owns itself.
    const scroller = getChamberScrollContainer(overlay.querySelector('.funding-content'));
    const top = scroller.getBoundingClientRect().top;
    const anchor = [...panel.querySelectorAll('.funding-card')].find(card => card.getBoundingClientRect().bottom > top + 12);
    const anchorTop = anchor?.getBoundingClientRect().top;
    const compensate = scroller.scrollTop > 0 && anchor && anchorTop < top + scroller.clientHeight;
    quietlySyncHtml(panel, markup);
    if (compensate && anchor.isConnected) scroller.scrollTop += anchor.getBoundingClientRect().top - anchorTop;
}

async function readSnapshot(source, preview = false) {
    const response = await fetch(preview ? fundingPreviewPath(source) : FUNDING_SOURCES[source].path, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`Funding snapshot HTTP ${response.status}`);
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > (preview ? FUNDING_PREVIEW_MAX_BYTES : FUNDING_MAX_BYTES)) throw new Error('Funding snapshot exceeds byte budget');
            chunks.push(value);
        }
    } finally { await reader.cancel().catch(() => {}); }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return (preview ? validateFundingPreview : validateFundingSnapshot)(JSON.parse(new TextDecoder().decode(bytes)), source);
}

export async function refreshCommunityFunding() {
    if (!mayRefresh()) return;
    if (refreshWork) return refreshWork;
    refreshWork = (async () => {
        const sources = Object.keys(FUNDING_SOURCES);
        // A response held across a long absence is already due for another read.
        if (Date.now() - lastReadAt >= REFRESH_MS) pending = null;
        if (!pending) lastReadAt = Date.now();
        const results = pending || await Promise.allSettled(sources.map(source => readSnapshot(source)));
        if (!mayRefresh()) { pending = results; return; }
        pending = null;
        results.forEach((result, index) => {
            const source = sources[index];
            const older = result.status === 'fulfilled' && receipts[source] && Date.parse(result.value.generatedAt) < Date.parse(receipts[source].generatedAt);
            errors[source] = result.status === 'rejected' || Boolean(older);
            if (!errors[source]) receipts[source] = result.value;
        });
        render();
    })().finally(() => { refreshWork = null; });
    return refreshWork;
}

function selectView(next) {
    if (!VIEWS[next]) return;
    view = next;
    query = '';
    document.getElementById('funding-search').value = '';
    const url = new URL(window.location.href);
    if (url.pathname === '/funding/' || ['#funding', '#community-funding', '#support-builders'].includes(url.hash)) {
        url.searchParams.set('view', view);
        history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }
    render();
}

function ensureOverlay() {
    let overlay = document.getElementById('funding-modal');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'funding-modal';
    overlay.className = 'modal-overlay chamber-overlay funding-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `<div class="modal-content modal-large chamber-content funding-content" role="dialog" aria-modal="true" aria-labelledby="funding-title" tabindex="-1">
        <button class="modal-close chamber-close" type="button" aria-label="Close Community Funding">&times;</button>
        <div class="chamber-body funding-body">
            <div class="funding-heading">${renderChamberHeader({
                room: 'funding',
                glyph: 'fund',
                title: 'Community Funding',
                titleId: 'funding-title',
                titleTag: 'h1',
            })}</div>
            <div class="funding-tabs chamber-tabs" role="tablist" aria-label="Funding opportunities">${Object.entries(VIEWS).map(([key, label]) => `<button id="funding-tab-${key}" class="chamber-tab" type="button" role="tab" aria-controls="funding-panel" aria-selected="${key === view}" tabindex="${key === view ? 0 : -1}" data-funding-view="${key}">${label}</button>`).join('')}</div>
            ${renderChamberVerdict(fundingReading())}
            <div class="room-filters funding-search"><input id="funding-search" aria-label="Find a project or builder" type="search" placeholder="Find a project or builder" autocomplete="off"></div>
            <div id="funding-panel" role="tabpanel" aria-labelledby="funding-tab-${view}"></div>
            <div class="chamber-more-detail">${renderChamberDisclosure('funding-sources', 'Where these come from', `
                <p>Listings, artwork and amounts come from the three platforms, and descriptions from the creators. Support always happens on the original platform.</p>
                <p>HackTez projects appear only when their builder has turned tips on. TTCrowd campaigns may run without a deadline and keep their own currency.</p>
                <div class="funding-platforms">${platformCredits({ teztree: 'Campaigns', ttcrowd: 'Campaigns, by TheTezos', hacktez: 'Projects' })}</div>
                <div id="funding-source-status"></div>
                <button id="funding-refresh" type="button">Check again</button>
                <p>Is a listing wrong? <a href="mailto:primate@tez.capital?subject=Community%20Funding">Tell us</a>.</p>`)}</div>
        </div></div>`;
    document.body.appendChild(overlay);
    overlay.querySelector('.chamber-close').addEventListener('click', closeCommunityFunding);
    overlay.addEventListener('click', event => {
        if (event.target === overlay) closeCommunityFunding();
        const button = event.target.closest('[data-funding-view], [data-funding-switch]');
        if (button) selectView(button.dataset.fundingView || button.dataset.fundingSwitch);
    });
    overlay.querySelector('.funding-tabs').addEventListener('keydown', event => {
        const keys = Object.keys(VIEWS);
        if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? keys.length - 1 : (keys.indexOf(view) + (event.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length;
        selectView(keys[next]);
        overlay.querySelector(`[data-funding-view="${view}"]`).focus({ preventScroll: true });
    });
    overlay.querySelector('#funding-search').addEventListener('input', event => { query = event.target.value; render(); });
    overlay.querySelector('#funding-refresh').addEventListener('click', refreshCommunityFunding);
    // Keep a failed external image inside its reserved artwork slot.
    wireArtworkFallback(overlay);
    bindChamberVisibility('funding-modal', refreshCommunityFunding);
    return overlay;
}

export async function openCommunityFunding({ isCurrent = () => true, view: requestedView } = {}) {
    await ensureChamberStylesheet('funding-css', versionedAsset('/css/community-funding.min.css'));
    if (!isCurrent()) return;
    const overlay = ensureOverlay();
    const ownsRoute = window.location.pathname === '/funding/' || ['#funding', '#community-funding', '#support-builders'].includes(window.location.hash);
    const requested = requestedView || (ownsRoute ? new URLSearchParams(window.location.search).get('view') : null);
    if (!active() || (requested && VIEWS[requested])) {
        view = VIEWS[requested] ? requested : 'support';
        query = '';
        overlay.querySelector('#funding-search').value = '';
    }
    overlay.classList.add('active');
    activateChamberDialog(overlay, { close: closeCommunityFunding, dialogSelector: '.funding-content', titleId: 'funding-title', restoreFocusSelector: '#funding-entry-card' });
    render();
    if (!timer) timer = setInterval(() => {
        if (document.visibilityState === 'visible' && active()) return refreshCommunityFunding();
    }, REFRESH_MS);
    await refreshCommunityFunding();
}

export function closeCommunityFunding() {
    const overlay = document.getElementById('funding-modal');
    if (!overlay?.classList.contains('active') || !requestChamberClose(overlay)) return;
    overlay.classList.remove('active');
    deactivateChamberDialog(overlay);
    clearInterval(timer);
    timer = null;
    void refreshFundingPreview();
}

export function initCommunityFunding() {
    if (initialized) return;
    const grid = document.getElementById('chambers-grid');
    if (!grid) return;
    let card = document.getElementById('funding-entry-card');
    if (!card) {
        card = document.createElement('article');
        card.id = 'funding-entry-card';
        card.className = 'stat-card chamber-entry-card chamber-entry-wide';
        card.innerHTML = '<button class="card-copy-link" type="button" data-copy-hash="#funding" aria-label="Copy Community Funding direct link">🔗</button><div class="card-inner"><div class="card-front chamber-entry-front"></div></div>';
        grid.appendChild(card);
    }
    initialized = true;
    ensureChamberStylesheet('funding-css', versionedAsset('/css/community-funding.min.css')).catch(() => {});
    const front = card.querySelector('.card-front');
    if (front) front.innerHTML = `<div class="funding-entry-copy"><span class="funding-kicker">The community, keeping things going</span><h2 id="funding-entry-title" class="stat-label chamber-entry-title">Community Funding</h2><p>Discover campaigns and support the builders behind Tezos projects.</p><div class="funding-powered-by">Powered by</div><div class="funding-entry-platforms" aria-label="Funding platform credits">${platformCredits()}</div><p class="funding-attribution-note">Listings, artwork & reported figures from the source platforms.</p></div><section class="funding-entry-preview" aria-label="Community project highlights"><div class="funding-preview-heading"><h3>Worth a look</h3><span>Support on the original platform ↗</span></div><div class="funding-preview-list">${PREVIEW_PENDING}</div><div class="funding-preview-clocks"></div></section>`;
    card.classList.add('funding-entry-card');
    card.setAttribute('aria-busy', 'false');
    card.dataset.updatedLabel = 'Platform snapshots · support at the source';
    wireChamberLauncher(card, { open: openCommunityFunding, label: 'Open Community Funding', titleSelector: '#funding-entry-title' });
    wireArtworkFallback(card);
    const observer = new IntersectionObserver(entries => {
        entryInView = entries.some(entry => entry.isIntersecting);
        if (mayPreview()) void refreshFundingPreview();
    });
    observer.observe(card);
    document.addEventListener('visibilitychange', () => { if (mayPreview()) void refreshFundingPreview(); });
    setInterval(() => { if (mayPreview()) return refreshFundingPreview(); }, REFRESH_MS);
}
