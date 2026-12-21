import { loadingRows } from '../ui/text-loading.js';
/**
 * Price Intelligence — SEO-optimized price section with prediction game
 * Compact, elegant, not crowding the page.
 */

import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { API_URLS } from '../core/config.js';
import { fetchXTZPrice } from './price.js';

const LS_PREDICTIONS = 'tezos-systems-predictions';
const LS_PRED_STATS  = 'tezos-systems-pred-stats';
const LS_ALERTS      = 'tezos-systems-price-alerts';
const SECTION_ID     = 'price-intelligence';
const PRICE_FETCH_TIMEOUT_MS = 2500;

// ─── State ────────────────────────────────────────────────────────────────────
let currentPrice = 0;
let quote = null;
let lastStats = {};
let stale = false;
let currentCycle = 0;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmt(n, d = 2) {
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function hasPositiveNumber(n) {
  return Number.isFinite(Number(n)) && Number(n) > 0;
}

function withTimeout(promise, timeoutMs) {
  return Promise.race([
    promise,
    new Promise(resolve => setTimeout(() => resolve(null), timeoutMs))
  ]);
}

function loadPredictions() {
  try { return JSON.parse(localStorage.getItem(LS_PREDICTIONS)) || []; }
  catch { return []; }
}

function savePredictions(preds) {
  localStorage.setItem(LS_PREDICTIONS, JSON.stringify(preds.slice(-100))); // keep last 100
}

function loadStats() {
  try { return JSON.parse(localStorage.getItem(LS_PRED_STATS)) || { streak: 0, best: 0, total: 0, correct: 0 }; }
  catch { return { streak: 0, best: 0, total: 0, correct: 0 }; }
}

function saveStats(s) { localStorage.setItem(LS_PRED_STATS, JSON.stringify(s)); }

function loadAlerts() {
  try { return JSON.parse(localStorage.getItem(LS_ALERTS)) || []; }
  catch { return []; }
}

function saveAlerts(a) { localStorage.setItem(LS_ALERTS, JSON.stringify(a.slice(-5))); }

// ─── Quote summary ──────────────────────────────────────────────────────
function generateNarrative(price, change) {
  if (!hasPositiveNumber(price)) return 'Waiting for a current XTZ quote.';
  const time = new Date(quote.observedAt).toISOString().slice(0, 16).replace('T', ' ');
  const movement = Number.isFinite(change) ? `, ${change >= 0 ? '+' : ''}${fmt(change, 2)}% in 24h` : '';
  return `${stale ? 'Last known' : 'XTZ'} $${fmt(price, 3)}${movement} · ${time} UTC`;
}

// ─── Prediction Logic ─────────────────────────────────────────────────────────
function getCurrentPrediction(cycle) {
  const preds = loadPredictions();
  return preds.find(p => p.cycle === cycle);
}

function makePrediction(cycle, direction, price) {
  const preds = loadPredictions();
  // Don't allow re-prediction for same cycle
  if (preds.find(p => p.cycle === cycle)) return false;
  preds.push({ cycle, direction, priceAt: price, ts: Date.now(), resolved: false });
  savePredictions(preds);
  return true;
}

function resolvePredictions(cycle, currentPriceNow) {
  const preds = loadPredictions();
  const stats = loadStats();
  let changed = false;

  for (const p of preds) {
    if (p.resolved) continue;
    if (p.cycle >= cycle) continue; // only resolve past cycles
    p.resolved = true;
    const wentUp = currentPriceNow > p.priceAt;
    const flat = Math.abs(currentPriceNow - p.priceAt) < 0.001;
    p.correct = flat || (p.direction === 'higher' && wentUp) || (p.direction === 'lower' && !wentUp);
    stats.total++;
    if (p.correct) {
      stats.correct++;
      stats.streak++;
      if (stats.streak > stats.best) stats.best = stats.streak;
    } else {
      stats.streak = 0;
    }
    changed = true;
  }

  if (changed) {
    savePredictions(preds);
    saveStats(stats);
    // Show resolved prediction result with share option
    const lastResolved = preds.filter(p => p.resolved).sort((a,b) => b.ts - a.ts)[0];
    if (lastResolved) {
      setTimeout(() => showPredictionResult(lastResolved, stats, currentPriceNow), 2000);
    }
  }
  return stats;
}

function showPredictionResult(pred, stats, nowPrice) {
  // Don't show if already shown this session
  if (window._predResultShown) return;
  window._predResultShown = true;

  const accuracy = stats.total > 0 ? Math.round(stats.correct / stats.total * 100) : 0;
  const toast = document.createElement('div');
  toast.className = 'pi-result-toast';
  toast.innerHTML = 
    '<div class="pi-result-inner">' +
      '<div class="pi-result-icon">' + (pred.correct ? '✅' : '❌') + '</div>' +
      '<div class="pi-result-text">' +
        '<strong>C' + pred.cycle + ' prediction: ' + (pred.correct ? 'Correct!' : 'Wrong') + '</strong>' +
        '<div>You said ' + pred.direction + ' at $' + fmt(pred.priceAt, 3) + ' → now $' + fmt(nowPrice, 3) + '</div>' +
        '<div>Accuracy: ' + accuracy + '% (' + stats.correct + '/' + stats.total + ')' +
          (stats.streak > 1 ? ' · 🔥' + stats.streak + ' streak' : '') + '</div>' +
      '</div>' +
      '<button class="pi-result-share">Share</button>' +
      '<button class="pi-result-close">×</button>' +
    '</div>';

  document.body.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('visible'));

  toast.querySelector('.pi-result-close').addEventListener('click', () => {
    toast.classList.remove('visible');
    setTimeout(() => toast.remove(), 300);
  });

  toast.querySelector('.pi-result-share').addEventListener('click', () => {
    const text = (pred.correct ? '✅' : '❌') + ' My C' + pred.cycle + ' XTZ prediction was ' + (pred.correct ? 'right' : 'wrong') + '!\n' +
      'Called ' + pred.direction + ' at $' + fmt(pred.priceAt, 3) + ' → $' + fmt(nowPrice, 3) + '\n' +
      'Overall: ' + accuracy + '% accuracy (' + stats.correct + '/' + stats.total + ')' +
      (stats.streak > 1 ? ' 🔥' + stats.streak + ' streak' : '') +
      '\n\nhttps://tezos.systems';
    const url = 'https://x.com/intent/tweet?text=' + encodeURIComponent(text);
    window.open(url, '_blank', 'width=550,height=420');
  });

  // Auto-dismiss after 15s
  setTimeout(() => {
    if (toast.parentNode) {
      toast.classList.remove('visible');
      setTimeout(() => toast.remove(), 300);
    }
  }, 15000);
}

// ─── Alert Check ──────────────────────────────────────────────────────────────
function checkAlerts(price) {
  const alerts = loadAlerts();
  const remaining = [];
  for (const a of alerts) {
    const hit = (a.direction === 'above' && price >= a.target) ||
                (a.direction === 'below' && price <= a.target);
    if (hit) {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(`XTZ Price Alert`, {
          body: `XTZ ${a.direction === 'above' ? 'reached' : 'dropped to'} $${fmt(price, 3)} (target: $${fmt(a.target, 3)})`,
          icon: '/icon-192.png'
        });
      }
    } else {
      remaining.push(a);
    }
  }
  saveAlerts(remaining);
}

// ─── Styles ───────────────────────────────────────────────────────────────────
function injectStyles() {
  if (document.getElementById('pi-styles')) return;
  const s = document.createElement('style');
  s.id = 'pi-styles';
  s.textContent = `
    #${SECTION_ID} {
      max-width: 1200px;
      margin: 0 auto 1.5rem;
      padding: 0 2rem;
    }
    #${SECTION_ID} .section-header {
      margin-bottom: 10px;
    }
    #${SECTION_ID} .section-title {
      margin: 0;
    }
    .pi-card {
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid rgba(255, 255, 255, 0.06);
      border-radius: 16px;
      padding: 20px 24px 16px;
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
    }
    .pi-header {
      display: flex;
      align-items: baseline;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    .pi-price {
      font-family: 'Orbitron', monospace;
      font-size: 28px;
      font-weight: 700;
      color: var(--text-primary);
      font-variant-numeric: tabular-nums;
    }
    .pi-change {
      font-family: 'Orbitron', monospace;
      font-size: 14px;
      font-weight: 600;
      padding: 3px 10px;
      border-radius: 999px;
    }
    .pi-change.up { color: #00ff88; background: rgba(0,255,136,0.1); }
    .pi-change.down { color: #ff5d6f; background: rgba(255,93,111,0.1); }
    .pi-stats-row {
      display: flex;
      gap: 20px;
      font-size: 12px;
      color: var(--text-secondary);
      margin-bottom: 12px;
      flex-wrap: wrap;
    }
    .pi-stats-row span { font-variant-numeric: tabular-nums; }
    .pi-stats-row .pi-label { opacity: 0.6; margin-right: 4px; }
    .pi-narrative {
      font-size: 13px;
      line-height: 1.6;
      color: var(--text-secondary);
      border-left: 2px solid rgba(0, 212, 255, 0.3);
      padding-left: 12px;
      margin-bottom: 14px;
    }
    .pi-predict {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .pi-predict-label {
      font-size: 11px;
      color: var(--text-secondary);
      font-family: 'Orbitron', monospace;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .pi-btn {
      font-family: 'Orbitron', monospace;
      font-size: 11px;
      letter-spacing: 0.05em;
      padding: 6px 16px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
      transition: all 0.2s ease;
    }
    .pi-btn:hover { border-color: var(--accent); color: var(--accent); }
    .pi-btn.active-higher { border-color: #00ff88; color: #00ff88; background: rgba(0,255,136,0.08); pointer-events: none; }
    .pi-btn.active-lower { border-color: #ff5d6f; color: #ff5d6f; background: rgba(255,93,111,0.08); pointer-events: none; }
    .pi-streak {
      font-size: 11px;
      color: var(--text-secondary);
      margin-left: auto;
      font-variant-numeric: tabular-nums;
    }
    .pi-streak .fire { color: #f0c040; }
    .pi-alert-row {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid rgba(255,255,255,0.04);
    }
    .pi-alert-input {
      font-family: 'Orbitron', monospace;
      font-size: 12px;
      width: 80px;
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: rgba(255,255,255,0.03);
      color: var(--text-primary);
      outline: none;
    }
    .pi-alert-input:focus { border-color: var(--accent); }
    .pi-alert-input::placeholder { color: var(--text-secondary); opacity: 0.4; }
    .pi-alert-count {
      font-size: 10px;
      color: var(--text-secondary);
      opacity: 0.5;
    }
    @media (max-width: 600px) {
      .pi-price { font-size: 22px; }
      .pi-stats-row { gap: 12px; font-size: 11px; }
      .pi-predict { gap: 6px; }
      .pi-alert-row { flex-wrap: wrap; }
    }
  `;
  document.head.appendChild(s);
}

// ─── Build DOM ────────────────────────────────────────────────────────────────
function renderReading(section) {
  const { usd: price, usd_24h_change: change24h, usd_market_cap: marketCap, usd_24h_vol: volume } = quote || {};
  const cycle = currentCycle;
  const stats = lastStats;
  const hasPrice = hasPositiveNumber(price);
  const changeClass = !Number.isFinite(change24h) ? '' : change24h >= 0 ? 'up' : 'down';
  const changeSign = change24h >= 0 ? '+' : '';
  const narrative = generateNarrative(price, change24h);
  const existingPred = getCurrentPrediction(cycle);
  const predStats = loadStats();
  const streakEmoji = predStats.streak >= 7 ? '🔥🔥' : predStats.streak >= 3 ? '🔥' : '';
  const alerts = loadAlerts();
  const canPredict = hasPrice && !stale && cycle && !existingPred;
  const apy = stats?.stakeAPY;
  const marketCapText = hasPositiveNumber(marketCap)
    ? (marketCap >= 1e9 ? fmt(marketCap/1e9, 2) + 'B' : fmt(marketCap/1e6, 0) + 'M')
    : '—';
  const volumeText = Number.isFinite(volume) && volume >= 0 ? '$' + fmt(volume/1e6, 1) + 'M' : '—';
  const stakingText = Number.isFinite(stats?.stakingRatio) && stats.stakingRatio >= 0 ? fmt(stats.stakingRatio, 1) + '%' : '—';
  const apyText = Number.isFinite(apy) && apy >= 0 ? '~' + fmt(apy, 1) + '%' : '—';

  quietlySyncHtml(section, `
    <div class="section-header">
      <h2 class="section-title">💰 Price Intelligence</h2>
    </div>
    <div class="pi-card">
      <div class="pi-header">
        <span class="pi-price">${hasPrice ? '$' + fmt(price, 3) : 'Price unavailable'}</span>
        <span class="pi-change ${changeClass}">${hasPrice && Number.isFinite(change24h) ? changeSign + fmt(change24h, 1) + '%' : '—'}</span>
      </div>
      <div class="pi-stats-row">
        <span><span class="pi-label">MCap</span>${marketCapText}</span>
        <span><span class="pi-label">24h Vol</span>${volumeText}</span>
        ${stakingText === '—' ? '' : `<span><span class="pi-label">Staking</span>${stakingText}</span>`}
        ${apyText === '—' ? '' : `<span><span class="pi-label">APY</span>${apyText}</span>`}
      </div>
      <div class="pi-narrative">${narrative}</div>
      <div class="pi-predict">
        <span class="pi-predict-label">${cycle ? 'C' + cycle : 'Cycle'} prediction:</span>
        <button class="pi-btn${existingPred?.direction === 'higher' ? ' active-higher' : ''}" id="pi-btn-higher" ${canPredict ? '' : 'disabled'}>📈 Higher</button>
        <button class="pi-btn${existingPred?.direction === 'lower' ? ' active-lower' : ''}" id="pi-btn-lower" ${canPredict ? '' : 'disabled'}>📉 Lower</button>
        <span class="pi-streak">
          ${predStats.total > 0 ? `${predStats.correct}/${predStats.total} (${Math.round(predStats.correct/predStats.total*100)}%)` : ''}
          ${streakEmoji ? `<span class="fire">${streakEmoji} ${predStats.streak}</span>` : ''}
        </span>
      </div>
      <div class="pi-alert-row">
        <span class="pi-predict-label" style="font-size:10px">Alert at $</span>
        <input class="pi-alert-input" type="number" step="0.01" placeholder="0.00" id="pi-alert-price" ${hasPrice && !stale ? '' : 'disabled'}>
        <button class="pi-btn" id="pi-alert-set" style="padding:4px 10px;font-size:10px" ${hasPrice && !stale ? '' : 'disabled'}>Set</button>
        <span class="pi-alert-count">${alerts.length}/5 active</span>
      </div>
    </div>
  `);
}

function bindControls(section) {
  const btnHigher = section.querySelector('#pi-btn-higher');
  const btnLower = section.querySelector('#pi-btn-lower');
  const btnAlert = section.querySelector('#pi-alert-set');
  const alertInput = section.querySelector('#pi-alert-price');

  for (const [button, direction] of [[btnHigher, 'higher'], [btnLower, 'lower']]) {
    button.addEventListener('click', () => {
      if (!stale && currentCycle && currentPrice && makePrediction(currentCycle, direction, currentPrice)) {
        renderReading(section);
      }
    });
  }

  btnAlert.addEventListener('click', () => {
    if (stale || !currentPrice) return;
    const target = parseFloat(alertInput.value);
    if (!target || target <= 0) return;
    const alerts = loadAlerts();
    if (alerts.length >= 5) return;
    const direction = target > currentPrice ? 'above' : 'below';
    alerts.push({ target, direction, created: Date.now() });
    saveAlerts(alerts);
    alertInput.value = '';
    section.querySelector('.pi-alert-count').textContent = `${alerts.length}/5 active`;
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  });
}

// ─── Public API ───────────────────────────────────────────────────────────────
export async function initPriceIntelligence(stats) {
  if (document.getElementById(SECTION_ID)) return;
  injectStyles();
  const pendingSection = document.createElement('section');
  pendingSection.id = SECTION_ID;
  pendingSection.className = 'price-intelligence-section';
  pendingSection.setAttribute('aria-busy', 'true');
  pendingSection.innerHTML = `<div class="section-header"><h2 class="section-title">Market Watch</h2></div><div class="pi-card">${loadingRows('Reading market data', 8)}</div>`;
  const anchor = document.getElementById('live-head');
  if (anchor) anchor.after(pendingSection);
  else document.querySelector('main')?.prepend(pendingSection);

  // Get price data from CoinGecko (via shared price.js cache)
  lastStats = stats || {};
  try {
    const data = await withTimeout(fetchXTZPrice(), PRICE_FETCH_TIMEOUT_MS);
    if (hasPositiveNumber(data?.usd)) quote = data;
  } catch (_) {}

  // Get cycle
  let cycle = stats?.cycle || 0;
  if (!cycle) {
    try {
      // Use Octez RPC instead of TzKT
      const meta = await withTimeout(
        fetch(`${API_URLS.octez}/chains/main/blocks/head/metadata`).then(r => r.json()),
        PRICE_FETCH_TIMEOUT_MS
      );
      cycle = meta?.level_info?.cycle || 0;
    } catch (_) {}
  }

  function finishInitialReading() {
    if (!pendingSection.isConnected) return;
    if (document.visibilityState !== 'visible') {
      document.addEventListener('visibilitychange', finishInitialReading, { once: true });
      return;
    }
    currentCycle = Number(lastStats.cycle || cycle);
    pendingSection.removeAttribute('aria-busy');
    updatePriceIntelligence(lastStats, quote?.usd, quote);
    bindControls(pendingSection);
  }
  finishInitialReading();
}

// Refresh from the full-precision price source. A stats refresh alone cannot
// change the quote timestamp, dismiss an outage or invent a 24h change.
export function updatePriceIntelligence(stats, xtzPrice, reading) {
  const section = document.getElementById(SECTION_ID);
  if (!section || document.visibilityState !== 'visible') return;
  if (stats) lastStats = stats;
  if (hasPositiveNumber(stats?.cycle)) currentCycle = Number(stats.cycle);
  const fresh = hasPositiveNumber(xtzPrice);
  if (fresh) {
    currentPrice = Number(xtzPrice);
    quote = { ...reading, usd: currentPrice, observedAt: reading?.observedAt ?? Date.now() };
    stale = false;
  } else if (reading === null) {
    stale = true;
  }
  if (section.hasAttribute('aria-busy')) return;
  if (!stale && currentPrice && currentCycle) resolvePredictions(currentCycle, currentPrice);
  if (fresh) checkAlerts(currentPrice);
  renderReading(section);
}

document.addEventListener('tezos-price-reading', ({ detail }) => updatePriceIntelligence(null, detail?.usd, detail));
