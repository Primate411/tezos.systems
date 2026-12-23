import { versionedAsset } from '../core/asset-version.js';
import { API_URLS } from '../core/config.js';
import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { ensureChamberStylesheet } from '../ui/chamber-styles.js';
import { loadingRows } from '../ui/text-loading.js';
import { fetchXTZPrice } from './price.js';
import { getCycleRecord, makePrediction, syncCycle } from './price-cycle.mjs';
import { icon, mountPriceReplay } from './price-replay.js';

const ALERTS = 'tezos-systems-price-alerts';
const SECTION_ID = 'price-intelligence';
const TIMEOUT = 2500;
let quote = null;
let stale = false;
let cycle = 0;
let rates = {};
let alertMessage = '';

const dollars = n => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const rate = n => Number.isFinite(n) && n >= 0 ? n.toFixed(1) + '%' : '—';
const amount = n => !Number.isFinite(n) || n < 0 ? '—' :
  '$' + (n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : (n / 1e6).toFixed(1) + 'M');
const active = () => quote && !stale;

function loadAlerts() {
  try {
    const rows = JSON.parse(localStorage.getItem(ALERTS));
    return rows.filter(row => Number.isFinite(row?.target) && row.target > 0
      && ['above', 'below'].includes(row.direction)).slice(-5);
  } catch { return []; }
}

function saveAlerts(rows) {
  try {
    localStorage.setItem(ALERTS, JSON.stringify(rows));
    return true;
  } catch {
    alertMessage = 'Enable local storage to save alerts.';
    return false;
  }
}

function checkAlerts(usd) {
  const rows = loadAlerts();
  const remaining = rows.filter(a => a.direction === 'above' ? usd < a.target : usd > a.target);
  if (rows.length === remaining.length || !saveAlerts(remaining)) return;
  const targets = rows.filter(a => !remaining.includes(a)).map(a => '$' + a.target);
  alertMessage = `XTZ reached ${targets.join(', ')}. Current price ${dollars(usd)}.`;
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification('XTZ price alert', { body: alertMessage, icon: '/icon-192.png' }); }
    catch { /* The same alert appears inline on browsers without desktop notifications. */ }
  }
}

function callMarkup() {
  const { pick, latest, pendingCycle, stats, persistent } = getCycleRecord(cycle);
  const available = active() && cycle && !pick && !pendingCycle;
  const hint = pendingCycle ? `Waiting for a fresh quote to score cycle ${pendingCycle} and open the next call.`
    : `${pick ? `You picked ${pick.direction} at $${pick.priceAt}.` : 'One pick per cycle.'} Scored on the first fresh quote after the cycle changes.`;
  const direction = pick?.direction;
  const accuracy = stats.total ? Math.round(stats.correct / stats.total * 100) + '%' : '—';
  const result = latest ? `Cycle ${latest.cycle} · ${latest.direction} · ${latest.draw ? 'Draw' : latest.correct ? 'Correct' : 'Missed'}` : '';
  const detail = latest?.priceEnd ? ` · $${latest.priceAt} → $${latest.priceEnd}` : '';
  const share = encodeURIComponent(`My XTZ call for ${result}${detail}\nhttps://tezos.systems/#price`);
  return `<div class="pi-call">
    <div class="pi-row"><h3>Cycle call</h3><span>${cycle ? 'Cycle ' + cycle : 'Waiting for cycle'}</span></div>
    <p>${hint}</p>
    <div class="pi-buttons">${['higher', 'lower'].map(d =>
      `<button type="button" class="pi-btn${direction === d ? ' active-' + d : ''}" id="pi-btn-${d}" data-pick="${d}" ${available ? '' : 'disabled'}>${icon(d)}${d === 'higher' ? 'Higher' : 'Lower'}</button>`
    ).join('')}</div>
    <div class="pi-streak"><span>${stats.correct}/${stats.total} correct</span><span>${accuracy} accuracy</span><span>Streak ${stats.streak}</span></div>
    <div class="pi-call-result" ${latest ? '' : 'hidden'}><span>${result}${detail}</span>
      ${latest ? `<a target="_blank" rel="noopener noreferrer" href="https://x.com/intent/tweet?text=${share}">Share</a>` : ''}</div>
    ${persistent ? '' : '<small>Storage unavailable. Calls last until reload.</small>'}
  </div>`;
}

function renderReading(section) {
  const { usd, usd_24h_change: change, usd_market_cap: cap, usd_24h_vol: volume } = quote || {};
  const stamp = quote ? new Date(quote.observedAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'Waiting for quote';
  const alerts = loadAlerts();
  // The game, including any chart being traced or revealed, stays outside
  // this reconciliation boundary. The alert input retains its draft value.
  quietlySyncHtml(section.querySelector('.pi-live'), `
    <div class="pi-narrative">
      <div class="pi-row"><h3>${stale ? 'Last known' : 'XTZ / USD'}</h3><span>${stamp}</span></div>
      <div class="pi-quote"><strong class="pi-price">${quote ? dollars(usd) : '—'}</strong>
        <span class="pi-change ${change >= 0 ? 'up' : 'down'}">${Number.isFinite(change) ? (change >= 0 ? '+' : '') + change.toFixed(2) + '% · 24h' : '24h —'}</span></div>
      <div class="pi-stats-row">
        <span>Market cap<b>${amount(cap)}</b></span><span>24h volume<b>${amount(volume)}</b></span>
        <span>Staking<b>${rate(rates.stakingRatio)}</b></span><span>Stake APY<b>${rate(rates.stakeAPY)}</b></span>
      </div>
    </div>
    ${callMarkup()}
    <form class="pi-alerts">
      <div class="pi-row"><label for="pi-alert-price">Price alerts</label><span class="pi-alert-count">${alerts.length}/5 active</span></div>
      <div class="pi-alert-row"><span>$</span><input type="number" step="any" inputmode="decimal" placeholder="0.00" id="pi-alert-price" min="0" required>
        <button type="submit" id="pi-alert-set" ${active() && alerts.length < 5 ? '' : 'disabled'}>Set alert</button>
      </div>
      <div class="pi-alert-list">${alerts.map(a => `<button type="button" data-target="${a.target}" aria-label="Remove alert at $${a.target}">${a.direction === 'above' ? '↑' : '↓'} $${a.target} ×</button>`).join('')}</div>
      <small role="status">${alertMessage || 'Checked in this browser while the site is open.'}</small>
    </form>`);
}

function bindControls(section) {
  const panel = section.querySelector('.pi-live');
  panel.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    if (button.dataset.pick && active()) {
      makePrediction(cycle, button.dataset.pick, quote.usd, quote.observedAt);
    } else if (button.dataset.target) {
      alertMessage = '';
      saveAlerts(loadAlerts().filter(row => row.target !== Number(button.dataset.target)));
    } else return;
    renderReading(section);
  });
  panel.addEventListener('submit', event => {
    event.preventDefault();
    if (!active()) return;
    const input = panel.querySelector('#pi-alert-price');
    const target = input.valueAsNumber;
    const alerts = loadAlerts();
    if (alerts.length >= 5) return;
    if (!(target > 0) || target === quote.usd) alertMessage = 'Choose a positive target above or below the quote.';
    else if (alerts.some(a => a.target === target)) alertMessage = 'This alert is already active.';
    else {
      alertMessage = '';
      alerts.push({ target, direction: target > quote.usd ? 'above' : 'below', created: Date.now() });
      if (saveAlerts(alerts)) {
        input.value = '';
        if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
      }
    }
    renderReading(section);
  });
}

function applyStats(stats) {
  const next = Number(stats?.cycle);
  if (Number.isSafeInteger(next) && next > 0) cycle = next;
  for (const key of ['stakingRatio', 'stakeAPY']) {
    if (stats && key in stats) rates[key] = stats[key];
  }
}

export async function initPriceIntelligence(stats) {
  if (document.getElementById(SECTION_ID)) return;
  const styles = ensureChamberStylesheet('price-watch-css', versionedAsset('/css/price-watch.min.css'));
  const section = document.createElement('section');
  section.id = SECTION_ID;
  section.className = 'price-intelligence-section';
  section.setAttribute('aria-busy', 'true');
  section.innerHTML = `<div class="section-header"><h2 class="section-title">XTZ Market Watch</h2></div>
    <div class="pi-card">
      <section id="price-replay" aria-labelledby="replay-title"><div class="replay-retry">Loading daily charts…</div></section>
      <aside class="pi-live" aria-label="XTZ quote, cycle call and alerts">${loadingRows('Reading market data', 8)}</aside>
    </div>`;
  const anchor = document.getElementById('live-head');
  if (anchor) anchor.after(section);
  else document.querySelector('main')?.prepend(section);
  bindControls(section);
  applyStats(stats);
  syncCycle(cycle);
  const game = section.querySelector('#price-replay');
  void styles.then(() => mountPriceReplay(game), () => { game.textContent = 'Game styles unavailable. Reload to try again.'; });

  const primary = Promise.race([fetchXTZPrice(), new Promise(resolve => setTimeout(resolve, TIMEOUT))]);
  const fallback = cycle ? null : fetch(`${API_URLS.octez}/chains/main/blocks/head/metadata`, { signal: AbortSignal.timeout(TIMEOUT) })
    .then(response => response.json()).then(meta => meta?.level_info?.cycle).catch(() => null);
  const [reading, fallbackCycle] = await Promise.all([primary, fallback]);
  function ready() {
    if (!section.isConnected) return;
    if (document.visibilityState !== 'visible') {
      document.addEventListener('visibilitychange', ready, { once: true });
      return;
    }
    if (!cycle) applyStats({ cycle: fallbackCycle });
    section.removeAttribute('aria-busy');
    updatePriceIntelligence(null, reading?.usd, reading);
  }
  ready();
}

// A stats tick can detect rollover, but cannot re-date a cached price.
export function updatePriceIntelligence(stats, xtzPrice, reading) {
  const section = document.getElementById(SECTION_ID);
  if (!section || document.visibilityState !== 'visible') return;
  applyStats(stats);
  const usd = Number(xtzPrice);
  const observedAt = reading?.observedAt ?? Date.now();
  if (Number.isFinite(usd) && usd > 0 && Number.isSafeInteger(observedAt)
    && observedAt <= Date.now() && observedAt >= (quote?.observedAt ?? 1)) {
    quote = { ...reading, usd, observedAt };
    stale = false;
    syncCycle(cycle, usd, observedAt);
    checkAlerts(usd);
  } else {
    if (reading === null) stale = true;
    syncCycle(cycle);
  }
  if (!section.hasAttribute('aria-busy')) renderReading(section);
}

document.addEventListener('tezos-price-reading', ({ detail }) => updatePriceIntelligence(null, detail?.usd, detail));
