import { loadingRows } from '../ui/text-loading.js';
import { renderChamberHeader, renderChamberChip } from '../ui/chamber-header.js';
import { renderChamberDisclosure, renderChamberVerdict } from '../ui/chamber-reading.js';
import { activateChamberDialog, createPageScrollLock, deactivateChamberDialog, requestChamberClose } from '../ui/chamber-accessibility.js';
/**
 * ctez End of Life Chamber
 * Opt-in recovery console for users withdrawing tez from old ctez ovens.
 */

import { API_URLS } from '../core/config.js';
import { fetchWithDeadline } from '../core/api.js';
import { startChamberPolling } from '../core/chamber-polling.js';
import { quietlySyncElement } from '../core/quiet-refresh.js';
import { escapeHtml } from '../core/utils.js';
import {
    connectOctezWallet,
    formatWalletPromptTarget,
    getStoredWalletAddress,
    getWalletInfo,
    preloadOctezConnect,
    requestWalletOperation,
    shortAddress,
    isTezosAccountAddress
} from '../core/wallet.js';

const CTEZ_CONTRACT = 'KT1GWnsoFZVHGh7roXEER3qeCcgJgrXT3de2';
const CTEZ_COMMUNITY_TOOL_URL = 'https://purplematter.com/ctez-tool/';
const CTEZ_COMMUNITY_BUILDER_URL = 'https://x.com/webidente';
const CTEZ_OVENS_LIMIT = 50;
const CTEZ_REFRESH_MS = 30_000;
const TZKT = API_URLS.tzkt;

const pageScroll = createPageScrollLock();
let _ctezState = {
    address: '',
    ovens: [],
    selectedIndex: 0,
    loading: false,
    error: '',
    mode: 'idle'
};
let _ctezWalletBusy = false;
let stopOvenPolling;

function normalizeMicroInput(value) {
    return String(value ?? '').replace(/[,_\s]/g, '').trim();
}

function isNatString(value) {
    return /^\d+$/.test(normalizeMicroInput(value));
}

function isPositiveNatString(value) {
    const raw = normalizeMicroInput(value);
    return /^\d+$/.test(raw) && BigInt(raw) > 0n;
}

function formatGroupedNumber(value) {
    const raw = normalizeMicroInput(value);
    if (!/^\d+$/.test(raw)) return '';
    return raw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function breakableAddress(value) {
    return escapeHtml(value).replace(/(.{8})(?=.)/g, '$1<wbr>');
}

function formatMicroAmount(value, symbol) {
    const raw = normalizeMicroInput(value);
    if (!/^\d+$/.test(raw)) return `0 ${symbol}`;
    const amount = BigInt(raw);
    const whole = amount / 1000000n;
    const fraction = (amount % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
    const wholeText = formatGroupedNumber(whole.toString()) || '0';
    return `${wholeText}${fraction ? `.${fraction}` : ''} ${symbol}`;
}

function hasRecoverableBalance(oven) {
    return BigInt(normalizeMicroInput(oven?.tezBalance || '0')) > 0n;
}

function hasOutstandingDebt(oven) {
    return BigInt(normalizeMicroInput(oven?.ctezOutstanding || '0')) > 0n;
}

function microBigInt(value) {
    const raw = normalizeMicroInput(value);
    return /^\d+$/.test(raw) ? BigInt(raw) : 0n;
}

function sumMicroValues(items, key) {
    return items.reduce((total, item) => total + microBigInt(item?.[key] || '0'), 0n).toString();
}

function renderMetric(label, value) {
    return `<div class="chamber-row ctez-console-metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
}

async function fetchJson(url, background) {
    // User reads precede dashboard work while preserving the shared rate budget.
    return fetchWithDeadline(url, {
        cache: 'no-store',
        __tezosSystemsSurface: '#ctez-modal.active, #ctez-launcher',
        __tezosSystemsPriority: background ? 'enrichment' : 'interactive'
    }, 15_000, response => {
        if (!response.ok) throw new Error(`TzKT returned HTTP ${response.status}`);
        return response.json();
    });
}

async function fetchCtezOvens(address, isCurrent) {
    const storage = await fetchJson(`${TZKT}/contracts/${CTEZ_CONTRACT}/storage`, Boolean(isCurrent));
    if (isCurrent && !isCurrent()) return null;
    const ovensPtr = normalizeMicroInput(storage?.ovens);
    if (!isPositiveNatString(ovensPtr)) {
        throw new Error('Could not locate the ctez ovens map');
    }

    const params = new URLSearchParams({
        active: 'true',
        'key.owner': address,
        select: 'key,value,lastLevel',
        limit: String(CTEZ_OVENS_LIMIT)
    });
    const rows = await fetchJson(`${TZKT}/bigmaps/${ovensPtr}/keys?${params.toString()}`, Boolean(isCurrent));
    if (!Array.isArray(rows)) throw new Error('Invalid ctez oven response');

    return rows.map((row) => {
        const key = row?.key || {};
        const value = row?.value || {};
        if (key.owner !== address || ![key.id, value.tez_balance, value.ctez_outstanding].every(field =>
            (typeof field === 'string' && /^\d+$/.test(field)) || (Number.isSafeInteger(field) && field >= 0))) {
            throw new Error('Incomplete ctez oven data');
        }
        return {
            id: normalizeMicroInput(key.id),
            owner: key.owner,
            ovenAddress: value.address || '',
            tezBalance: normalizeMicroInput(value.tez_balance),
            ctezOutstanding: normalizeMicroInput(value.ctez_outstanding),
            lastLevel: row?.lastLevel || 0
        };
    }).sort((left, right) => {
        const leftAction = hasOutstandingDebt(left) || hasRecoverableBalance(left);
        const rightAction = hasOutstandingDebt(right) || hasRecoverableBalance(right);
        if (leftAction !== rightAction) return rightAction ? 1 : -1;
        return Number(left.id) - Number(right.id);
    });
}

export function buildCtezMintOrBurnOperation(id, quantity) {
    return {
        destination: CTEZ_CONTRACT,
        amount: '0',
        parameters: {
            entrypoint: 'mint_or_burn',
            value: {
                prim: 'Pair',
                args: [
                    { int: String(id) },
                    { int: String(quantity) }
                ]
            }
        }
    };
}

export function buildCtezWithdrawOperation(id, amount, to) {
    return {
        destination: CTEZ_CONTRACT,
        amount: '0',
        parameters: {
            entrypoint: 'withdraw',
            value: {
                prim: 'Pair',
                args: [
                    { int: String(id) },
                    {
                        prim: 'Pair',
                        args: [
                            { int: String(amount) },
                            { string: String(to) }
                        ]
                    }
                ]
            }
        }
    };
}

export function buildCtezCloseOvenOperations(oven, destination) {
    const id = normalizeMicroInput(oven?.id);
    if (!isNatString(id)) throw new Error('Selected ctez oven is missing a valid id');

    const debt = normalizeMicroInput(oven?.ctezOutstanding || '0');
    const balance = normalizeMicroInput(oven?.tezBalance || '0');
    const operations = [];

    if (isPositiveNatString(debt)) {
        operations.push(buildCtezMintOrBurnOperation(id, `-${debt}`));
    }
    if (isPositiveNatString(balance)) {
        const to = String(destination || '').trim();
        if (!isTezosAccountAddress(to)) throw new Error('Reconnect your wallet before withdrawing tez');
        operations.push(buildCtezWithdrawOperation(id, balance, to));
    }
    if (!operations.length) throw new Error('No ctez or tez is available to close for the selected oven');
    return operations;
}

function getClosePlanCopy(oven, destination) {
    const debt = hasOutstandingDebt(oven);
    const balance = hasRecoverableBalance(oven);
    const destinationText = balance
        ? isTezosAccountAddress(destination) ? shortAddress(destination) : 'Connect the wallet that owns it'
        : 'Not needed';
    const parts = [];
    if (debt) parts.push(`burn ${formatMicroAmount(oven.ctezOutstanding, 'ctez')}`);
    if (balance) parts.push(`withdraw ${formatMicroAmount(oven.tezBalance, 'tez')}`);
    return {
        burnLabel: debt ? formatMicroAmount(oven.ctezOutstanding, 'ctez') : 'Nothing to pay back',
        burnRaw: debt ? `-${normalizeMicroInput(oven.ctezOutstanding)}` : '0',
        withdrawLabel: balance ? formatMicroAmount(oven.tezBalance, 'tez') : 'Nothing inside',
        withdrawRaw: normalizeMicroInput(oven?.tezBalance || '0'),
        destinationText,
        review: parts.length
            ? `One request to your wallet: ${parts.join(', then ')}${balance && isTezosAccountAddress(destination) ? ` to ${destinationText}` : ''}.`
            : 'This oven is already empty. There is nothing to sign.'
    };
}

/** What the wallet will be asked to do. The exact on-chain values stay one tap away. */
function renderCtezClosePlan(oven, destination) {
    const plan = getClosePlanCopy(oven, destination);
    return `<section class="ctez-close-plan">
        ${renderMetric('You pay back', plan.burnLabel)}
        ${renderMetric('You get out', plan.withdrawLabel)}
        <div class="chamber-row ctez-console-metric"><span>Sent to</span><strong title="${escapeHtml(destination || '')}">${escapeHtml(plan.destinationText)}</strong></div>
        ${renderChamberDisclosure('ctez-exact', 'Exact values to check in your wallet', `
            <div class="chamber-row"><span>Oven number</span><strong>${escapeHtml(oven?.id || 'Unknown')}</strong></div>
            <div class="chamber-row"><span>Quantity to burn</span><strong>${escapeHtml(plan.burnRaw)}</strong></div>
            <div class="chamber-row"><span>Amount to withdraw</span><strong>${escapeHtml(plan.withdrawRaw)}</strong></div>
            <p>Oven address<br><code>${breakableAddress(oven?.ovenAddress || CTEZ_CONTRACT)}</code></p>
            <p>ctez contract<br><code>${breakableAddress(CTEZ_CONTRACT)}</code></p>`)}
    </section>`;
}

function getCloseButtonLabel(oven) {
    const debt = hasOutstandingDebt(oven);
    const balance = hasRecoverableBalance(oven);
    if (debt && balance) return 'Close this oven';
    if (debt) return 'Pay back the ctez';
    if (balance) return 'Take the tez out';
    return 'Nothing left to close';
}

function renderCtezChamber() {
    return `
        ${renderChamberHeader({ room: 'ctez', glyph: 'c', title: 'ctez recovery', chips: renderChamberChip('Update late', { className: 'ctez-badge' }) })}
        ${renderChamberVerdict({ key: 'ctez', state: 'guide', sentence: 'Get your tez out of ctez.', note: 'ctez is closing down. If you ever opened an oven there, your tez may still be inside.' })}
        <section class="room-panel ctez-console-shell">
            <h3>Check for old ovens</h3>
            <div class="ctez-wallet-actions">
                <button id="ctez-wallet-connect" class="ctez-wallet-button" type="button">Connect wallet</button>
                <span id="ctez-wallet-status" class="room-note">No wallet connected</span>
            </div>
            <form class="room-filters ctez-readonly-scan" id="ctez-readonly-scan" autocomplete="off">
                <label for="ctez-readonly-address">Or just look, without a wallet</label>
                <input id="ctez-readonly-address" type="search" aria-describedby="ctez-wallet-feedback ctez-oven-status" placeholder="Paste a tz address" spellcheck="false">
                <button class="chamber-more" type="submit">Look</button>
            </form>
            <div id="ctez-wallet-feedback" class="ctez-wallet-feedback" role="status" aria-live="polite"></div>
            <div id="ctez-oven-status" role="status" class="room-note ctez-oven-status"></div>
        </section>
        <section class="room-panel ctez-oven-panel" id="ctez-oven-panel" data-state="idle" hidden>
            <div class="ctez-summary-strip" id="ctez-summary-strip"></div>
            <div id="ctez-oven-list" class="ctez-oven-list"></div>
            <button id="ctez-wallet-refresh" class="chamber-more" type="button" disabled>Check again</button>
            <div id="ctez-action-panel" class="ctez-action-panel" hidden>
                <h3 id="ctez-selected-title">Selected oven</h3>
                <div id="ctez-selected-summary" class="ctez-selected-summary"></div>
                <h4>Before you sign</h4>
                <ul class="ctez-step-list">
                    <li>Your wallet must show this contract: <code>${breakableAddress(CTEZ_CONTRACT)}</code></li>
                    <li>If the oven still owes ctez, your wallet must hold that much. It is paid back first, in the same request.</li>
                    <li>Never share your seed phrase, private key or wallet password. This page never asks for them.</li>
                </ul>
                <p id="ctez-wallet-review" class="ctez-wallet-review"></p>
                <button id="ctez-wallet-close" class="ctez-wallet-button" type="button">Close this oven</button>
            </div>
        </section>
        <div class="chamber-more-detail">
            ${renderChamberDisclosure('ctez-about', 'What is an oven?', `
                <p>An oven was a small vault. You put tez in and could borrow ctez against it. To close one, you pay back the ctez and take your tez out.</p>
                <p>Looking only reads public data. Nothing moves until you approve it in your own wallet.</p>`)}
            ${renderChamberDisclosure('ctez-other', 'Another way to do this', `
                <p>The community tool by <a href="${CTEZ_COMMUNITY_BUILDER_URL}" target="_blank" rel="noopener">@webidente ↗</a> does the same job: <a href="${CTEZ_COMMUNITY_TOOL_URL}" target="_blank" rel="noopener">Purple Matter ↗</a></p>`)}
        </div>
    `;
}

function selectedOven() {
    return _ctezState.ovens[_ctezState.selectedIndex] || null;
}

function setWalletFeedback(root, message, state = 'neutral') {
    const feedback = root.querySelector('#ctez-wallet-feedback');
    if (!feedback) return;
    feedback.textContent = message || '';
    feedback.dataset.state = state;
}

function setWalletReview(root, message) {
    const review = root.querySelector('#ctez-wallet-review');
    if (review) review.textContent = message;
}

function setWalletButtonsBusy(root, busy) {
    // Invalidate a pending read even if pairing or approval finishes first.
    if (busy && !_ctezState.loading) _ctezState = { ..._ctezState };
    _ctezWalletBusy = busy;
    updateCtezActionButtons(root);
}

function updateCtezWalletStatus(root, address = getStoredWalletAddress()) {
    const status = root.querySelector('#ctez-wallet-status');
    const connect = root.querySelector('#ctez-wallet-connect');
    const refresh = root.querySelector('#ctez-wallet-refresh');
    if (status) {
        status.textContent = address ? `Connected as ${shortAddress(address)}` : 'No wallet connected';
        status.dataset.connected = address ? 'true' : 'false';
    }
    if (connect) connect.textContent = address ? 'Switch wallet' : 'Connect wallet';
    if (refresh) refresh.disabled = !address || _ctezState.loading;
}

function renderOvenCard(oven, index) {
    const debt = hasOutstandingDebt(oven);
    const balance = hasRecoverableBalance(oven);
    const selected = index === _ctezState.selectedIndex;
    return `<button class="chamber-row ctez-oven-card${selected ? ' is-selected' : ''}" type="button" aria-pressed="${selected}" data-oven-index="${index}" data-quiet-key="oven-${escapeHtml(oven.id)}">
            <span>Oven ${escapeHtml(oven.id || String(index + 1))}</span><strong>${escapeHtml(formatMicroAmount(oven.tezBalance, 'tez'))}</strong>
            <small>${debt ? `Owes ${escapeHtml(formatMicroAmount(oven.ctezOutstanding, 'ctez'))}` : balance ? 'Ready to take out' : 'Empty'}</small>
        </button>`;
}

function updateCtezActionButtons(root) {
    const closeButton = root.querySelector('#ctez-wallet-close');
    const refreshButton = root.querySelector('#ctez-wallet-refresh');
    const oven = selectedOven();
    const busy = _ctezState.loading || _ctezWalletBusy;
    const debt = hasOutstandingDebt(oven);
    const balance = hasRecoverableBalance(oven);
    const connectedAddress = getStoredWalletAddress();
    const walletMatchesScan = isTezosAccountAddress(connectedAddress) && connectedAddress === _ctezState.address;

    if (refreshButton) refreshButton.disabled = busy || !_ctezState.address;
    const connectButton = root.querySelector('#ctez-wallet-connect');
    if (connectButton) connectButton.disabled = busy;
    if (closeButton) {
        closeButton.disabled = busy || _ctezState.delayed || !oven || (!debt && !balance) || !walletMatchesScan;
        closeButton.textContent = walletMatchesScan ? getCloseButtonLabel(oven) : 'Connect the wallet that owns it';
    }
}

function renderCtezOvenState(root) {
    const { address, ovens, loading, error, mode, delayed } = _ctezState;
    const find = selector => root.querySelector(selector);
    const oven = selectedOven();
    const capped = ovens.length >= CTEZ_OVENS_LIMIT;
    const status = find('#ctez-oven-status');
    const panel = find('#ctez-oven-panel');

    updateCtezWalletStatus(root, getStoredWalletAddress());
    find('.ctez-badge').hidden = !delayed;
    panel.dataset.state = loading ? 'loading' : error ? 'error' : ovens.length ? 'ready' : address ? 'empty' : 'idle';
    panel.hidden = !['loading', 'ready'].includes(panel.dataset.state);
    find('#ctez-action-panel').hidden = loading || !oven;

    if (loading) status.textContent = `Looking for ovens owned by ${shortAddress(address)}.`;
    else if (error) status.textContent = error;
    else if (!address) status.textContent = '';
    else if (!ovens.length) status.textContent = `${shortAddress(address)} has no ovens. There is nothing to recover.`;
    else if (!oven) status.textContent = 'The oven you picked is no longer listed. Pick another one.';
    else status.textContent = `${capped ? 'Showing the first ' : ''}${ovens.length} oven${ovens.length === 1 ? '' : 's'} for ${shortAddress(address)}.${mode === 'readonly' ? ' You are only looking.' : ''}`;

    find('#ctez-summary-strip').innerHTML = loading || !ovens.length ? '' : `
        <p><strong>${escapeHtml(formatMicroAmount(sumMicroValues(ovens, 'tezBalance'), 'tez'))}</strong> ${capped ? `inside the first ${CTEZ_OVENS_LIMIT}` : 'inside'}</p>
        <p><strong>${escapeHtml(formatMicroAmount(sumMicroValues(ovens, 'ctezOutstanding'), 'ctez'))}</strong> to pay back</p>`;
    find('#ctez-oven-list').innerHTML = loading ? loadingRows('Reading the ctez contract')
        : ovens.map((item, index) => renderOvenCard(item, index)).join('');

    if (oven) {
        const connected = getStoredWalletAddress();
        const destination = connected === address ? connected : '';
        find('#ctez-selected-title').textContent = `Close oven ${oven.id || _ctezState.selectedIndex + 1}`;
        find('#ctez-selected-summary').innerHTML = renderCtezClosePlan(oven, destination);
        setWalletReview(root, getClosePlanCopy(oven, destination).review);
    }
    updateCtezActionButtons(root);
}

function syncOvenState(root) {
    const body = root.querySelector('.ctez-body');
    const next = body.cloneNode(true);
    renderCtezOvenState(next);
    quietlySyncElement(body, next.outerHTML);
}

// The poll is a public read. Never pair, submit or change which oven a user
// is reviewing, including when TzKT reorders the list after a balance change.
async function refreshOvens(root, { isCurrent }) {
    if (_ctezWalletBusy || _ctezState.loading || !isCurrent()) return;
    const stored = getStoredWalletAddress();
    if (_ctezState.mode !== 'readonly' && (stored || '') !== _ctezState.address) {
        return loadCtezOvens(root, stored, { isCurrent });
    }
    const scan = _ctezState;
    const current = () => isCurrent() && scan === _ctezState && !_ctezWalletBusy;
    if (!scan.address) return;
    let ovens;
    try {
        ovens = await fetchCtezOvens(scan.address, current);
    } catch {
        if (!current() || scan.delayed) return;
        _ctezState = { ...scan, delayed: true };
        syncOvenState(root);
        return;
    }
    if (!current() || !ovens) return;
    if (!scan.error && !scan.delayed && JSON.stringify(ovens) === JSON.stringify(scan.ovens)) return;
    const selected = selectedOven();
    const selectedIndex = selected ? ovens.findIndex(oven => oven.id === selected.id)
        : scan.ovens.length ? -1 : 0;
    _ctezState = { ...scan, ovens, selectedIndex, delayed: false, error: '' };
    syncOvenState(root);
}

async function loadCtezOvens(root, address, { force = false, mode = 'wallet', isCurrent } = {}) {
    const render = isCurrent ? syncOvenState : renderCtezOvenState;
    const owner = String(address || '').trim();
    if (!isTezosAccountAddress(owner)) {
        _ctezState = { address: '', ovens: [], selectedIndex: 0, loading: false, error: '', mode: 'idle' };
        render(root);
        return;
    }
    if (_ctezState.loading && _ctezState.address === owner && !force) return;

    _ctezState = { address: owner, ovens: [], selectedIndex: 0, loading: true, error: '', mode };
    setWalletFeedback(root, '', 'neutral');
    render(root);
    const request = _ctezState;
    try {
        const ovens = await fetchCtezOvens(owner, isCurrent);
        if (_ctezState !== request) return;
        _ctezState = { address: owner, ovens, selectedIndex: 0, loading: false, error: '', mode };
    } catch (error) {
        if (_ctezState !== request) return;
        _ctezState = {
            address: owner,
            ovens: [],
            selectedIndex: 0,
            loading: false,
            mode,
            error: `The ovens could not be read: ${error?.message || error}`
        };
    }
    if (isCurrent && !isCurrent()) {
        _ctezState = { address: '', ovens: [], selectedIndex: 0, loading: false, error: '', mode: 'idle' };
        return;
    }
    render(root);
}

function wireCtezWalletActions(root) {
    const connectButton = root.querySelector('#ctez-wallet-connect');
    const refreshButton = root.querySelector('#ctez-wallet-refresh');
    const closeButton = root.querySelector('#ctez-wallet-close');
    const scanForm = root.querySelector('#ctez-readonly-scan');
    root.querySelector('#ctez-oven-list')?.addEventListener('click', event => {
        const button = event.target.closest('.ctez-oven-card');
        if (!button || _ctezWalletBusy) return;
        _ctezState.selectedIndex = Number(button.dataset.ovenIndex);
        renderCtezOvenState(root);
    });

    updateCtezWalletStatus(root);
    renderCtezOvenState(root);
    preloadOctezConnect();

    const prewarmWallet = () => {
        preloadOctezConnect();
    };
    connectButton?.addEventListener('pointerenter', prewarmWallet);
    connectButton?.addEventListener('focus', prewarmWallet);

    connectButton?.addEventListener('click', async () => {
        let waitNotice = null;
        setWalletButtonsBusy(root, true);
        setWalletFeedback(root, 'Opening your wallet.', 'pending');
        try {
            const existingWallet = getStoredWalletAddress() ? await getWalletInfo() : null;
            const walletTarget = formatWalletPromptTarget(existingWallet);
            waitNotice = setTimeout(() => {
                setWalletFeedback(root, `Look at ${walletTarget} to approve the connection.`, 'pending');
            }, 3500);
            const account = await connectOctezWallet({ syncMyTezos: true });
            updateCtezWalletStatus(root, account?.address);
            setWalletFeedback(root, account?.address
                ? `Connected ${shortAddress(account.address)}. Looking for ovens.`
                : 'Wallet connected, but no account address was returned.',
                account?.address ? 'pending' : 'warning');
            if (account?.address) await loadCtezOvens(root, account.address, { force: true, mode: 'wallet' });
        } catch (error) {
            setWalletFeedback(root, `The wallet did not connect: ${error?.message || error}`, 'error');
        } finally {
            if (waitNotice) clearTimeout(waitNotice);
            setWalletButtonsBusy(root, false);
        }
    });

    refreshButton?.addEventListener('click', async () => {
        const address = _ctezState.address || getStoredWalletAddress();
        if (!address) return;
        await loadCtezOvens(root, address, { force: true, mode: _ctezState.mode || 'wallet' });
    });

    scanForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const input = scanForm.querySelector('#ctez-readonly-address');
        const address = input.value.trim();
        const valid = isTezosAccountAddress(address);
        input.setAttribute('aria-invalid', String(!valid));
        if (!valid) {
            setWalletFeedback(root, 'That is not a full tz1, tz2, tz3 or tz4 address.', 'warning');
            return;
        }
        await loadCtezOvens(root, address, { force: true, mode: 'readonly' });
    });

    closeButton?.addEventListener('click', async () => {
        if (_ctezWalletBusy || _ctezState.delayed) return;
        const oven = selectedOven();
        const to = getStoredWalletAddress();
        if (!to || to !== _ctezState.address) {
            setWalletFeedback(root, 'Connect the wallet that owns this address first.', 'warning');
            return;
        }
        if (!oven || !isNatString(oven.id) || (!hasOutstandingDebt(oven) && !hasRecoverableBalance(oven))) {
            setWalletFeedback(root, 'This oven is already empty.', 'warning');
            return;
        }
        setWalletButtonsBusy(root, true);
        try {
            const plan = getClosePlanCopy(oven, to);
            const operations = buildCtezCloseOvenOperations(oven, to);
            const walletInfo = await getWalletInfo();
            const walletTarget = formatWalletPromptTarget(walletInfo);
            setWalletReview(root, plan.review);
            setWalletFeedback(root, `Look at ${walletTarget} to review and approve.`, 'pending');
            await requestWalletOperation(operations);
            setWalletFeedback(root, `${walletInfo?.name || 'Wallet'} accepted the request. Check again in a minute.`, 'success');
        } catch (error) {
            setWalletFeedback(root, `The request did not go through: ${error?.message || error}`, 'error');
        } finally {
            setWalletButtonsBusy(root, false);
        }
    });

    window.addEventListener('tezos-wallet-updated', (event) => {
        if (_ctezWalletBusy || !root.classList.contains('active') || document.visibilityState !== 'visible') return;
        const address = event.detail?.address || '';
        updateCtezWalletStatus(root, address);
        if (address && address !== _ctezState.address) {
            loadCtezOvens(root, address, { mode: 'wallet' }).catch((error) => {
                console.warn('ctez oven refresh failed', error);
            });
        } else if (address && address === _ctezState.address) {
            _ctezState.mode = 'wallet';
            syncOvenState(root);
        } else {
            updateCtezActionButtons(root);
        }
    });
}

function closeFeatureLauncher() {
    const dropdown = document.getElementById('features-dropdown');
    const owner = document.querySelector('[aria-controls="features-dropdown"]');
    dropdown?.classList.remove('open');
    owner?.setAttribute('aria-expanded', 'false');
}

function wireCtezLauncher(button) {
    if (!button || button.dataset.ctezLauncherBound === 'true') return;
    button.dataset.ctezLauncherBound = 'true';
    button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        closeFeatureLauncher();
        openCtezChamber();
    });
}

export function openCtezChamber({ isCurrent = () => true } = {}) {
    if (!isCurrent()) return;
    document.getElementById('tooltip-ctez')?.classList.remove('is-open');
    let overlay = document.getElementById('ctez-modal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'ctez-modal';
        overlay.className = 'modal-overlay chamber-overlay ctez-overlay';
        overlay.innerHTML = `
            <div class="modal-content modal-large chamber-content ctez-content">
                <button class="modal-close chamber-close" aria-label="Close" style="z-index:3">&times;</button>
                <div class="chamber-body ctez-body">${renderCtezChamber()}</div>
            </div>
        `;
        document.body.appendChild(overlay);
        overlay.querySelector('.chamber-close')?.addEventListener('click', closeCtezChamber);
        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) closeCtezChamber();
        });
        wireCtezWalletActions(overlay);
    }

    overlay.classList.add('active');
    pageScroll.lock();
    activateChamberDialog(overlay, { close: closeCtezChamber, dialogSelector: '.ctez-content', label: 'ctez Chamber', restoreFocusSelector: '#ctez-launcher' });
    const content = overlay.querySelector('.ctez-content');
    if (content) content.scrollTop = 0;
    stopOvenPolling?.();
    stopOvenPolling = startChamberPolling({
        intervalMs: CTEZ_REFRESH_MS,
        isOpen: () => overlay.classList.contains('active'),
        immediate: true,
        refresh: context => refreshOvens(overlay, context)
    });
}

export function closeCtezChamber() {
    const overlay = document.getElementById('ctez-modal');
    if (!requestChamberClose(overlay)) return;
    stopOvenPolling?.();
    if (overlay) overlay.classList.remove('active');
    deactivateChamberDialog(overlay);
    document.getElementById('tooltip-ctez')?.classList.remove('is-open');
    pageScroll.unlock();
}

export function initCtezChamber() {
    wireCtezLauncher(document.getElementById('ctez-launcher'));
    wireCtezLauncher(document.getElementById('ctez-feature-btn'));
}
