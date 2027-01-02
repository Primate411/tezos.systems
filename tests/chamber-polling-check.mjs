import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { loadModule } from './lib/browser-source-vm.mjs';
import vm from 'node:vm';
import { CHAMBER_FEATURES } from '../js/core/chamber-features.mjs';
import { ETHERLINK_ROLLUP_ADDRESS } from '../js/core/block-story.mjs';
import * as record from '../js/core/governance-record.mjs';
import { ballotProposal, proposalInfo, proposalOperationRows, proposalRace, proposalSupporters, supportPercent } from '../js/core/proposal-race.mjs';

const ROOT = new URL('../', import.meta.url);

// Rooms share these real helpers; the stubs below still win where a check needs one.
const SHARED_ROOM_HELPERS = await loadModule('js/core/utils.js',
  'numeric, firstNumeric, firstText, groupDigits, directionClass, dispatchHotSignal: () => {}');
const VOTE_HELPERS = await loadModule('js/core/liquidity-baking-vote.js', 'voteFromToggle, bakerName, formatAge');
const PAGE_SCROLL = { createPageScrollLock: () => ({ lock() {}, unlock() {} }) };

async function loadBrowserModule(relativePath, exposure, globals = {}) {
  let source = await fs.readFile(new URL(relativePath, ROOT), 'utf8');
  source = source
    .replace(/^import\s+[^;]+;\s*$/gm, '')
    .replace(/^export\s+\{[^;]+\}(?:\s+from\s+['"][^'"]+['"])?;\s*$/gm, '')
    .replace(/\bexport\s+(?=(?:async\s+)?function\b|(?:const|let|class)\b)/g, '');
  source += `\nglobalThis.__pollingCheck = { ${exposure} };\n`;
  const context = vm.createContext({
    ...SHARED_ROOM_HELPERS,
    ...VOTE_HELPERS,
    ...PAGE_SCROLL,
    console,
    AbortSignal,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    API_URLS: { tzkt: 'https://example.test/v1' },
    fetchWithDeadline: async (url, options, _timeout, consume) => consume(await globals.fetch(url, options)),
    loadDataAsset: async () => ({}),
    escapeHtml: (value) => String(value ?? ''),
    formatFreshnessStamp: () => 'fresh',
    formatMutez: (value) => String(value ?? 0),
    matchesTextQuery: () => true,
    setDataFreshnessState: () => {},
    wireChamberLauncher: () => {},
    quietlyMutate: (_node, mutate) => mutate(),
    quietlySyncElement: () => {},
    quietlySyncHtml: () => {},
    activateChamberDialog: () => {},
    deactivateChamberDialog: () => {},
    // First-paint frames are data; polling never reads them.
    noProposalsPlan: null, oneProposalPlan: null, proposalsPlan: null, ballotPlan: null, betweenPlan: null,
    window: { CustomEvent: class CustomEvent {}, dispatchEvent() {} },
    document: {
      hidden: false,
      querySelector: () => null,
      getElementById: () => null,
      addEventListener() {},
      removeEventListener() {},
      documentElement: { style: {} },
      body: { style: {} }
    },
    localStorage: { getItem: () => null, setItem() {} },
    ...globals
  });
  new vm.Script(source, { filename: relativePath }).runInContext(context);
  return { api: context.__pollingCheck, context };
}

async function checkChamberCoverage() {
  // Require a decision about refresh ownership whenever a new room is added.
  const shared = {
    pulse: 'CHAMBER_REFRESH_MS', tezosx: 'CHAMBER_REFRESH_MS', 'staking-chamber': 'MOVES_REFRESH_MS',
    chamber: 'CHAMBER_PERIOD_REFRESH_MS', 'ledger-flow': 'LEDGER_REFRESH_MS', domains: 'CHAMBER_REFRESH_MS',
    maxis: 'MAXIS_REFRESH_MS', tezoscrp: 'ARCHIVE_CHECK_MS', ctez: 'CTEZ_REFRESH_MS',
    history: 'HISTORY_REFRESH_MS', anthology: 'refreshAnthology'
  };
  const dedicated = {
    capital: 'startRefreshTimer', ecosystem: 'startRefreshTimer', minerals: 'startRefreshTimer',
    metals: 'startRefreshTimer', uranium: 'startRefreshTimer', whales: 'LIVE_REFRESH_MS',
    leaderboard: 'BAKER_DIRECTORY_REFRESH_MS', tz4: 'MODAL_REFRESH_MS', 'l2-governance': 'CHAMBER_REFRESH_MS',
    'liquidity-baking': 'LB_LIVE_REFRESH_MS', funding: 'refreshCommunityFunding',
    health: 'CHAMBER_REFRESH_INTERVAL', my: 'ACTIVE_VIEW_REFRESH_MS'
  };
  assert.deepEqual([...Object.keys(shared), ...Object.keys(dedicated), 'chambers'].sort(), Object.keys(CHAMBER_FEATURES).sort());
  for (const [id, room] of Object.entries(CHAMBER_FEATURES)) {
    const source = await fs.readFile(new URL('js/core/' + room.modulePath, ROOT), 'utf8');
    if (id === 'chambers') {
      assert.match(source, /openStandaloneDirectory[\s\S]*initLazyChamberLaunchers\(\)/);
      assert.match(source, /directoryClocks.set\(entryId, startChamberPolling\([\s\S]*?rect.bottom > 0 && rect.top < innerHeight[\s\S]*?refresh: module.refreshChamberPreview/);
      assert.match(source, /for \(const stop of directoryClocks.values\(\)\) stop\(\)/);
      continue;
    }
    assert.match(source, /quietly(SyncHtml|SyncElement|Mutate)\(/, id + ' needs quiet reconciliation');
    assert(source.includes(shared[id] || dedicated[id]), id + ' lost its refresh path');
    if (shared[id]) {
      assert.match(source, /startChamberPolling\(\{/, id + ' must use the visible-room clock');
      assert.match(source, /isCurrent\(\)/, id + ' must check the result is still current');
    } else {
      assert.match(source, /setInterval\(/, id);
      assert.match(source, /document\.(visibilityState|hidden)/, id);
      assert.match(source, /visibilitychange/, id + ' needs a visibility catch-up');
    }
  }
  const reading = await fs.readFile(new URL('js/ui/chamber-reading.js', ROOT), 'utf8');
  const settle = reading.slice(reading.indexOf('function settleChangedValues'), reading.indexOf('function stopValueSettles'));
  assert.match(reading, /prefers-reduced-motion: reduce/);
  assert.match(settle, /quietMotion.matches/);
  assert.match(settle, /value === old/);
  assert.match(settle, /chamber-value-settle/);
  assert.doesNotMatch(settle, /opacity:|transform:|innerHTML|scrollIntoView|\.focus\(/);
}

async function checkChamberClock() {
  const document = new EventTarget();
  const timers = new Set();
  const window = {
    setInterval(fn, ms) { assert.equal(ms, 60000); timers.add(fn); return fn; },
    clearInterval(fn) { timers.delete(fn); }
  };
  function visibility(state) {
    document.visibilityState = state;
    document.dispatchEvent(new Event('visibilitychange'));
  }
  visibility('hidden');
  const { api } = await loadBrowserModule('js/core/chamber-polling.js', 'startChamberPolling', { document, window });
  const requests = [];
  let release;
  const stop = api.startChamberPolling({
    intervalMs: 60000, immediate: true, isOpen: () => true,
    refresh({ isCurrent }) {
      requests.push(isCurrent);
      return new Promise(resolve => { release = resolve; });
    }
  });
  assert.equal(timers.size + requests.length, 0, 'hidden at open');
  visibility('visible');
  assert.equal(timers.size, 1);
  assert.equal(requests[0](), true);
  await [...timers][0]();
  assert.equal(requests.length, 1, 'never overlap an in-flight check');
  for (let index = 0; index < 2; index++) {
    visibility('hidden');
    assert.equal(timers.size, 0);
    visibility('visible');
    assert.equal(requests[0](), false, 'never publish an old generation');
  }
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, 2, 'coalesce visibility changes into one catch-up');
  assert.equal(requests[1](), true);
  stop();
  assert.equal(requests[1](), false, 'close invalidates outstanding reads');
  release();
  visibility('visible');
  assert.equal(timers.size, 0);
  assert.equal(requests.length, 2);
}

function block(level, hash = `B${level}`) {
  return {
    level,
    hash,
    timestamp: new Date(1_700_000_000_000 + level * 8000).toISOString(),
    producer: { address: `tz1${level}`, alias: `Baker ${level}` },
    lbToggle: level % 3 === 0 ? false : level % 3 === 1 ? true : null,
    lbToggleEma: 900_000_000 + level
  };
}

async function checkLiquidityBakingIncrementalRing() {
  const requests = [];
  let incrementalCalls = 0;
  let fullCalls = 0;
  const fetch = async (url) => {
    const parsed = new URL(String(url));
    const limit = Number(parsed.searchParams.get('limit'));
    requests.push(parsed);
    if (limit === 2500) {
      fullCalls += 1;
      const head = fullCalls === 1 ? 10_000 : 10_100;
      return { ok: true, json: async () => Array.from({ length: 2500 }, (_, index) => block(head - index)) };
    }
    assert.equal(limit, 32, 'modal refresh should request only the bounded overlap page');
    incrementalCalls += 1;
    if (incrementalCalls === 1) {
      return {
        ok: true,
        json: async () => [block(10_001), block(10_000, 'B10000-reorg'), block(9999), block(9998), block(9997)]
      };
    }
    return {
      ok: true,
      json: async () => Array.from({ length: 32 }, (_, index) => block(10_100 - index))
    };
  };

  const { api } = await loadBrowserModule(
    'js/features/liquidity-baking.js',
    'fetchLiquidityBakingData',
    { fetch }
  );
  const initial = await api.fetchLiquidityBakingData(2500, { force: true });
  assert.equal(initial.blocks.length, 2500);
  assert.equal(initial.latest.level, 10_000);

  const incremental = await api.fetchLiquidityBakingData(2500, { force: true });
  assert.equal(incremental.blocks.length, 2500);
  assert.equal(incremental.latest.level, 10_001);
  assert.equal(incremental.oldest.level, 7502);
  assert.equal(incremental.blocks.find((item) => item.level === 10_000)?.hash, 'B10000-reorg');
  assert.equal(new Set(incremental.blocks.map((item) => item.level)).size, 2500);
  assert.equal(requests[1].searchParams.get('level.ge'), '9997');

  const caughtUp = await api.fetchLiquidityBakingData(2500, { force: true });
  assert.equal(caughtUp.latest.level, 10_100);
  assert.equal(caughtUp.oldest.level, 7601);
  assert.equal(fullCalls, 2, 'a missed overlap should rebuild one contiguous full window');
  assert.equal(incrementalCalls, 2);
}

async function checkLiquidityBakingRejectsPartialCanonicalWindow() {
  let canonicalCalls = 0;
  const fetch = async (url) => {
    const parsed = new URL(String(url));
    const limit = Number(parsed.searchParams.get('limit'));
    if (limit === 2500) {
      canonicalCalls += 1;
      const length = canonicalCalls === 1 ? 2500 : 500;
      return {
        ok: true,
        json: async () => Array.from({ length }, (_, index) => block(20_000 - index))
      };
    }
    assert.equal(limit, 32);
    return {
      ok: true,
      json: async () => Array.from({ length: 32 }, (_, index) => block(20_500 - index))
    };
  };

  const { api } = await loadBrowserModule(
    'js/features/liquidity-baking.js',
    'fetchLiquidityBakingData',
    { fetch }
  );
  const initial = await api.fetchLiquidityBakingData(2500, { force: true });
  assert.equal(initial.blocks.length, 2500);
  await assert.rejects(
    () => api.fetchLiquidityBakingData(2500, { force: true }),
    /only 500 of 2500 required Liquidity Baking blocks/,
    'a throttled or partial rebuild must not become the canonical sample'
  );
  const retained = await api.fetchLiquidityBakingData(2500);
  assert.equal(retained, initial, 'a failed canonical rebuild must retain the last complete 2,500-block sample');
  assert.equal(retained.latest.level, 20_000);
}

async function checkLiquidityBakingRetriesExactCanonicalWindow() {
  const requestedLimits = [];
  const retryDelays = [];
  let calls = 0;
  const fetch = async (url) => {
    const parsed = new URL(String(url));
    requestedLimits.push(Number(parsed.searchParams.get('limit')));
    calls += 1;
    if (calls === 1) return { ok: false, status: 429, headers: { get: () => '1' } };
    return {
      ok: true,
      status: 200,
      json: async () => Array.from({ length: 2500 }, (_, index) => block(30_000 - index))
    };
  };

  const { api } = await loadBrowserModule(
    'js/features/liquidity-baking.js',
    'fetchLiquidityBakingData',
    { fetch, setTimeout: (callback, delay) => { retryDelays.push(delay); callback(); return 0; } }
  );
  const result = await api.fetchLiquidityBakingData(2500, { force: true });
  assert.equal(result.blocks.length, 2500);
  assert.deepEqual(requestedLimits, [2500, 2500], 'a throttled canonical request must retry the complete window');
  assert.deepEqual(retryDelays, [1000], 'a bounded retry should honor TzKT Retry-After');
}

async function checkLiquidityBakingRetriesExactIncrementalWindow() {
  const requests = [];
  const retryDelays = [];
  let incrementalCalls = 0;
  const fetch = async (url) => {
    const parsed = new URL(String(url));
    requests.push(parsed);
    const limit = Number(parsed.searchParams.get('limit'));
    if (limit === 2500) {
      return {
        ok: true,
        status: 200,
        json: async () => Array.from({ length: 2500 }, (_, index) => block(50_000 - index))
      };
    }
    incrementalCalls += 1;
    if (incrementalCalls === 1) {
      return { ok: false, status: 429, headers: { get: () => '0.25' } };
    }
    return {
      ok: true,
      status: 200,
      json: async () => [block(50_001), block(50_000), block(49_999), block(49_998), block(49_997)]
    };
  };

  const { api } = await loadBrowserModule(
    'js/features/liquidity-baking.js',
    'fetchLiquidityBakingData',
    { fetch, setTimeout: (callback, delay) => { retryDelays.push(delay); callback(); return 0; } }
  );
  await api.fetchLiquidityBakingData(2500, { force: true });
  const result = await api.fetchLiquidityBakingData(2500, { force: true });
  assert.equal(result.latest.level, 50_001);
  const incrementalRequests = requests.slice(1);
  assert.equal(incrementalRequests.length, 2);
  assert.deepEqual(
    incrementalRequests.map((request) => request.searchParams.get('limit')),
    ['32', '32'],
    'a throttled incremental request must preserve its bounded page size'
  );
  assert.deepEqual(
    incrementalRequests.map((request) => request.searchParams.get('level.ge')),
    ['49997', '49997'],
    'a throttled incremental request must preserve its overlap filter'
  );
  assert.deepEqual(retryDelays, [250], 'an incremental retry should honor a fractional Retry-After value');
}

async function checkLiquidityBakingRetainsLastGoodAfterRetryExhaustion() {
  const requests = [];
  const retryDelays = [];
  let calls = 0;
  const fetch = async (url) => {
    const parsed = new URL(String(url));
    requests.push(parsed);
    calls += 1;
    if (calls === 1) {
      return {
        ok: true,
        status: 200,
        json: async () => Array.from({ length: 2500 }, (_, index) => block(40_000 - index))
      };
    }
    return { ok: false, status: 503, headers: { get: () => null } };
  };

  const { api } = await loadBrowserModule(
    'js/features/liquidity-baking.js',
    'fetchLiquidityBakingData',
    { fetch, setTimeout: (callback, delay) => { retryDelays.push(delay); callback(); return 0; } }
  );
  const initial = await api.fetchLiquidityBakingData(2500, { force: true });
  await assert.rejects(
    () => api.fetchLiquidityBakingData(2500, { force: true }),
    /TzKT blocks HTTP 503/,
    'a repeatedly throttled incremental refresh should fail after bounded retries'
  );
  const retained = await api.fetchLiquidityBakingData(2500);
  assert.equal(retained, initial, 'retry exhaustion must retain the complete last-good window');
  assert.equal(retained.blocks.length, 2500);
  const incrementalRequests = requests.slice(1);
  assert.equal(incrementalRequests.length, 3);
  assert.deepEqual(incrementalRequests.map((request) => request.searchParams.get('limit')), ['32', '32', '32']);
  assert.deepEqual(incrementalRequests.map((request) => request.searchParams.get('level.ge')), ['39997', '39997', '39997']);
  assert.deepEqual(retryDelays, [900, 1800], 'retryable failures should stop after two bounded backoff delays');
}

async function checkLiquidityBakingCoalescesWindowRequests() {
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const fetch = async () => {
    calls += 1;
    await gate;
    return {
      ok: true,
      status: 200,
      json: async () => Array.from({ length: 2500 }, (_, index) => block(60_000 - index))
    };
  };

  const { api } = await loadBrowserModule(
    'js/features/liquidity-baking.js',
    'fetchLiquidityBakingData',
    { fetch }
  );
  const first = api.fetchLiquidityBakingData(2500, { force: true });
  const second = api.fetchLiquidityBakingData(2500, { force: true });
  await Promise.resolve();
  assert.equal(calls, 1, 'concurrent launcher/modal reads should share one canonical LB window request');
  release();
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.equal(firstResult, secondResult, 'coalesced LB window readers should receive the same summary object');
  assert.equal(firstResult.blocks.length, 2500);
}

async function checkMissingChamberSignals() {
  const { api: lb } = await loadBrowserModule('js/features/liquidity-baking.js',
    'summarizeBlocks, liquidityReading, emaDisplay, calculateEmaDrift, renderBakerRows', {
      renderChamberRows: (key, rows, { limit = 8, noun }) => ({ rows: rows.join(''), more: rows.length > limit ? `Show all ${rows.length} ${noun}` : '' })
    });
  const missing = { ...block(101), lbToggleEma: null };
  const unknown = lb.summarizeBlocks([missing, block(100)]);
  assert.equal(unknown.emaPct, null);
  assert.equal(unknown.disabled, null);
  assert.equal(lb.liquidityReading(unknown).state, 'unavailable');
  assert.equal(lb.emaDisplay(unknown).tone, 'unknown');
  assert.equal(lb.calculateEmaDrift(unknown.blocks), null, 'a missing EMA cannot contribute a zero to the drift');
  for (const [value, disabled] of [[0, false], [1_000_000_000, true]]) {
    assert.equal(lb.summarizeBlocks([{ ...missing, lbToggleEma: value }]).disabled, disabled);
  }
  const sample = lb.summarizeBlocks(Array.from({ length: 65 }, (_, n) =>
    ({ ...block(100 - n), producer: { address: `tz1Baker${n}` } })));
  const markup = lb.renderBakerRows(sample.bakerSummary.bakers);
  assert.equal((markup.match(/data-lb-baker=/g) || []).length, 65, 'every baker in the sample stays reachable');
  assert.match(markup, /Show all 65 bakers/);

  const { api: tz4 } = await loadBrowserModule('js/features/tz4-adoption.js',
    'enrichBakers, summarize, renderPendingQueueRows');
  const bakers = [{ address: 'tz1Baker', bakingPower: 10 }];
  const ops = [{ sender: { address: 'tz1Baker' }, activationCycle: 124 }];
  const unreadable = tz4.summarize(tz4.enrichBakers(bakers, ops, null), null);
  assert.equal(unreadable.pendingCount, null);
  assert.equal(unreadable.notYetCount, null);
  assert.match(tz4.renderPendingQueueRows(unreadable.pendingQueue, unreadable.pendingCount), /unknown/i);
  const known = tz4.summarize(tz4.enrichBakers(bakers, ops, 123), 123);
  assert.equal(known.pendingCount, 1);
  assert.equal(known.notYetCount, 0);
}

async function checkLiquidityBakingRecentSwitcherSummary() {
  const producer = (address, alias) => ({ address, alias });
  const sampleBlock = (level, address, alias, lbToggle) => ({
    level,
    hash: `B${level}`,
    timestamp: new Date(Date.now() - (100 - level) * 6000).toISOString(),
    producer: producer(address, alias),
    lbToggle,
    lbToggleEma: 1_030_000_000 - (100 - level) * 50_000
  });
  const changing = [
    sampleBlock(100, 'tz1SwitcherA', 'Switcher A', false),
    sampleBlock(99, 'tz1SwitcherB', 'Switcher B', true),
    sampleBlock(98, 'tz1SwitcherC', 'Switcher C', null),
    sampleBlock(97, 'tz1SwitcherA', 'Switcher A', true),
    sampleBlock(96, 'tz1SwitcherB', 'Switcher B', false),
    sampleBlock(95, 'tz1SwitcherC', 'Switcher C', true),
    sampleBlock(94, 'tz1SwitcherA', 'Switcher A', null),
    sampleBlock(93, 'tz1SwitcherC', 'Switcher C', false)
  ];
  const stable = [
    sampleBlock(100, 'tz1StableA', 'Stable A', false),
    sampleBlock(99, 'tz1StableB', 'Stable B', true),
    sampleBlock(98, 'tz1StableA', 'Stable A', false),
    sampleBlock(97, 'tz1StableB', 'Stable B', true)
  ];
  const { api } = await loadBrowserModule(
    'js/features/liquidity-baking.js',
    'recentUniqueVoteChanges, renderEntrySwitcherStrip, summarizeBlocks'
  );
  const switchers = api.recentUniqueVoteChanges(changing);
  assert.deepEqual(Array.from(switchers, (change) => change.address), ['tz1SwitcherA', 'tz1SwitcherB', 'tz1SwitcherC']);
  assert.equal(switchers[0].level, 100, 'a repeatedly switching baker should keep only its newest switch event');
  assert.equal(switchers[0].from.key, 'on');
  assert.equal(switchers[0].to.key, 'off');
  const changingMarkup = api.renderEntrySwitcherStrip(api.summarizeBlocks(changing));
  assert.match(changingMarkup, /data-lb-switcher-count="3"/);
  assert.match(changingMarkup, /data-quiet-key="lb-entry-switch:tz1SwitcherA"/);
  assert.match(changingMarkup, /Switcher A[\s\S]*ON[\s\S]*OFF/);
  const stableMarkup = api.renderEntrySwitcherStrip(api.summarizeBlocks(stable));
  assert.match(stableMarkup, /data-lb-switcher-count="0"/);
  assert.match(stableMarkup, /No vote changes in this 4-block/);
}

function consensusOperation(id, level, { bls = true } = {}) {
  return {
    id,
    level,
    hash: `op${id}`,
    counter: id,
    timestamp: new Date(1_700_000_000_000 + level * 1000).toISOString(),
    sender: { address: `tz1sender${id}` },
    publicKey: bls ? `BLpk${id}` : `edpk${id}`,
    publicKeyHash: bls ? `tz4${id}` : `tz1${id}`,
    activationCycle: 100 + id,
    status: 'applied'
  };
}

async function checkTz4PagedAndIncrementalHistory() {
  const operationRequests = [];
  let delegateRequests = 0;
  let headRequests = 0;
  let headFails = false;
  const fetchWithRetry = async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname.endsWith('/head')) {
      headRequests += 1;
      if (headFails) throw new Error('head unavailable');
      return { cycle: 11, timestamp: '2026-08-01T12:00:00Z' };
    }
    if (parsed.pathname.endsWith('/delegates')) {
      delegateRequests += 1;
      return [{ address: `tz1baker${delegateRequests}`, bakingPower: 1, consensusAddress: 'tz4baker' }];
    }
    assert(parsed.pathname.endsWith('/operations/update_consensus_key'));
    operationRequests.push(parsed);
    const minLevel = parsed.searchParams.get('level.ge');
    if (minLevel !== null) {
      return [consensusOperation(1002, 1002), consensusOperation(1003, 1003)];
    }
    const offset = Number(parsed.searchParams.get('offset'));
    if (offset === 0) {
      return Array.from({ length: 1000 }, (_, index) => consensusOperation(index + 1, index + 1, { bls: index % 500 === 0 }));
    }
    if (offset === 1000) return [consensusOperation(1001, 1001, { bls: false }), consensusOperation(1002, 1002)];
    throw new Error(`unexpected operation offset ${offset}`);
  };

  const { api } = await loadBrowserModule(
    'js/features/tz4-adoption.js',
    'fetchConsensusKeyUpdates, fetchActiveBakers, fetchTz4AdoptionData, getCoverage: () => _tz4OperationCoverage',
    { fetchWithRetry }
  );
  const initial = await api.fetchConsensusKeyUpdates();
  assert.deepEqual(Array.from(initial, (operation) => operation.id), [1, 501, 1002], 'all BLS operations across both initial pages should be retained');
  assert.deepEqual(operationRequests.slice(0, 2).map((url) => url.searchParams.get('offset')), ['0', '1000']);
  assert.equal(api.getCoverage().mode, 'complete-paged');
  assert.equal(api.getCoverage().initialPages, 2);

  const refreshed = await api.fetchConsensusKeyUpdates({ incremental: true });
  assert.equal(refreshed.length, 4);
  assert.equal(new Set(refreshed.map((item) => item.id)).size, refreshed.length);
  assert.equal(operationRequests[2].searchParams.get('level.ge'), '938');
  assert.equal(api.getCoverage().mode, 'complete-paged-plus-overlap');

  await api.fetchActiveBakers({ cycle: 10 });
  await api.fetchActiveBakers({ cycle: 10 });
  await api.fetchActiveBakers({ cycle: 11 });
  assert.equal(delegateRequests, 2, 'active delegate snapshots should be reused inside a cycle and refreshed on rollover');

  const operationRequestCount = operationRequests.length;
  const [firstData, secondData] = await Promise.all([
    api.fetchTz4AdoptionData({ force: true }),
    api.fetchTz4AdoptionData({ force: true })
  ]);
  assert.equal(firstData, secondData, 'simultaneous launcher and room hydration should share one data result');
  assert.equal(headRequests, 1);
  assert.equal(operationRequests.length, operationRequestCount + 1, 'simultaneous hydration should share one incremental operation request');
  assert.equal(firstData.updatedAt, '2026-08-01T12:00:00.000Z', 'freshness must use the oldest complete source receipt, not wall-clock now');
  assert.equal(firstData.freshnessStatus, 'ok');

  headFails = true;
  const lastGood = await api.fetchTz4AdoptionData({ force: true });
  assert.equal(headRequests, 2);
  assert.equal(lastGood.clocks.head.observedAt, '2026-08-01T12:00:00Z');
  assert.equal(lastGood.clocks.head.status, 'last-good');
  assert.equal(lastGood.updatedAt, firstData.updatedAt, 'a head failure must not fabricate a fresh observation timestamp');
  assert.equal(lastGood.freshnessStatus, 'last-good');
}

async function checkSnapshotProjectionReceiptBinding() {
  const { api: receiptApi } = await loadBrowserModule(
    'js/core/snapshot-receipt.js',
    'assertSnapshotMatchesProjection',
    {
      sha256Text: async (value) => createHash('sha256').update(String(value)).digest('hex')
    }
  );
  const { assertSnapshotMatchesProjection } = receiptApi;
  const sourceText = '{"schemaVersion":1,"contentHash":"semantic"}\n';
  const fileSha256 = createHash('sha256').update(sourceText).digest('hex');
  const contentHash = 'a'.repeat(64);
  const snapshot = { contentHash };
  const receipt = { contentHash, fileSha256 };

  assert.equal(
    await assertSnapshotMatchesProjection(snapshot, sourceText, receipt, { label: 'Test snapshot' }),
    snapshot,
    'an exact semantic and byte receipt match should retain the parsed snapshot'
  );
  await assert.rejects(
    () => assertSnapshotMatchesProjection(
      { contentHash: 'b'.repeat(64) },
      sourceText,
      receipt,
      { label: 'Test snapshot' }
    ),
    /does not match the launcher projection content receipt/,
    'a semantically different snapshot must be rejected even when its own receipt could be valid'
  );
  await assert.rejects(
    () => assertSnapshotMatchesProjection(
      snapshot,
      `${sourceText} `,
      receipt,
      { label: 'Test snapshot' }
    ),
    /does not match the launcher projection exact-file receipt/,
    'a byte-different snapshot must be rejected even when its semantic content hash matches'
  );
  await assert.rejects(
    () => assertSnapshotMatchesProjection(snapshot, sourceText, { contentHash }, { label: 'Test snapshot' }),
    /launcher projection source receipt is incomplete/,
    'a present but incomplete projection receipt must fail closed'
  );
  assert.equal(
    await assertSnapshotMatchesProjection(snapshot, sourceText, null, { label: 'Test snapshot' }),
    snapshot,
    'an explicit Chamber open may still validate a self-receipted full snapshot when the compact projection is unavailable'
  );

  const chambers = [
    {
      path: 'js/features/capital-chamber.js',
      receipt: 'const sourceReceipt = summary?.source || null;',
      binding: "assertSnapshotMatchesProjection(snapshot, sourceText, sourceReceipt, { label: 'Capital snapshot' })",
      fetch: 'fetchCapitalSnapshot(summary)'
    },
    {
      path: 'js/features/ecosystem-chamber.js',
      receipt: 'const sourceReceipt = summary?.source || null;',
      binding: "assertSnapshotMatchesProjection(value, text, sourceReceipt, { label: 'Ecosystem snapshot' })",
      fetch: 'fetchSnapshot(summary)'
    },
    {
      path: 'js/features/minerals-chamber.js',
      receipt: 'const sourceReceipt = summary?.fullSnapshot || null;',
      binding: "assertSnapshotMatchesProjection(snapshot, text, sourceReceipt, { label: 'Minerals snapshot' })",
      fetch: 'fetchMineralsSnapshot(summary)'
    },
    {
      path: 'js/features/metals-chamber.js',
      receipt: 'const sourceReceipt = summary?.source || null;',
      binding: "assertSnapshotMatchesProjection(snapshot, sourceText, sourceReceipt, { label: 'Metals snapshot' })",
      fetch: 'fetchMetalsSnapshot(summary)'
    },
    {
      path: 'js/features/uranium-chamber.js',
      receipt: 'const sourceReceipt = summary?.source || null;',
      binding: "assertSnapshotMatchesProjection(snapshot, sourceText, sourceReceipt, { label: 'Uranium snapshot' })",
      fetch: 'fetchUraniumSnapshot(summary)'
    }
  ];
  for (const chamber of chambers) {
    const source = await fs.readFile(new URL(chamber.path, ROOT), 'utf8');
    assert(source.includes(chamber.receipt), `${chamber.path} must capture the validated launcher source receipt`);
    assert(source.includes(chamber.binding), `${chamber.path} must bind the fetched full artifact to that exact receipt`);
    assert(source.includes(chamber.fetch), `${chamber.path} must pass the locally validated summary into the full fetch`);
    assert.match(
      source,
      /catch \(error\) \{[\s\S]{0,500}return lastSnapshot;/,
      `${chamber.path} must retain the last-good full snapshot when receipt binding rejects a refresh`
    );
  }
}

async function checkSnapshotRevalidationAge() {
  for (const name of ['Capital', 'Ecosystem', 'Minerals', 'Metals', 'Uranium']) {
    const key = name.toLowerCase();
    const receipt = key === 'minerals' ? 'fullSnapshot' : 'source';
    const prefix = key === 'ecosystem' ? '' : name;
    let now = Date.parse('2026-09-02T12:00:00Z');
    let generation = 1;
    let reserialized = false;
    const checks = [];
    const reads = [];
    const document = { visibilityState: 'visible', getElementById: () => null };
    const { api, context } = await loadBrowserModule(`js/features/${key}-chamber.js`,
      `entry: refresh${name}Entry, room: refresh${name}Chamber, interval: DEFAULT_REFRESH_MS`, {
        document, Date: class extends Date { static now() { return now; } },
        versionedAsset: String, createChamberSnapshotCache: () => ({})
      });
    context[`fetch${prefix}EntrySummary`] = async () => {
      checks.push(generation);
      return { [receipt]: {
        generatedAt: new Date(generation * 60_000).toISOString(),
        contentHash: String(generation).repeat(64),
        fileSha256: reserialized ? 'f'.repeat(64) : String(generation).repeat(64)
      } };
    };
    let hide = false;
    context[`fetch${prefix}Snapshot`] = async summary => {
      reads.push(Number(summary[receipt].contentHash[0]));
      if (hide) document.visibilityState = 'hidden';
      return summary[receipt];
    };
    context.updateEntry = () => {};
    context[`sync${name}Freshness`] = () => {};
    await api.entry();
    assert.deepEqual(reads, [], name + ' must defer the full artifact until open');
    await api.room({ initial: true });
    assert.deepEqual(checks, [1], name + ' should reuse a recent launcher on first open');
    vm.runInContext('lastSnapshot = null', context);
    now += api.interval;
    generation++;
    assert.equal((await api.room({ initial: true })).contentHash, '2'.repeat(64),
      name + ' should check an expired launcher before reading the latest full artifact');

    for (const [elapsed, change] of [[10, 'none'], [api.interval, 'none'], [api.interval, 'publication'], [api.interval, 'bytes']]) {
      hide = true;
      generation++;
      const shown = await api.room();
      assert.equal(shown.contentHash, String(generation - 1).repeat(64), name + ' should queue a result received while hidden');
      const checkCount = checks.length;
      const readCount = reads.length;
      hide = false;
      if (change === 'publication') generation++;
      if (change === 'bytes') reserialized = true;
      now += elapsed;
      document.visibilityState = 'visible';
      assert.equal((await api.room()).contentHash, String(generation).repeat(64), name + ' must catch up to the latest verified publication');
      assert.equal(checks.length - checkCount, Number(elapsed >= api.interval), name + ' should only recheck an expired queued result');
      assert.equal(reads.length - readCount, Number(change !== 'none'), name + ' must only reuse an exact queued artifact');
    }
  }
}

async function checkConcurrentHistoryReceipts() {
  let now = Date.parse('2026-09-02T12:34:56.789Z');
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const { api, context } = await loadBrowserModule(
    'js/core/api.js',
    'fetchHistoricalDataReceipt, fetchSupabaseHistoryRowsReceipt, fetchSupabaseHistoryFreshness',
    {
      Date: Clock,
      console: { error() {}, warn() {}, log() {} },
      API_URLS: { tzkt: 'https://example.test/v1', octez: 'https://rpc.example.test' },
      CACHE_TTLS: { memory: 60000 }, FETCH_LIMITS: {},
      HISTORY_START: '2018-06-30T17:39:57Z',
      HISTORY_FRESHNESS_LIMITS: {},
      SUPABASE_CONFIG: { url: 'https://history.example.test', key: 'public-test-key' }
    }
  );
  const requests = [];
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let failPage = false;
  context.fetchWithRetry = async (url) => {
    const parsed = new URL(url);
    requests.push(parsed);
    await pending;
    if (parsed.searchParams.get('limit') === '1') return [{ timestamp: new Clock().toISOString() }];
    if (parsed.searchParams.get('offset') === '0') return Array.from({ length: 1000 }, (_, id) => ({ id }));
    if (failPage) throw new Error('injected second-page failure');
    return [{ id: 1000 }];
  };

  const first = api.fetchHistoricalDataReceipt('30d');
  const second = api.fetchHistoricalDataReceipt('30d');
  assert.equal(requests.length, 1, 'concurrent callers must synchronously reserve one history request');
  assert.equal(requests[0].searchParams.get('timestamp'), 'gte.2026-08-03T12:34:56.789Z', 'dedupe must not round or shorten the requested range');
  now += 90000;
  const slowJoiner = api.fetchHistoricalDataReceipt('30d');
  assert.equal(requests.length, 1, 'an in-flight request must not expire with the settled-data TTL');
  release();
  const receipts = await Promise.all([first, second, slowJoiner]);
  assert.equal(requests.length, 2, 'each history page is fetched once, not once per caller');
  assert.equal(receipts[0].rows.length, 1001, 'all callers receive the complete paginated window');
  assert.equal(receipts[0], receipts[1]);
  assert.equal(receipts[0], receipts[2]);
  assert.equal(await api.fetchHistoricalDataReceipt('30d'), receipts[0]);
  assert.equal(requests.length, 2, 'settled receipts retain their existing cache TTL');

  now += 60001;
  failPage = true;
  const failed = await Promise.all([api.fetchHistoricalDataReceipt('30d'), api.fetchHistoricalDataReceipt('30d')]);
  assert.equal(requests.length, 4, 'failure still shares a single paginated attempt');
  assert(failed.every(receipt => receipt.status === 'unavailable' && receipt.rows.length === 0), 'partial pages must never become a successful receipt');
  failPage = false;
  assert.equal((await api.fetchHistoricalDataReceipt('30d')).rows.length, 1001, 'failed history attempts must be evicted so a new call can recover');

  requests.length = 0;
  const table = await Promise.all([
    api.fetchSupabaseHistoryRowsReceipt('market_history', '7d', 'timestamp,price'),
    api.fetchSupabaseHistoryRowsReceipt('market_history', '7d', 'timestamp,price'),
    api.fetchSupabaseHistoryRowsReceipt('market_history', '24h', 'timestamp,price'),
    api.fetchSupabaseHistoryRowsReceipt('market_history', '7d', 'timestamp'),
    api.fetchSupabaseHistoryRowsReceipt('network_health_history', '7d', 'timestamp')
  ]);
  assert.equal(requests.length, 8, 'table, range, and selection stay independent while identical requests coalesce');
  assert.equal(table[0], table[1]);
  assert(table.every(receipt => receipt.rows.length === 1001));

  requests.length = 0;
  const freshness = await Promise.all([api.fetchSupabaseHistoryFreshness(), api.fetchSupabaseHistoryFreshness()]);
  assert.equal(requests.length, 5, 'concurrent freshness audits share one read per history ledger');
  assert.equal(new Set(requests.map(url => url.pathname)).size, 5);
  assert.equal(freshness[0], freshness[1]);
}

async function checkWhaleForcedRefreshCoalescing() {
  const sourceText = await fs.readFile(new URL('data/whale-watch.json', ROOT), 'utf8');
  const artifact = JSON.parse(sourceText);
  let requests = 0;
  let liveRequests = 0;
  let release;
  const liveGate = new Promise(resolve => { release = resolve; });
  const { api } = await loadBrowserModule('js/features/whale-chamber.js',
    'refreshWhaleChamber, seed: (artifact) => { lastArtifact = artifact; lastArtifactRead = Date.now(); }', {
      versionedAsset: value => value,
      createChamberSnapshotCache: () => ({ save: async () => {} }),
      GENERATED_PROOFBOOK_SCHEDULE_LABEL: '6h schedule',
      document: { visibilityState: 'visible', getElementById: () => null },
      getWhaleSnapshot: () => ({ transactions: [], delegations: [], stake: [], unstake: [] }),
      getAwakeningNotificationState: () => ({ enabled: false }),
      refreshWhaleData: async () => { liveRequests += 1; await liveGate; return {}; },
      fetch: async () => { requests += 1; return { ok: true, text: async () => sourceText }; }
    });
  api.seed(artifact);
  const ordinary = api.refreshWhaleChamber();
  const forced = api.refreshWhaleChamber({ forceArtifact: true });
  const joined = api.refreshWhaleChamber({ forceArtifact: true });
  assert.equal(requests, 0, 'forced archive reads must queue behind the active live tick');
  release();
  const results = await Promise.all([ordinary, forced, joined]);
  assert.equal(requests, 1, 'simultaneous explicit retries must share one queued archive request');
  assert.equal(liveRequests, 2, 'one normal refresh plus one forced follow-up');
  assert.equal(results[1], results[2], 'queued callers receive the same settled refresh');
  await Promise.all([api.refreshWhaleChamber({ forceArtifact: true }), api.refreshWhaleChamber({ forceArtifact: true })]);
  assert.equal(requests, 2, 'callers also coalesce when the active request is already forced');
}

async function checkSharedOctezReceipts() {
  let now = 1000000, calls = 0, hold = false;
  const waiting = [];
  class Clock extends Date { static now() { return now; } }
  const row = (version, power) => ({ address: `tz1-fixture-${version}`, bakingPower: power, software: { version } });
  const { api } = await loadBrowserModule('js/core/octez-versions.js', 'fetchOctezVersions, classifyOctezVersion', {
    ...await import('../js/core/proposal-race.mjs'),
    Date: Clock,
    fetchWithRetry: async (url, options) => {
      calls++;
      assert(url.includes('select=address,alias,bakingPower,software'));
      if (hold) return new Promise(resolve => waiting.push({ resolve, options }));
      return [row('25.1', 90), row('24.3', 10), row('', 0)];
    }
  });
  const [first, concurrent] = await Promise.all([api.fetchOctezVersions(), api.fetchOctezVersions()]);
  assert.equal(calls, 1);
  assert.equal(first, concurrent);
  assert.equal(first.latestVersion, '25.1');
  assert.equal(first.latestPowerShare, 90);
  assert.equal(first.knownBakers, 2);
  assert.equal(api.classifyOctezVersion('24.3', '25.1').state, 'issue');
  assert.equal(api.classifyOctezVersion('Unknown', '25.1').state, 'unknown');
  now += 29 * 60000;
  assert.equal(await api.fetchOctezVersions(), first);
  assert.equal(calls, 1, 'Shared software receipts preserve the 30-minute TTL');
  now += 2 * 60000;
  hold = true;
  const background = api.fetchOctezVersions();
  const interactive = api.fetchOctezVersions({ priority: 'interactive' });
  const joined = api.fetchOctezVersions({ priority: 'interactive' });
  assert.equal(waiting.length, 2, 'Interactive read can overtake background but joins existing interactive work');
  assert.equal(waiting[1].options.__tezosSystemsPriority, 'interactive');
  waiting[1].resolve([row('26.0', 100)]);
  const newest = await interactive;
  assert.equal(await joined, newest);
  waiting[0].resolve([row('25.1', 100)]);
  assert.equal(await background, newest, 'Late background result cannot overwrite newer interactive receipt');
  assert.equal((await api.fetchOctezVersions()).latestVersion, '26.0');
}

async function checkL1ProposalRace() {
  const period = { epoch: 91, index: 172, status: 'active', kind: 'proposal', totalVotingPower: 100000019, upvotesQuorum: 5 };
  const one = { hash: 'Proposal1', votingPower: 4999999, upvotes: 1 };
  const other = { hash: 'Proposal2', votingPower: 3000000, upvotes: 1 };
  const race = (...proposals) => proposalRace({ index: period.epoch, proposals, periods: [period] }, period);
  const close = race(other, one);
  assert.equal(close.leader.hash, one.hash);
  assert.equal(close.threshold, 5000000);
  assert.equal(close.gap, 1, 'Never qualify on rounded percentages');
  assert.equal(supportPercent(close.leader, close), '<5.00%');
  assert.equal(race({ ...one, votingPower: 5000000 }).gap, 0);
  assert.equal(race({ ...one, votingPower: 5000001 }).gap, 0);
  assert.equal(race(one, { ...other, votingPower: one.votingPower }).leader, null);
  assert.equal(race(one, { ...other, votingPower: null }).leader, null);
  assert.equal(race().leader, null);
  assert.equal(race({ ...one, href: 'unreviewed' }).leader.href, undefined);
  assert.equal(ballotProposal({ proposals: [one, other] }, { proposalHash: other.hash }), other);
  assert.throws(() => proposalSupporters(close, []), /do not match/);
  assert.throws(() => proposalRace({ index: 91, proposals: [one] }, { ...period, proposalsCount: 2 }), /Incomplete/);
  const operation = (proposal, hash, level) => ({
    id: level, level, period, proposal, hash, delegate: { address: 'baker' }, votingPower: one.votingPower
  });
  const pair = race(one, { ...other, votingPower: one.votingPower });
  const first = operation(one, 'op1', 50);
  const separate = proposalSupporters(pair, [first, operation(other, 'op2', 80), { ...first, duplicated: true }]);
  assert.equal(separate.length, 1);
  assert.deepEqual(proposalOperationRows(separate).map(r => r.hash), ['op2', 'op1']);
  const combined = proposalSupporters(pair, [first, operation(other, 'op1', 50)]);
  assert.deepEqual(proposalOperationRows(combined).map(r => r.proposals), [[one.hash, other.hash]]);
  const view = await fs.readFile(new URL('js/features/governance-proposals.js', ROOT), 'utf8');
  assert.match(view, /document\.visibilityState === 'visible' && root\.closest\('#chamber-modal\.active'\)/);
  assert.match(view, /window\.setInterval\(\(\) => refresh\(\), interval\)/);
  assert.match(view, /await readSupporters[\s\S]*?if \(!visible\(\)\) return;[\s\S]*?quietlySyncHtml\(root, renderResults/);
  assert.match(view, /document\.removeEventListener\('visibilitychange', onVisibility\)/);
}

async function checkBallotCoverage() {
  const chamber = await fs.readFile(new URL('js/features/chamber.js', ROOT), 'utf8');
  const controller = chamber.slice(chamber.indexOf('function startLiveBallots'), chamber.indexOf('// ─── Historical comparison'));
  assert.match(chamber, /const CHAMBER_LIVE_REFRESH_MS = 15000/);
  assert.match(controller, /setInterval\(\(\) => refresh\(\), CHAMBER_LIVE_REFRESH_MS\)/);
  assert.match(controller, /document\.visibilityState === 'visible' && panel\.closest\('#chamber-modal\.active'\)/);
  assert.match(controller, /if \(!visible\(\) \|\| pending\) return;[\s\S]*await fetchCurrentVotingPeriod\(\{ force: true \}\)/);
  assert.match(controller, /fetchBallotTimeline\(period\.index, current\)[\s\S]*if \(!current\(\)\) return;[\s\S]*paint\(\);/);
  assert.match(controller, /quietlySyncHtml\(list, markup\)/);
  assert.match(controller, /clearInterval\(timer\)[\s\S]*removeEventListener\('visibilitychange', onVisibility\)/);
  const calls = [];
  const roster = Array.from({ length: 251 }, (_, i) => ({
    delegate: { address: `tz1-${i}` }, status: i < 250 ? 'none' : 'voted_nay', votingPower: 1
  }));
  const period = { epoch: 10, totalBakers: 251, totalVotingPower: 251, ballotsQuorum: 40, yayBallots: 0, nayBallots: 1, passBallots: 0, yayVotingPower: 0, nayVotingPower: 1, passVotingPower: 0 };
  const periods = [{ ...period, index: 11, kind: 'exploration' }, { ...period, index: 13, kind: 'promotion' }];
  const ballot = { id: 1, timestamp: '2026-01-01T13:00:00Z', vote: 'nay', votingPower: 1, delegate: roster[250].delegate };
  let rows = [ballot], reads = 0;
  let fail = '';
  // The saved account is often a wallet that delegates; its baker is the one with a vote.
  const saved = { value: null };
  const { api: room } = await loadBrowserModule('js/features/governance-proposals.js', 'findMyBaker, renderTally', {
    ...record, esc: String, localStorage: { getItem: () => saved.value }
  });
  const lookups = [];
  const account = answer => async path => { lookups.push(path); if (!answer) throw new Error('offline'); return answer; };
  assert.equal(await room.findMyBaker(account({ type: 'user' })), null);
  assert.equal(lookups.length, 0, 'Nothing saved, nothing looked up');
  saved.value = 'tz1-wallet';
  assert.equal((await room.findMyBaker(account(null))).address, undefined, 'A failed lookup is not an account without a baker');
  assert.equal((await room.findMyBaker(account({ type: 'user', delegate: { address: 'tz1-7' } }))).address, 'tz1-7');
  assert.equal((await room.findMyBaker(account(null))).address, 'tz1-7', 'One good lookup lasts');
  saved.value = 'tz1-8';
  assert.equal((await room.findMyBaker(account({ type: 'delegate' }))).address, 'tz1-8');
  saved.value = 'tz1-idle';
  assert.equal((await room.findMyBaker(account({ type: 'user' }))).address, '');
  saved.value = null;
  assert.match(room.renderTally({ voted: 10, total: 10, percent: 100, missing: [], word: 'absent' }), /Every baker has taken part/);
  assert.match(room.renderTally({ voted: 9, total: 10, percent: null, word: 'still to vote' }), /9 of 10 bakers<\/p>[\s\S]*1 baker <span data-tally-word>still to vote/);
  assert.equal(room.renderTally({ voted: null, total: 10, percent: 5, word: 'absent' }), '');
  const { api } = await loadBrowserModule('js/features/chamber.js',
    'fetchEpochData, renderVoteBars, renderVoteTally, calcSupermajority, fetchBallotTimeline, ballotOperationsMatch', {
      ballotProposal, ...record, ...room,
      ensureChamberStylesheet: async () => {}, versionedAsset: String,
      fetch: async (url) => {
        const { pathname, searchParams } = new URL(url);
        if (pathname.endsWith('/epochs/10')) return { ok: true, json: () => ({ index: 10, periods }) };
        if (pathname.endsWith('/operations/ballots')) {
          reads++;
          return { ok: true, json: () => rows };
        }
        const offset = Number(searchParams.get('offset'));
        const index = pathname.split('/').at(-2);
        calls.push(`${index}/${offset}`);
        if (offset && fail === index) throw new Error('second page missing');
        const start = fail === 'duplicate' ? 0 : offset;
        return { ok: true, json: () => roster.slice(start, start + Math.min(251 - offset, 250)) };
      }
    });
  const full = await api.fetchEpochData(10);
  assert.equal(full.voters.length, 251);
  assert.deepEqual(calls.sort(), ['13/0', '13/250'], 'Read only the roster of the vote on screen');
  assert.equal(api.calcSupermajority(full.votePeriod), 0);
  assert.equal(api.ballotOperationsMatch(periods[1], roster, rows), true);
  for (const override of [{ votingPower: 2 }, { vote: 'yay' }, { period: periods[0] }, { timestamp: '' }, { delegate: roster[0].delegate }]) {
    assert.equal(api.ballotOperationsMatch(periods[1], roster, [{ ...ballot, ...override }]), false);
  }
  assert.equal(await api.fetchBallotTimeline(13, () => false), null);
  assert.equal(reads, 0, 'A hidden ballot feed must not fetch any pages');
  await api.fetchBallotTimeline(13, () => true);
  rows = [{ ...ballot, id: 3 }, ballot, { ...ballot, id: 2, timestamp: '2026-01-01T12:00:00Z' }];
  const changed = await api.fetchBallotTimeline(13, () => true);
  assert.deepEqual(Array.from(changed, row => row.id), [2, 1, 3], 'Keep the chart chronological, including same-block ties');
  await api.fetchBallotTimeline(11);
  await api.fetchBallotTimeline(11);
  assert.equal(reads, 3, 'Only completed ballot histories can reuse a cached timeline');
  assert.equal((await api.fetchEpochData(10, null, 11)).votePeriod.index, 11);
  for (fail of ['13', 'duplicate']) {
    assert.equal((await api.fetchEpochData(10)).voters, null, 'An incomplete roster must not be shown as a full one');
  }
  const archive = JSON.parse(await fs.readFile(new URL('data/governance-votes.json', ROOT)));
  const past = archive.periodVotes.find((vote) => vote.period === 13);
  assert.match(api.renderVoteTally({ voters: null, votePeriod: past }), /216 of 466 bakers · \d+\.\d% of power[\s\S]*250 bakers <span data-tally-word>absent/);
  const bar = api.renderVoteBars(past);
  assert.match(bar, /84\.3%|84\.4%/);
}

// Every past round must open, and say what happened in it.
async function checkGovernanceRecord() {
  const read = async (file) => JSON.parse(await fs.readFile(new URL(`data/${file}`, ROOT)));
  const [history, signals, careers, protocolData] = await Promise.all(['governance-votes.json', 'baker-governance-signals.json', 'maxis-careers.json', 'protocol-data.json'].map(read));
  const { api } = await loadBrowserModule('js/features/chamber.js', 'proposalLabel', { ...record, proposalInfo });
  const nameOf = (proposal) => api.proposalLabel(proposal, protocolData.protocols);
  const { rounds, empty } = record.readRounds(history, null, nameOf);
  assert.equal(rounds.length + empty, history.epochs.length, 'Every round is listed or counted as empty');
  const round = (epoch) => rounds.find((item) => item.epoch === epoch);
  assert.deepEqual([round(78).name, round(78).result, round(67).result, round(68).result, round(100).result],
    ['Seoul', 'Went live', 'Voted down', 'Too few voters', 'Too little support']);
  for (const { epoch, proposals, stages } of rounds) {
    assert.ok(proposals.every((proposal) => nameOf(proposal) && !/undefined/.test(nameOf(proposal))), `Round ${epoch} names every proposal`);
    const named = proposals.map(nameOf).filter((name) => protocolData.protocols.some((protocol) => protocol.name === name));
    assert.equal(new Set(named).size, named.length, `Round ${epoch}: only the winner may take the protocol's name`);
    const period = stages.find(({ kind }) => kind === 'proposal');
    if (period.status !== 'active') assert.ok(proposalRace({ index: epoch, proposals, periods: stages }, { ...period, epoch }, nameOf).leader, `Round ${epoch} opens in the race view`);
  }
  const closed = round(78).stages[0];
  assert.throws(() => proposalRace({ index: 78, proposals: round(78).proposals, periods: round(78).stages }, { ...closed, status: 'active', epoch: 78 }), /changed/, 'A live race that closed is not redrawn as live');
  const fresh = { ...history.epochs[78], periods: history.epochs[78].periods.slice(0, 1).map((period) => ({ ...period, status: 'active' })), status: 'proposal' };
  assert.equal(record.readRounds(history, fresh, nameOf).rounds.find((item) => item.epoch === 78).result, 'Open now', 'The live round wins over the published file');
  assert.equal(record.ballotFigures({ totalVotingPower: 1000, yayVotingPower: 799, nayVotingPower: 201, passVotingPower: 0 }), '79% yes, 100% turnout', 'A near miss never rounds up to a pass');
  const before = record.previousResult(history.epochs[78], history.epochs[78].periods.at(-1).index);
  assert.equal(before.kind, 'promotion', 'Cooldown has no result of its own');
  assert.equal(record.previousResult(history.epochs[78], closed.index), null);
  const usual = (currentBallotPeriodStreak, lifetimeBallots) => record.usualRecord({ currentBallotPeriodStreak, lifetimeBallots });
  assert.deepEqual([usual(45, 47), usual(1, 1), usual(0, 1), usual(0, 9), usual(0, 0), record.usualRecord(undefined)],
    ['Voted in 45 straight ballots', 'Voted in the last ballot', 'Voted in 1 ballot, not the last one', 'Voted in 9 ballots, not the last one', 'No finished ballot yet', '']);
  for (const [address, signal] of Object.entries(signals.records)) {
    const career = record.bakerCareer(careers.records[address], careers.periodLedger);
    let run = 0;
    while (run < career.ballots.length && career.ballots.at(-1 - run).voted) run++;
    assert.deepEqual([run, career.voted], [signal.currentBallotPeriodStreak, careers.records[address]?.completedBallotPeriodsParticipated || 0], `${address}: the marks must add up to the record beside the name`);
  }
}

// A shared card outlives the page, so it must stay true without its context.
async function checkGovernanceShareCards() {
  const { api: utils } = await loadBrowserModule('js/core/utils.js', 'formatLiveCountdown, formatUtcDateTime');
  const { api: room } = await loadBrowserModule('js/features/governance-proposals.js', 'formatProposalPower, raceSummary', { stageDates: () => 'Dec 17 – 31, 2026' });
  const { api: { proposalRaceCard, quietPeriodCard } } = await loadBrowserModule('js/features/governance-share.js',
    'proposalRaceCard, quietPeriodCard', { ...utils, ...room, supportPercent });
  const endTime = new Date(Date.now() + 76.5 * 3600000).toISOString();
  const period = { epoch: 91, index: 172, status: 'active', kind: 'proposal', totalVotingPower: 100000000, upvotesQuorum: 5, lastLevel: 199, endTime };
  const proposal = (n, votingPower) => ({ hash: `PtUnreviewedProposalHash${n}`, votingPower, upvotes: n });
  const card = (...proposals) => proposalRaceCard(proposalRace({ index: 91, proposals, periods: [period] }, period));
  const race = card(proposal(1, 4000000), proposal(2, 5000000), proposal(3, 1000000), proposal(4, 0)).details;
  assert.match(race.proposalName, /^PtUnreview….{5} is ahead$/, 'An unreviewed hash still needs a readable name');
  assert.deepEqual(Array.from(race.rows, ({ value, passed }) => [value, passed]), [['5.00%', true], ['4.00%', false], ['1.00%', false]]);
  assert.equal(race.more, '+1 more proposal');
  assert.match(race.countdown.detail, /^Estimated .+ UTC$/);
  assert.match(card().details.proposalName, /No upgrade proposed yet$/);
  assert.equal(card().details.rows.length, 0);
  assert.equal(card(proposal(1, 9), proposal(2, 9)).details.stats.length, 1, 'A tie has no lead to report');

  const cooldown = quietPeriodCard({ name: 'Vienna B', period: { kind: 'testing', lastLevel: 199, endTime } });
  assert.match(cooldown.details.countdown.label, /Promotion vote opens/, 'Cooldown decides nothing about activation');
  assert.doesNotMatch(cooldown.text, /activat/i);
  assert.match(cooldown.details.countdown.detail, /level 200$/, 'The next period starts one block later');
  const adoption = quietPeriodCard({ name: 'Vienna B', period: { kind: 'adoption', lastLevel: 199, endTime: '' } });
  assert.equal(adoption.details.countdown.value, 'Timing unavailable');
  assert.doesNotMatch(adoption.text, /undefined|NaN|Invalid/);
}

async function checkVoterAvailability() {
  let status;
  const period = { kind: 'proposal', proposalsCount: 1 };
  const { api: my } = await loadBrowserModule('js/features/my-tezos.js', 'fetchBakerVoteStatus', {
    fetchVotingStatus: async () => period,
    fetchWithRetry: async () => {
      if (!status) throw new Error('Unavailable');
      return { status };
    }
  });
  for (const kind of ['proposal', 'promotion', 'exploration']) {
    period.kind = kind;
    for (status of [undefined, 'unrecognized', 'none', kind === 'proposal' ? 'upvoted' : 'voted_pass']) {
      const vote = await my.fetchBakerVoteStatus('tz1-test');
      if (!status || status === 'unrecognized') assert.equal(vote, null, 'Unknown reads cannot establish a non-vote');
      else assert.equal(vote.voted, status !== 'none');
    }
  }

  let keys = null;
  let view = [{ int: '977' }, { prim: 'Left', args: [{ prim: 'Unit' }] }, { int: '15' }];
  const { api: l2 } = await loadBrowserModule('js/features/etherlink-governance.js',
    'hydrateBakerVoteLedgers, renderBakerVoteLedger, buildProposalState, currentVotingStorage', {
      API_URLS: { tzkt: 'https://example.test', octezMainnet: 'https://busy.test', tzktArchive: 'https://rpc.test' },
      fetchWithRetry: async (url, options) => {
        if (url.startsWith('https://rpc.test/')) {
          assert.equal(JSON.parse(options.body).view, 'get_voting_state');
          return { data: { args: view } };
        }
        if (url.includes('/bigmaps/1/keys')) return [{ key: 'candidate' }];
        if (url.includes('/bigmaps/2/keys') && keys) return keys;
        throw new Error('Unavailable');
      }
    });
  const oldStorage = { voting_context: { period_index: '966', period: { promotion: {} } } };
  const current = () => l2.currentVotingStorage({ contract: 'fast' }, oldStorage,
    { index: 977, storageIndex: 966, startLevel: 1000, endLevel: 1999 }, 1985);
  assert.equal((await current()).voting_context, null, 'a verified new proposal period supersedes dormant storage');
  view[0].int = '976';
  await assert.rejects(current(), /out of sync/, 'an old vote must stay delayed');
  view[0].int = '977';
  view[2].int = '140';
  await assert.rejects(current(), /out of sync/, 'a distant head inside the same period is insufficient');
  const proposal = { proposals: 1, upvoters_proposals: 2, max_upvotes_voting_power: '10' };
  const read = () => l2.buildProposalState({ voting_context: { period: { proposal } } });
  const track = { phase: 'promotion', promotion: { votersPtr: 2, totalCast: 0n } };
  const ledger = async (item) => (await l2.hydrateBakerVoteLedgers({ tracks: [item], updatedAt: 10 })).tracks[0];
  for (const item of [track, { phase: 'proposal', proposal: await read() }]) {
    const unknown = await ledger(item);
    assert.equal(unknown.bakerVoteCount, null);
    assert.match(l2.renderBakerVoteLedger(unknown), /receipts unavailable/i);
    assert.doesNotMatch(l2.renderBakerVoteLedger(unknown), /complete|0 baker receipts/i);
  }
  keys = [];
  assert.match(l2.renderBakerVoteLedger(await ledger(track)), /0 baker receipts · complete/);
  keys = [{ key: { key_hash: 'tz1-test' }, firstLevel: 10 }];
  assert.equal((await read()).upvoters[0].address, 'tz1-test', 'Alias failure must preserve raw voter addresses');
}

async function checkPulseReadings() {
  let source = { status: 'available', rows: [{ period_kind: 'cooldown', timestamp: new Date().toISOString() }] };
  const { api } = await loadBrowserModule('js/features/network-pulse.js', 'getDomainHistoryRows, metricPresentation, GROUPS, renderDeltaChip', {
    DOMAIN_HISTORY_TABLES: {}, HISTORY_FRESHNESS_LIMITS: {}, versionedAsset: String,
    getPulseDomainReceipt: async () => ({ sources: { governance: source } })
  });
  const metric = (key) => api.GROUPS.flatMap(group => group.metrics).find(entry => entry.key === key);
  const value = (key) => api.metricPresentation(metric(key)).value;
  await api.getDomainHistoryRows();
  assert.equal(value('ballotSplit'), 'Quiet');
  source = { status: 'unavailable', rows: [] };
  assert.equal((await api.getDomainHistoryRows()).governance.length, 1, 'Retain prior source on failure');
  assert.equal(value('ballotSplit'), 'Unavailable', 'Retained idle state is not current evidence');
  source = { status: 'available', rows: [{ period_kind: 'promotion', supermajority_pct: null, timestamp: new Date().toISOString() }] };
  await api.getDomainHistoryRows();
  assert.equal(value('ballotSplit'), 'Unavailable');
  assert.equal(value('governanceVoters'), 'Unavailable');
  const rows = [1, 0].map((days) => ({ timestamp: new Date(Date.now() - days * 86400000).toISOString(), staking_ratio: 50 }));
  assert.match(api.renderDeltaChip(metric('stakingRatio'), { stakingRatio: 51 }, rows), /\+1\.0 pp/);
}

async function checkRollupReadings() {
  const { api } = await loadBrowserModule('js/features/tezlink.js',
    'normalizeAnchor, normalizeChartRows, formatUsd, formatMs, formatGas, trendDelta, activeAccountsUrl', {
      ETHERLINK_ROLLUP_ADDRESS, URL, API_URLS: { tezlinkExplorer: 'https://explorer.etherlink.com/api/v2' }
    });
  for (const render of [api.formatGas, api.formatMs, api.formatUsd]) {
    for (const missing of [null, undefined, ' ', false]) assert.equal(render(missing), '--');
    assert.notEqual(render(0), '--');
  }
  const wrong = { address: 'sr1-other', lastCommitmentLevel: 200 };
  assert.equal(api.normalizeAnchor([wrong]), null);
  const row = api.normalizeAnchor([wrong, { address: ETHERLINK_ROLLUP_ADDRESS, lastActivity: 205, inboxLevel: 190 }]);
  assert.equal(row.level, null);
  assert.equal(row.inboxLevel, 190);
  assert.equal(api.activeAccountsUrl(Date.parse('2026-12-21T00:30Z')),
    'https://explorer.etherlink.com/stats-service/api/v1/lines/activeAccounts?resolution=DAY&from=2026-11-21&to=2026-12-20');
  const descending = [{ date: '2026-12-20', value: 110 }, { date: '2026-12-19', value: 100 }];
  assert.equal(api.trendDelta(api.normalizeChartRows(descending)).pct, 10);
}

await checkChamberCoverage();
await checkChamberClock();
await checkBallotCoverage();
await checkGovernanceRecord();
await checkVoterAvailability();
await checkPulseReadings();
await checkRollupReadings();
await checkL1ProposalRace();
await checkGovernanceShareCards();
await checkSharedOctezReceipts();
await checkWhaleForcedRefreshCoalescing();
await checkConcurrentHistoryReceipts();
await checkLiquidityBakingIncrementalRing();
await checkLiquidityBakingRejectsPartialCanonicalWindow();
await checkLiquidityBakingRetriesExactCanonicalWindow();
await checkLiquidityBakingRetriesExactIncrementalWindow();
await checkLiquidityBakingRetainsLastGoodAfterRetryExhaustion();
await checkLiquidityBakingCoalescesWindowRequests();
await checkLiquidityBakingRecentSwitcherSummary();
await checkMissingChamberSignals();
await checkTz4PagedAndIncrementalHistory();
await checkSnapshotProjectionReceiptBinding();
await checkSnapshotRevalidationAge();
console.log('chamber polling checks passed');
