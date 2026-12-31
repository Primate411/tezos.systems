import { waitForSettledAnimations } from '../lib/smoke-animation-ready.mjs';
// Browser workflows owned by activity. Shared dependencies remain explicit.
export function createActivitySmokeSuites({
  SAMPLE_ADDRESS,
  SAMPLE_ADDRESS_2,
  SAMPLE_CONTRACT,
  SAMPLE_IDLE_ADDRESS,
  assert,
  assertPromotedLauncherGeometry,
  attachIssueCollectors,
  expectCount,
  installFeatureMocks,
  log
}) {
  async function smokeLedgerFlowChamber(browser, baseUrl) {
    const issues = [];
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      serviceWorkers: 'block'
    });
    const mockState = await installFeatureMocks(context, {
      ledgerFlowMocks: true,
      whaleChamberMocks: true
    });
    await context.addInitScript(() => {
      localStorage.setItem('tezos-systems-theme', 'matrix');
      localStorage.setItem('tezos-toured', '1');
      localStorage.setItem('tezos-welcomed', '1');
      localStorage.setItem('tezos-systems-my-tezos-dismissed', '1');
      localStorage.setItem('tezos-systems-ledger-flow-window', '30d');
      localStorage.setItem('tezos-systems-ledger-flow-threshold-index', '0');
    });
    const page = await context.newPage();
    attachIssueCollectors(page, 'ledger flow chamber', issues);

    const response = await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    assert(response?.ok(), `ledger flow chamber: dashboard failed with HTTP ${response?.status()}`);
    // Exercise the independent Network Health tape before the no-Whale-poll
    // assertion, so source attribution cannot depend on dashboard boot timing.
    await page.evaluate(async () => {
      const response = await fetch('https://api.tzkt.io/v1/operations/transactions?status=applied&amount.ge=1000000000&sort.desc=id&limit=5');
      if (!response.ok || !Array.isArray(await response.json())) throw new Error('Network Health activity tape fixture unavailable');
    });
    assert(mockState.networkHealthActivityTapeRequests >= 1, 'ledger flow chamber: Network Health tape receipt was not classified');
    await page.locator('#chambers-grid > .chamber-category[data-chamber-category="people"] .chamber-category-toggle').click();
    await page.locator('#ledger-flow-entry-card.chamber-entry-wide').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('#ledger-flow-entry-card').dispatchEvent('pointerenter');
    try {
      await page.locator('#ledger-flow-entry-card .ledger-flow-entry-hero:not(.is-fallback)').waitFor({ state: 'visible', timeout: 15000 });
    } catch (error) {
      const debug = await page.evaluate(() => ({
        visible: document.visibilityState,
        entry: document.getElementById('ledger-flow-entry-card')?.textContent,
        wired: document.getElementById('ledger-flow-entry-card')?.dataset.ledgerFlowWired,
        resources: performance.getEntriesByType('resource').filter(item => /whale|ledger-flow/.test(item.name)).map(item => item.name)
      }));
      throw new Error(`Ledger Flow archive preview did not load: ${JSON.stringify(debug)}; browser issues: ${issues.join(' | ')}`, { cause: error });
    }
    const entryState = await page.locator('#ledger-flow-entry-card').evaluate((card) => ({
      hero: card.querySelector('.ledger-flow-entry-hero')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      heroHref: card.querySelector('.ledger-flow-entry-hero')?.getAttribute('href') || '',
      fallback: Boolean(card.querySelector('.ledger-flow-entry-hero.is-fallback')),
      metrics: Array.from(card.querySelectorAll('.ledger-flow-entry-metrics .chamber-entry-metric')).map((item) => (
        item.textContent?.replace(/\s+/g, ' ').trim() || ''
      )),
      shareValue: card.dataset.shareValue || '',
      freshness: card.dataset.updatedLabel || '',
      archiveState: card.querySelector('.ledger-flow-entry-state')?.textContent?.trim() || ''
    }));
    assert(!entryState.fallback, `ledger flow dashboard card: real Whale hero did not replace fallback ${JSON.stringify(entryState)}`);
    assert(/QA Baker/.test(entryState.hero) && /Second Baker/.test(entryState.hero) && /125\.0K XTZ/.test(entryState.hero), `ledger flow dashboard card: Whale hero is incomplete ${JSON.stringify(entryState)}`);
    assert(entryState.heroHref === `#ledger-flow=${encodeURIComponent(SAMPLE_ADDRESS)}`, `ledger flow dashboard card: hero route mismatch ${entryState.heroHref}`);
    assert(
      entryState.metrics.length === 4
        && /24h moves 3 ≥1,000 XTZ/.test(entryState.metrics[0])
        && /Senders 3 distinct addresses/.test(entryState.metrics[1])
        && /Recipients 3 distinct addresses/.test(entryState.metrics[2])
        && /Gross observed 210\.0K XTZ not economic volume/.test(entryState.metrics[3]),
      `ledger flow dashboard card: Whale metrics do not reconcile ${JSON.stringify(entryState.metrics)}`
    );
    assert(/Archive generated/.test(entryState.freshness) && /6h schedule/.test(entryState.freshness), `ledger flow dashboard card: freshness is not source-aware ${entryState.freshness}`);
    assert(entryState.shareValue === '3 moves ≥1,000 XTZ · loaded 24h', `ledger flow dashboard card: share headline is not measured ${entryState.shareValue}`);
    assert(entryState.archiveState === 'Complete generated archive', `ledger flow dashboard card: archive state mismatch ${entryState.archiveState}`);
    assert(mockState.whaleArtifactRequests === 1, `ledger flow dashboard card: expected one shared Whale artifact request, got ${mockState.whaleArtifactRequests}`);
    assert(mockState.whaleLiveRequests === 0, `ledger flow dashboard card: card started Whale TzKT polling (${mockState.whaleLiveRequests})`);
    assert(mockState.ledgerFlowRequests.length === 0, `ledger flow dashboard card: card fetched Ledger rows ${JSON.stringify(mockState.ledgerFlowRequests)}`);
    assert(mockState.ledgerFlowTzktRequests.length === 0, `ledger flow dashboard card: card fetched target-scoped TzKT data ${JSON.stringify(mockState.ledgerFlowTzktRequests)}`);

    await page.evaluate(() => {
      window.__ledgerFlowDashboardDocument = document;
    });
    await page.locator('#ledger-flow-entry-card .chamber-expand-cue').click();
    await page.locator('#ledger-flow-modal.active .ledger-flow-content').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForFunction(() => (
      document.querySelector('#ledger-flow-modal .ledger-flow-body')?.dataset.ledgerFlowMode === 'exact'
    ), null, { timeout: 15000 });
    assert(await page.evaluate(() => document === window.__ledgerFlowDashboardDocument), 'ledger flow chamber: opening the room reloaded the dashboard document');
    assert(mockState.whaleArtifactRequests === 1, `ledger flow chamber: room open duplicated the shared Whale artifact request (${mockState.whaleArtifactRequests})`);
    assert(!issues.some((issue) => /Ledger Flow failed AbortError/.test(issue)), `ledger flow chamber: opening from the dashboard caused a duplicate aborted load ${issues.join('\n')}`);

    const state = await page.evaluate(() => {
      const modal = document.querySelector('#ledger-flow-modal');
      const svg = modal?.querySelector('.ledger-flow-svg');
      const mapPanel = modal?.querySelector('.ledger-flow-map-panel');
      const timeline = modal?.querySelector('.ledger-flow-timeline');
      const timelineBars = Array.from(timeline?.querySelectorAll('.ledger-flow-timeline-bars li') || []);
      const edgeWidths = Array.from(modal?.querySelectorAll('.ledger-flow-edge') || [])
        .map((edge) => Number(edge.getAttribute('stroke-width') || 0))
        .filter((value) => Number.isFinite(value) && value > 0);
      const rect = svg?.getBoundingClientRect();
      const nodeBoxFitFailures = Array.from(svg?.querySelectorAll('.ledger-flow-node') || []).flatMap((node) => {
        const box = node.querySelector('rect');
        const width = Number(box?.getAttribute('width') || 0);
        return Array.from(node.querySelectorAll('.ledger-flow-node-title, .ledger-flow-node-sub'))
          .filter((text) => {
            try {
              return width > 0 && text.getComputedTextLength() > width - 24;
            } catch {
              return false;
            }
          })
          .map((text) => `${text.textContent}:${text.getComputedTextLength().toFixed(1)}/${width}`);
      });
      return {
        title: modal?.querySelector('.chamber-title')?.textContent?.trim() || '',
        reading: modal?.querySelector('[data-chamber-verdict="ledger-flow"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        origin: modal?.querySelector('details[data-quiet-key="ledger-origin"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        coverage: modal?.querySelector('.ledger-flow-coverage')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        scope: modal?.querySelector('.ledger-flow-scope')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        counterparties: modal?.querySelector('.ledger-flow-counterparty-list')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        sentEdges: modal?.querySelectorAll('.ledger-flow-edge-sent').length || 0,
        receivedEdges: modal?.querySelectorAll('.ledger-flow-edge-received').length || 0,
        firstEdges: modal?.querySelectorAll('.ledger-flow-edge-first').length || 0,
        edgeWidths,
        minWidth: Math.min(...edgeWidths),
        maxWidth: Math.max(...edgeWidths),
        rowMyTezosLinks: modal?.querySelectorAll('.ledger-flow-counterparty-list .ledger-flow-my-tezos-link[href^="#my-baker="]').length || 0,
        rowTzktLinks: modal?.querySelectorAll('.ledger-flow-counterparty-list .ledger-flow-tzkt-pill[href^="https://tzkt.io/"]').length || 0,
        nodeBoxFitFailures,
        svgWidth: rect?.width || 0,
        svgHeight: rect?.height || 0,
        mapPanelHeight: mapPanel?.getBoundingClientRect().height || 0,
        timeline: timeline?.textContent?.replace(/\s+/g, ' ').trim() || '',
        timelineBars: timelineBars.length,
        timelineEmptyBars: timelineBars.filter((item) => (
          Array.from(item.querySelectorAll('i')).every((bar) => Number.parseFloat(bar.style.height) === 0)
        )).length,
        timelineRows: timelineBars.reduce((sum, item) => {
          const match = String(item.getAttribute('aria-label') || '').match(/· ([\d,]+) transfers?$/);
          return sum + Number(String(match?.[1] || '0').replace(/,/g, ''));
        }, 0),
        horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    });
    assert(state.title === 'Ledger Flow', `ledger flow chamber: title mismatch ${state.title}`);
    assert(/[\d.]+[KM]? XTZ in, [\d.]+[KM]? XTZ out\./.test(state.reading) && /QA Baker/.test(state.reading) && /last 30 days/.test(state.reading), `ledger flow chamber: the answer must name the account, the time and both totals ${state.reading}`);
    assert(/First funded by\s*Genesis Fund/.test(state.reading) && /First tez came from/.test(state.origin) && /Genesis Fund/.test(state.origin), `ledger flow chamber: first sender missing ${state.reading} ${state.origin}`);
    assert(/^All 6 transfers from the last 30 days are counted/.test(state.coverage), `ledger flow chamber: exact coverage missing ${state.coverage}`);
    assert(/Only tez transfers that went through/.test(state.scope) && /tokens/.test(state.scope), `ledger flow chamber: scope disclosure missing ${state.scope}`);
    assert(/Second Baker/.test(state.counterparties) && /Smoke Market/.test(state.counterparties) && /Dust Tester/.test(state.counterparties), `ledger flow chamber: counterparty list incomplete ${state.counterparties}`);
    assert(state.sentEdges >= 2, `ledger flow chamber: sent edges missing ${state.sentEdges}`);
    assert(state.receivedEdges >= 2, `ledger flow chamber: received edges missing ${state.receivedEdges}`);
    assert(state.firstEdges === 1, `ledger flow chamber: first-value edge mismatch ${state.firstEdges}`);
    assert(state.maxWidth - state.minWidth >= 1.5, `ledger flow chamber: edge widths should reflect amount scale ${state.edgeWidths.join(', ')}`);
    assert(state.nodeBoxFitFailures.length === 0, `ledger flow chamber: node text overflows boxes ${state.nodeBoxFitFailures.join(', ')}`);
    assert(state.rowMyTezosLinks >= 3 && state.rowTzktLinks >= 3, `ledger flow chamber: counterparty rows missing account links ${JSON.stringify(state)}`);
    assert(state.svgWidth > 500 && state.svgHeight > 250, `ledger flow chamber: diagram dimensions too small ${state.svgWidth}x${state.svgHeight}`);
    assert(state.mapPanelHeight > 0 && state.mapPanelHeight <= 900, `ledger flow chamber: desktop map panel is not bounded ${state.mapPanelHeight}px`);
    assert((state.timeline.match(/[A-Z][a-z]{2} \d+/g) || []).length === 2, `ledger flow chamber: the time profile must show where it starts and ends ${state.timeline}`);
    assert(
      state.timelineBars >= 30
        && state.timelineBars <= 31
        && state.timelineEmptyBars > 0
        && state.timelineRows === 6,
      `ledger flow chamber: exact 30D time profile does not preserve calendar boundaries, empty buckets, and six rows ${JSON.stringify(state)}`
    );
    assert(state.horizontalOverflow <= 1, `ledger flow chamber: horizontal overflow ${state.horizontalOverflow}`);

    const initialExactRequests = mockState.ledgerFlowRequests.filter((entry) => entry.target === SAMPLE_ADDRESS);
    const exactCountRequests = initialExactRequests.filter((entry) => entry.kind === 'count');
    const exactTransferRequests = initialExactRequests.filter((entry) => entry.kind === 'transfers');
    assert(exactCountRequests.length === 1, `ledger flow chamber: exact mode did not count first ${JSON.stringify(initialExactRequests)}`);
    assert(exactTransferRequests.length === 1, `ledger flow chamber: exact mode exceeded its bounded transfer request ${JSON.stringify(initialExactRequests)}`);
    assert(initialExactRequests.indexOf(exactCountRequests[0]) < initialExactRequests.indexOf(exactTransferRequests[0]), `ledger flow chamber: exact rows started before the count ${JSON.stringify(initialExactRequests)}`);
    const exactTransferUrl = new URL(exactTransferRequests[0].url);
    assert(exactTransferUrl.searchParams.get('anyof.sender.target') === SAMPLE_ADDRESS, `ledger flow chamber: unified direction filter missing ${exactTransferRequests[0].url}`);
    assert(!exactTransferUrl.searchParams.has('sender') && !exactTransferUrl.searchParams.has('target'), `ledger flow chamber: exact request split direction filters ${exactTransferRequests[0].url}`);
    assert(exactTransferRequests[0].limit === 6 && exactTransferRequests[0].sort === 'id', `ledger flow chamber: exact request was not count-bounded ${JSON.stringify(exactTransferRequests)}`);

    const explorerRequestCounts = {
      ledger: mockState.ledgerFlowRequests.length,
      tzkt: mockState.ledgerFlowTzktRequests.length,
      artifact: mockState.whaleArtifactRequests
    };
    const defaultFirstCounterparty = await page.locator('#ledger-flow-counterparty-results .ledger-flow-counterparty-row').first().innerText();
    assert(/Second Baker/.test(defaultFirstCounterparty), `ledger flow chamber: default total sort is wrong ${defaultFirstCounterparty}`);
    await page.locator('#ledger-flow-counterparty-query').fill('dust tester');
    await page.waitForFunction(() => {
      const rows = document.querySelectorAll('#ledger-flow-counterparty-results .ledger-flow-counterparty-row');
      return rows.length === 1 && /Dust Tester/.test(rows[0]?.textContent || '');
    }, null, { timeout: 5000 });
    const filteredCounterparties = await page.locator('#ledger-flow-counterparty-results').innerText();
    assert(/1 of 1 shown/.test(filteredCounterparties) && /Dust Tester/.test(filteredCounterparties) && !/Second Baker/.test(filteredCounterparties), `ledger flow chamber: alias search did not filter the loaded set ${filteredCounterparties}`);
    await page.locator('#ledger-flow-counterparty-query').fill('');
    await page.locator('#ledger-flow-counterparty-sort').selectOption('received');
    await page.waitForFunction(() => {
      const first = document.querySelector('#ledger-flow-counterparty-results .ledger-flow-counterparty-row');
      return document.querySelector('#ledger-flow-counterparty-sort')?.value === 'received'
        && /Smoke Market/.test(first?.textContent || '');
    }, null, { timeout: 5000 });
    const receivedFirstCounterparty = await page.locator('#ledger-flow-counterparty-results .ledger-flow-counterparty-row').first().innerText();
    assert(/Smoke Market/.test(receivedFirstCounterparty), `ledger flow chamber: received sort did not reorder the loaded set ${receivedFirstCounterparty}`);
    assert(
      mockState.ledgerFlowRequests.length === explorerRequestCounts.ledger
        && mockState.ledgerFlowTzktRequests.length === explorerRequestCounts.tzkt
        && mockState.whaleArtifactRequests === explorerRequestCounts.artifact,
      `ledger flow chamber: counterparty search/sort caused a request ${JSON.stringify({
        before: explorerRequestCounts,
        ledger: mockState.ledgerFlowRequests,
        tzkt: mockState.ledgerFlowTzktRequests,
        artifact: mockState.whaleArtifactRequests
      })}`
    );
    await page.locator('#ledger-flow-counterparty-sort').selectOption('total');
    await page.waitForFunction(() => /Second Baker/.test(
      document.querySelector('#ledger-flow-counterparty-results .ledger-flow-counterparty-row')?.textContent || ''
    ), null, { timeout: 5000 });

    const sliderBefore = await page.locator('#ledger-flow-threshold').evaluate((input) => {
      const content = input.closest('.ledger-flow-content');
      input.focus({ preventScroll: true });
      content.scrollTop = Math.min(260, Math.max(0, content.scrollHeight - content.clientHeight));
      window.__ledgerFlowThresholdNode = input;
      return { scrollTop: content.scrollTop };
    });

    const thresholdReloadRequest = page.waitForRequest((candidate) => {
      const candidateUrl = new URL(candidate.url());
      return candidateUrl.origin === 'https://api.tzkt.io'
        && candidateUrl.pathname === '/v1/operations/transactions'
        && candidateUrl.searchParams.get('anyof.sender.target') === SAMPLE_ADDRESS
        && candidateUrl.searchParams.get('amount.ge') === '1000000';
    }, { timeout: 30000 });
    await page.locator('#ledger-flow-threshold').evaluate((input) => {
      input.value = '1';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert(/Counting again/.test(await page.locator('.ledger-flow-coverage').textContent()), 'ledger flow chamber: totals must say they are being counted again');
    await thresholdReloadRequest;
    await page.waitForFunction(() => {
      const coverage = document.querySelector('.ledger-flow-coverage');
      return coverage?.classList.contains('is-exact')
        && /transfers of 1 XTZ or more/.test(coverage.textContent || '');
    }, null, { timeout: 30000 });
    const sliderSettledState = await page.evaluate(() => {
      const input = document.querySelector('#ledger-flow-threshold');
      const content = input?.closest('.ledger-flow-content');
      return {
        identity: input === window.__ledgerFlowThresholdNode,
        focused: document.activeElement === input,
        scrollTop: content?.scrollTop || 0,
        threshold: document.querySelector('#ledger-flow-threshold')?.selectedOptions[0]?.textContent || ''
      };
    });
    assert(sliderSettledState.identity && sliderSettledState.focused, `ledger flow chamber: settled threshold reload replaced/focused away from its control ${JSON.stringify(sliderSettledState)}`);
    assert(Math.abs(sliderSettledState.scrollTop - sliderBefore.scrollTop) <= 2, `ledger flow chamber: settled threshold reload moved modal scroll ${JSON.stringify({ sliderBefore, sliderSettledState })}`);
    assert(sliderSettledState.threshold === '1 XTZ or more', `ledger flow chamber: threshold label mismatch ${sliderSettledState.threshold}`);

    const rollbackBefore = await page.evaluate(() => ({
      stats: document.querySelector('[data-chamber-verdict="ledger-flow"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      threshold: document.querySelector('#ledger-flow-threshold')?.selectedOptions[0]?.textContent || ''
    }));
    mockState.failLedgerFlowTarget(SAMPLE_ADDRESS);
    const failedThresholdRequest = page.waitForRequest((candidate) => {
      const candidateUrl = new URL(candidate.url());
      return candidateUrl.origin === 'https://api.tzkt.io'
        && candidateUrl.pathname === '/v1/operations/transactions/count'
        && candidateUrl.searchParams.get('anyof.sender.target') === SAMPLE_ADDRESS
        && candidateUrl.searchParams.get('amount.ge') === '1000000000';
    }, { timeout: 30000 });
    await page.locator('#ledger-flow-threshold').evaluate((input) => {
      input.value = '4';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await failedThresholdRequest;
    await page.waitForFunction(() => (
      document.querySelector('#ledger-flow-threshold')?.value === '1'
      && /still showing the last good/i.test(document.querySelector('#ledger-flow-load-status')?.textContent || '')
    ), null, { timeout: 30000 });
    const rollbackState = await page.evaluate(() => ({
      stats: document.querySelector('[data-chamber-verdict="ledger-flow"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      threshold: document.querySelector('#ledger-flow-threshold')?.selectedOptions[0]?.textContent || '',
      thresholdIndex: document.querySelector('#ledger-flow-threshold')?.value || '',
      storedThresholdIndex: localStorage.getItem('tezos-systems-ledger-flow-threshold-index')
    }));
    assert(
      rollbackState.threshold === rollbackBefore.threshold
        && rollbackState.thresholdIndex === '1'
        && rollbackState.storedThresholdIndex === '1'
        && rollbackState.stats === rollbackBefore.stats,
      `ledger flow chamber: failed threshold reload did not restore the prior control and last-good totals ${JSON.stringify({
        before: rollbackBefore,
        after: rollbackState
      })}`
    );
    const expectedThresholdFailureIssue = issues.findIndex((issue) => /Ledger Flow failed/.test(issue) && /503/.test(issue));
    if (expectedThresholdFailureIssue >= 0) issues.splice(expectedThresholdFailureIssue, 1);
    mockState.failLedgerFlowTarget('');

    mockState.failLedgerFlowTarget(SAMPLE_ADDRESS_2);
    await page.locator('#ledger-flow-input').fill(SAMPLE_ADDRESS_2);
    await page.locator('#ledger-flow-search-form button[type="submit"]').click();
    await page.waitForFunction(() => /still showing the last good/i.test(document.querySelector('#ledger-flow-load-status')?.textContent || ''), null, { timeout: 10000 });
    const lastGoodState = await page.evaluate(() => ({
      info: document.querySelector('[data-chamber-verdict="ledger-flow"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      mode: document.querySelector('#ledger-flow-modal .ledger-flow-body')?.dataset.ledgerFlowMode || '',
      status: document.querySelector('#ledger-flow-load-status')?.textContent?.replace(/\s+/g, ' ').trim() || ''
    }));
    assert(/QA Baker/.test(lastGoodState.info) && lastGoodState.mode === 'exact', `ledger flow chamber: failed load displaced last-good view ${JSON.stringify(lastGoodState)}`);
    assert(/Could not load/.test(lastGoodState.status), `ledger flow chamber: failed load did not explain last-good retention ${lastGoodState.status}`);
    const expectedFailureIssue = issues.findIndex((issue) => /Ledger Flow failed/.test(issue) && /503/.test(issue));
    if (expectedFailureIssue >= 0) issues.splice(expectedFailureIssue, 1);
    mockState.failLedgerFlowTarget('');

    await page.locator('#ledger-flow-input').fill(SAMPLE_IDLE_ADDRESS);
    await page.locator('#ledger-flow-search-form button[type="submit"]').click();
    await page.waitForFunction(() => (
      document.querySelector('#ledger-flow-modal .ledger-flow-body')?.dataset.ledgerFlowMode === 'sample'
    ), null, { timeout: 20000 });
    const sampleState = await page.evaluate(() => ({
      coverage: document.querySelector('.ledger-flow-coverage')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      stats: document.querySelector('[data-chamber-verdict="ledger-flow"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      badge: document.querySelector('#ledger-flow-modal .chamber-badge')?.textContent?.trim() || '',
      timelineDisclosure: document.querySelector('.ledger-flow-timeline-unavailable')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      timelineBars: document.querySelectorAll('.ledger-flow-timeline-bars li').length
    }));
    assert(/Only the 10,000 largest of 20,001 transfers/.test(sampleState.coverage) && /not the whole account/.test(sampleState.coverage), `ledger flow chamber: sample coverage is not explicit ${JSON.stringify(sampleState)}`);
    assert(sampleState.badge === 'Sample' && /counts only the 10,000 largest transfers/.test(sampleState.stats), `ledger flow chamber: the answer must say it is a sample ${JSON.stringify(sampleState)}`);
    assert(/only the largest transfers were read/.test(sampleState.timelineDisclosure) && sampleState.timelineBars === 0, `ledger flow chamber: a sample must not draw activity over time ${JSON.stringify(sampleState)}`);

    const sampleRequests = mockState.ledgerFlowRequests.filter((entry) => entry.target === SAMPLE_IDLE_ADDRESS);
    const sampleCountRequests = sampleRequests.filter((entry) => entry.kind === 'count');
    const sampleTransferRequests = sampleRequests.filter((entry) => entry.kind === 'transfers');
    assert(sampleCountRequests.length === 1, `ledger flow chamber: sample mode did not count first ${JSON.stringify(sampleRequests)}`);
    assert(sampleTransferRequests.length === 1, `ledger flow chamber: sample mode exceeded one bounded row request ${JSON.stringify(sampleRequests)}`);
    assert(sampleRequests.indexOf(sampleCountRequests[0]) < sampleRequests.indexOf(sampleTransferRequests[0]), `ledger flow chamber: sample rows started before the count ${JSON.stringify(sampleRequests)}`);
    assert(sampleTransferRequests[0].limit === 10000 && sampleTransferRequests[0].sort === 'amount' && !sampleTransferRequests[0].cursor, `ledger flow chamber: sample request is not a largest-row bound ${JSON.stringify(sampleTransferRequests)}`);

    // An unbroken name can force the grid wider than its clipped phone panel.
    await page.route(`https://api.tzkt.io/v1/accounts/${SAMPLE_CONTRACT}`, route =>
      route.fulfill({ json: { address: SAMPLE_CONTRACT, alias: `Smoke Contract ${SAMPLE_CONTRACT}` } }));
    await page.locator('#ledger-flow-input').fill(SAMPLE_CONTRACT);
    await page.locator('#ledger-flow-search-form button[type="submit"]').click();
    await page.waitForFunction(() => {
      const body = document.querySelector('#ledger-flow-modal .ledger-flow-body');
      return body?.dataset.ledgerFlowMode === 'exact'
        && /Smoke Contract/.test(document.querySelector('[data-chamber-verdict="ledger-flow"]')?.textContent || '');
    }, null, { timeout: 15000 });
    const originState = await page.evaluate(() => ({
      origin: document.querySelector('details[data-quiet-key="ledger-origin"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      reading: document.querySelector('[data-chamber-verdict="ledger-flow"]')?.textContent?.replace(/\s+/g, ' ').trim() || ''
    }));
    assert(/Contract created by/.test(originState.origin) && /Smoke Contract Originator/.test(originState.origin) && /7\.5K XTZ/.test(originState.origin), `ledger flow chamber: funded origination missing ${originState.origin}`);
    assert(/First tez came from/.test(originState.origin) && /First Contract Buyer/.test(originState.origin), `ledger flow chamber: first inbound was not kept distinct from origination ${originState.origin}`);
    assert(/First funded by\s*Smoke Contract Originator/.test(originState.reading), `ledger flow chamber: a funded creation counts as the first tez ${originState.reading}`);
    assert(mockState.ledgerFlowRequests.filter((entry) => entry.kind === 'origination' && entry.target === SAMPLE_CONTRACT).length === 1, `ledger flow chamber: contract origin request missing ${JSON.stringify(mockState.ledgerFlowRequests)}`);

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileState = await page.evaluate(() => {
      const modal = document.querySelector('#ledger-flow-modal');
      const content = modal.querySelector('.ledger-flow-content');
      const ratio = modal.querySelector('.ledger-flow-direction-ratio');
      const controls = [...modal.querySelectorAll('.ledger-flow-search :is(input, select, button), .room-range button, .ledger-flow-counterparties :is(input, select)')];
      return {
        drawings: [...modal.querySelectorAll('.ledger-flow-svg')].filter((svg) => svg.getBoundingClientRect().height > 0).length,
        ratio: ratio.checkVisibility() && ratio.getAttribute('aria-label') || '',
        controls: controls.length,
        smallest: Math.min(...controls.map((control) => control.getBoundingClientRect().height)),
        documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        contentOverflow: content.scrollWidth - content.clientWidth
      };
    });
    assert(mobileState.drawings === 0 && /Received .* percent and sent .* percent/.test(mobileState.ratio), `ledger flow chamber: a phone shows the split, not a shrunken drawing ${JSON.stringify(mobileState)}`);
    assert(mobileState.controls >= 9 && mobileState.smallest >= 43.5, `ledger flow chamber: phone controls are below 44px ${JSON.stringify(mobileState)}`);
    assert(mobileState.documentOverflow <= 1 && mobileState.contentOverflow <= 1, `ledger flow chamber: phone horizontal overflow ${JSON.stringify(mobileState)}`);
    await page.evaluate(() => { document.body.dataset.theme = 'clean'; });
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 844 });
      const clipped = await page.locator('.ledger-flow-content').evaluate((room) => ['.room-range button:last-child', '#ledger-flow-threshold', '#ledger-flow-search-form button', '.ledger-flow-counterparty-list', '[data-chamber-verdict]'].filter((selector) => {
        const box = room.querySelector(selector).getBoundingClientRect();
        return !box.width || box.right > innerWidth + 1 || box.left < -1;
      }));
      assert(!clipped.length, `Ledger Flow Clean controls clipped at ${width}px: ${clipped}`);
    }

    await context.close();
    assert(issues.length === 0, `ledger flow chamber browser issues:\n${issues.join('\n')}`);
    log('ok - ledger flow chamber smoke');
  }

  async function smokeWhaleWatchChamber(browser, baseUrl) {
    const issues = [];
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      serviceWorkers: 'block'
    });
    const mockState = await installFeatureMocks(context, { whaleChamberMocks: true });
    await context.addInitScript(() => {
      window.__WHALE_WATCH_REFRESH_MS__ = 1000;
      localStorage.setItem('tezos-systems-theme', 'matrix');
      localStorage.setItem('tezos-toured', '1');
      localStorage.setItem('tezos-welcomed', '1');
      localStorage.setItem('tezos-systems-my-tezos-dismissed', '1');
    });

    const page = await context.newPage();
    attachIssueCollectors(page, 'Whale Watch Chamber', issues);
    let response = await page.goto(`${baseUrl}/whales/?view=overview`, { waitUntil: 'domcontentloaded' });
    assert(response?.ok(), `Whale Watch: direct route failed with HTTP ${response?.status()}`);
    await page.locator('#whale-watch-modal.active #whale-watch-panel-overview').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('#whale-watch-freshness time[datetime]').waitFor({ timeout: 15000 });
    const verdict = page.locator('[data-chamber-verdict="whales"]');
    const archive = await verdict.innerText();
    assert(/3 large transfers in the last day/.test(archive) && /1,000 tez or more, up to .* UTC/.test(archive) && /Moved in total/.test(archive) && /the same tez can move twice/.test(archive),
      `Whale Watch: the answer must say what is counted and until when ${archive}`);
    assert(await page.locator('#chambers-grid').count() === 0, 'Whale Watch direct boot must not render hidden home launchers');
    // The remaining legacy checks compare room receipts with its home tile.
    // Create home by a real handoff, then reopen the same retained room instance.
    await page.locator('#whale-watch-modal .chamber-close').click();
    await page.waitForFunction(() => document.documentElement.dataset.dashboardReady === 'true' && location.pathname === '/', null, { timeout: 30000 });
    const restoredWhaleLauncher = page.locator('#whale-watch-entry-card [aria-label="Open Whale Watch Chamber"]');
    await restoredWhaleLauncher.click();
    await page.locator('#whale-watch-modal.active #whale-watch-panel-overview').waitFor({ state: 'visible', timeout: 15000 });
    await page.evaluate(() => {
      const loadedModuleUrl = performance.getEntriesByType('resource')
        .map((entry) => entry.name)
        .find((url) => /\/js\/features\/whale-chamber\.js(?:\?|$)/.test(url));
      if (!loadedModuleUrl) throw new Error('Whale Watch loaded module URL is unavailable');
      window.__whaleChamberModuleUrl = loadedModuleUrl;
    });
    await assertPromotedLauncherGeometry(page, 'Whale Watch desktop launcher pair', { desktop: true });
    await expectCount(page, '#whale-watch-modal [role="tab"][data-whale-view]', 4, 'Whale Watch views');
    const whaleTabState = await page.evaluate(() => ({
      tabs: Array.from(document.querySelectorAll('#whale-watch-modal [role="tab"][data-whale-view]')).map((tab) => ({
        view: tab.dataset.whaleView || '',
        id: tab.id || '',
        controls: tab.getAttribute('aria-controls') || '',
        selected: tab.getAttribute('aria-selected') || '',
        tabIndex: tab.tabIndex,
        target: (() => {
          const target = document.getElementById(tab.getAttribute('aria-controls') || '');
          return {
            role: target?.getAttribute('role') || '',
            labelledBy: target?.getAttribute('aria-labelledby') || ''
          };
        })()
      })),
      panel: (() => {
        const panel = document.querySelector('#whale-watch-modal [role="tabpanel"]:not([hidden])');
        return {
          id: panel?.id || '',
          labelledBy: panel?.getAttribute('aria-labelledby') || '',
          tabIndex: panel?.tabIndex
        };
      })()
    }));
    assert(
      whaleTabState.tabs.every((tab) => (
        tab.id === `whale-watch-tab-${tab.view}`
          && tab.controls === `whale-watch-panel-${tab.view}`
          && tab.target.role === 'tabpanel'
          && tab.target.labelledBy === tab.id
      ))
        && whaleTabState.tabs.filter((tab) => tab.tabIndex === 0 && tab.selected === 'true').length === 1
        && whaleTabState.panel.id === 'whale-watch-panel-overview'
        && whaleTabState.panel.labelledBy === 'whale-watch-tab-overview'
        && whaleTabState.panel.tabIndex === 0,
      `Whale Watch: tabs and panels are not programmatically associated ${JSON.stringify(whaleTabState)}`
    );
    await page.locator('#whale-watch-tab-overview').focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => (
      document.activeElement?.id === 'whale-watch-tab-live'
        && document.querySelector('#whale-watch-tab-live')?.getAttribute('aria-selected') === 'true'
        && document.querySelector('#whale-watch-panel-live')?.getAttribute('aria-labelledby') === 'whale-watch-tab-live'
    ));
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => (
      document.activeElement?.id === 'whale-watch-tab-overview'
        && document.querySelector('#whale-watch-tab-overview')?.getAttribute('aria-selected') === 'true'
        && document.querySelector('#whale-watch-panel-overview')?.getAttribute('aria-labelledby') === 'whale-watch-tab-overview'
    ));
    const launcherText = await page.locator('#whale-watch-entry-card').innerText();
    assert(/Largest · archive/i.test(launcherText) && !/Largest · 24H/i.test(launcherText), `Whale Watch: launcher largest-transfer label must name the archive: ${launcherText}`);
    const whaleLauncherFreshness = await page.evaluate(() => ({
      label: document.querySelector('#whale-watch-entry-card')?.dataset.updatedLabel || '',
      footer: document.querySelector('#whale-watch-entry-card .chamber-entry-freshness')?.textContent?.trim() || ''
    }));
    assert(
      /^Archive generated .+ · 6h schedule$/.test(whaleLauncherFreshness.label)
        && whaleLauncherFreshness.label === whaleLauncherFreshness.footer,
      `Whale Watch: launcher archive freshness missing ${JSON.stringify(whaleLauncherFreshness)}`
    );
    const overviewText = await page.locator('#whale-watch-panel-overview').innerText();
    assert(!/Largest · 24H/i.test(overviewText), `Whale Watch: archive figures must not claim a live day ${overviewText}`);
    await expectCount(page, '#whale-watch-panel-overview .whale-watch-story', 2, 'Whale Watch linked moves');
    const linkedMove = page.locator('#whale-watch-panel-overview .whale-watch-story').first();
    await linkedMove.locator('summary').click();
    const flowText = (await linkedMove.innerText()).replace(/\s+/g, ' ');
    assert(/2 linked steps/.test(flowText) && /QA Baker → Second Baker/.test(flowText) && /Second Baker → Pending Baker/.test(flowText), `Whale Watch: one action's steps must stay together and all be shown: ${flowText}`);
    assert(/Those steps are shown together, and each step counts/.test(await page.locator('#whale-watch-panel-overview').textContent()), 'Whale Watch: how linked steps are counted must be explained');

    await page.locator('#whale-watch-tab-dormant').click();
    await page.locator('#whale-watch-panel-dormant').waitFor({ state: 'visible', timeout: 5000 });
    const dormantText = await page.locator('#whale-watch-panel-dormant').innerText();
    assert(/Deep Vault/.test(dormantText) && /4\.50M ꜩ/.test(dormantText) && /last active Feb [123], 2022/.test(dormantText) && /quiet for 4y/.test(dormantText), `Whale Watch: a quiet account needs its name, holdings and last date: ${dormantText}`);

    await page.locator('#whale-watch-tab-awakenings').click();
    await page.locator('#whale-watch-panel-awakenings').waitFor({ state: 'visible', timeout: 5000 });
    await expectCount(page, '#whale-watch-panel-awakenings .whale-watch-awakening', 1, 'Whale Watch receipt-backed awakenings');
    const awakeningText = await page.locator('.whale-watch-awakening').innerText();
    assert(/123\.46K ꜩ moved/.test(awakeningText), `Whale Watch: triggering receipt moved amount missing: ${awakeningText}`);
    assert(/held 9\.00M ꜩ before/i.test(awakeningText), `Whale Watch: holding balance not shown separately from moved amount: ${awakeningText}`);
    assert(!/9\.00M ꜩ moved/.test(awakeningText), `Whale Watch: holding balance was substituted for operation amount: ${awakeningText}`);

    await page.locator('#whale-watch-tab-live').click();
    await page.locator('#whale-watch-panel-live .whale-watch-tape-row').first().waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForFunction(() => {
      const rows = document.querySelectorAll('#whale-watch-live-tape .whale-watch-tape-row').length;
      return rows === 28 || rows === 29;
    }, null, { timeout: 5000 });
    const liveSummary = await verdict.innerText();
    assert(/\d+ recent large moves/.test(liveSummary) && /latest transfers, stakes and delegations/i.test(liveSummary) && !/last day/.test(liveSummary),
      `Whale Watch: live summary should use the bounded live sample ${liveSummary}`);
    const acceptedWhaleTypes = await page.locator('#whale-watch-type option').evaluateAll((options) => options.map((option) => option.value));
    assert(acceptedWhaleTypes.join(',') === 'all,transaction,stake,unstake,delegation', `Whale Watch: route/filter types must not include an inferred exchange class ${JSON.stringify(acceptedWhaleTypes)}`);
    const search = page.locator('#whale-watch-search');
    await search.fill('Baker');
    await page.waitForFunction(() => document.querySelectorAll('#whale-watch-live-tape .whale-watch-tape-row').length >= 28, null, { timeout: 5000 });
    const quietBefore = await page.evaluate(() => {
      const body = document.querySelector('#whale-watch-body');
      const input = document.querySelector('#whale-watch-search');
      const tab = document.querySelector('#whale-watch-tab-live');
      body.closest('.chamber-room-scroll').scrollTop = Math.min(900, Math.max(1, body.closest('.chamber-room-scroll').scrollHeight - body.closest('.chamber-room-scroll').clientHeight - 80));
      input.focus({ preventScroll: true });
      input.setSelectionRange(0, 5);
      const viewportTop = body.closest('.chamber-room-scroll').getBoundingClientRect().top;
      const visibleRow = [...body.querySelectorAll('#whale-watch-live-tape [data-quiet-key]')]
        .find((row) => row.getBoundingClientRect().bottom > viewportTop + 1);
      window.__whaleWatchBody = body;
      window.__whaleWatchInput = input;
      window.__whaleWatchTab = tab;
      window.__whaleWatchRow = visibleRow;
      return {
        pageY: window.scrollY,
        top: body.closest('.chamber-room-scroll').scrollTop,
        anchorKey: visibleRow?.dataset.quietKey || '',
        anchorOffset: visibleRow ? visibleRow.getBoundingClientRect().top - viewportTop : 0,
        hadPrepend: Boolean(body.querySelector('[data-quiet-key="whale-watch-op-9001"]')),
        rows: body.querySelectorAll('#whale-watch-live-tape .whale-watch-tape-row').length,
        selection: input.value.slice(input.selectionStart, input.selectionEnd)
      };
    });
    assert(quietBefore.anchorKey, `Whale Watch: could not establish a visible live-tape anchor ${JSON.stringify(quietBefore)}`);
    await page.evaluate(async () => {
      const feature = await import(window.__whaleChamberModuleUrl);
      await feature.refreshWhaleChamber({ quiet: true });
    });
    await page.waitForFunction(() => document.querySelector('#whale-watch-body')?.dataset.quietRefreshSettled === 'true', null, { timeout: 8000 });
    await page.locator('[data-quiet-key="whale-watch-op-9001"]').waitFor({ state: 'attached', timeout: 5000 });
    const quietAfter = await page.evaluate((anchorKey) => {
      const body = document.querySelector('#whale-watch-body');
      const input = document.querySelector('#whale-watch-search');
      const tab = document.querySelector('#whale-watch-tab-live');
      const row = body.querySelector(`[data-quiet-key="${anchorKey}"]`);
      const viewportTop = body.closest('.chamber-room-scroll').getBoundingClientRect().top;
      const style = row ? getComputedStyle(row) : null;
      return {
        sameBody: body === window.__whaleWatchBody,
        sameInput: input === window.__whaleWatchInput,
        sameTab: tab === window.__whaleWatchTab,
        sameRow: row === window.__whaleWatchRow,
        focused: document.activeElement === input,
        selection: input.value.slice(input.selectionStart, input.selectionEnd),
        selectedView: tab?.getAttribute('aria-selected'),
        pageY: window.scrollY,
        top: body.closest('.chamber-room-scroll').scrollTop,
        anchorOffset: row ? row.getBoundingClientRect().top - viewportTop : null,
        settled: body.dataset.quietRefreshSettled,
        animation: style?.animationName || '',
        opacity: style?.opacity || '',
        rows: body.querySelectorAll('#whale-watch-live-tape .whale-watch-tape-row').length
      };
    }, quietBefore.anchorKey);
    assert(mockState.whaleLiveRequests >= 2, `Whale Watch: quiet refresh did not request a fresh bounded tape (${mockState.whaleLiveRequests})`);
    const overlappingCursorLanes = new Set(mockState.whaleCursorRequests
      .filter(({ cursor }) => cursor === 'timestamp.ge')
      .map(({ lane }) => lane));
    assert(
      ['transactions', 'delegations', 'stake', 'unstake'].every((lane) => overlappingCursorLanes.has(lane))
        && mockState.whaleCursorRequests.every(({ cursor }) => cursor !== 'timestamp.gt'),
      `Whale Watch: every live lane must overlap the last timestamp with timestamp.ge ${JSON.stringify(mockState.whaleCursorRequests)}`
    );
    assert(quietAfter.sameBody && quietAfter.sameInput && quietAfter.sameTab && quietAfter.sameRow && quietAfter.focused, `Whale Watch: quiet refresh replaced focused browsing nodes ${JSON.stringify({ quietBefore, quietAfter })}`);
    assert(quietAfter.selection === quietBefore.selection && quietAfter.selectedView === 'true', `Whale Watch: quiet refresh lost selection or live tab state ${JSON.stringify({ quietBefore, quietAfter })}`);
    assert(quietAfter.pageY === quietBefore.pageY && Math.abs(quietAfter.anchorOffset - quietBefore.anchorOffset) < 2, `Whale Watch: prepended row moved the reader's live-tape anchor ${JSON.stringify({ quietBefore, quietAfter })}`);
    assert(quietAfter.rows === quietBefore.rows + (quietBefore.hadPrepend ? 0 : 1)
      && quietAfter.settled === 'true'
      && quietAfter.animation === 'none'
      && quietAfter.opacity === '1', `Whale Watch: prepend or settled-animation state failed ${JSON.stringify({ quietBefore, quietAfter })}`);
    const readerTop = await page.evaluate(() => {
      const body = document.querySelector('#whale-watch-body');
      body.closest('.chamber-room-scroll').scrollTop = Math.max(0, body.closest('.chamber-room-scroll').scrollTop - 37);
      return body.closest('.chamber-room-scroll').scrollTop;
    });
    await page.waitForTimeout(120);
    assert(Math.abs((await page.locator('#whale-watch-body').evaluate((body) => body.closest('.chamber-room-scroll').scrollTop)) - readerTop) < 1, 'Whale Watch: delayed anchor restore overrode a reader scroll made after reconciliation');

    await page.locator('#whale-watch-tab-awakenings').click();
    await page.locator('.whale-watch-awakening').waitFor({ state: 'visible', timeout: 5000 });
    const awakeningBeforeMismatch = await page.evaluate(() => {
      const row = document.querySelector('.whale-watch-awakening');
      window.__whaleWatchValidAwakening = row;
      return row?.textContent?.replace(/\s+/g, ' ').trim() || '';
    });
    mockState.mismatchWhaleDormancy(true);
    await page.evaluate(async () => {
      const feature = await import(window.__whaleChamberModuleUrl);
      await feature.refreshWhaleChamber({ quiet: true, forceArtifact: true });
    });
    await page.waitForFunction(() => /Delayed, /i.test(document.querySelector('.whale-watch-header')?.textContent || ''), null, { timeout: 5000 });
    const mismatchedDormancyState = await page.evaluate(() => {
      const row = document.querySelector('.whale-watch-awakening');
      return {
        sameRow: row === window.__whaleWatchValidAwakening,
        text: row?.textContent?.replace(/\s+/g, ' ').trim() || '',
        freshness: document.querySelector('.whale-watch-header')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        launcherFreshness: document.querySelector('#whale-watch-entry-card')?.dataset.updatedLabel || '',
        launcherFooter: document.querySelector('#whale-watch-entry-card .chamber-entry-freshness')?.textContent?.trim() || ''
      };
    });
    assert(
      mismatchedDormancyState.sameRow
        && mismatchedDormancyState.text === awakeningBeforeMismatch
        && /Delayed, /i.test(mismatchedDormancyState.freshness)
        && /^Last-good archive · .+ · refresh failed · 6h schedule$/.test(mismatchedDormancyState.launcherFreshness)
        && mismatchedDormancyState.launcherFreshness === mismatchedDormancyState.launcherFooter
        && !/1,900 days|5 years/i.test(mismatchedDormancyState.text),
      `Whale Watch: browser validation accepted a dormantDays value that disagreed with its prior/current receipt timestamps ${JSON.stringify(mismatchedDormancyState)}`
    );
    mockState.mismatchWhaleDormancy(false);
    await page.evaluate(async () => {
      const feature = await import(window.__whaleChamberModuleUrl);
      await feature.refreshWhaleChamber({ quiet: true, forceArtifact: true });
    });
    await page.waitForFunction(() => !document.querySelector('#whale-watch-freshness')?.classList.contains('is-stale'), null, { timeout: 15000 });
    await page.locator('#whale-watch-tab-live').click();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await assertPromotedLauncherGeometry(page, 'Whale Watch mobile launcher pair');
    const mobile = await page.evaluate(() => {
      const content = document.querySelector('.whale-watch-content');
      const tabs = document.querySelector('.whale-watch-tabs');
      return {
        bodyOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        contentInsideViewport: Boolean(content && content.getBoundingClientRect().left >= -1 && content.getBoundingClientRect().right <= window.innerWidth + 1),
        tabsScrollable: Boolean(tabs && tabs.scrollWidth >= tabs.clientWidth),
        rowVisible: Boolean(document.querySelector('.whale-watch-tape-row')?.getBoundingClientRect().height)
      };
    });
    assert(mobile.bodyOverflow <= 1 && mobile.contentInsideViewport && mobile.tabsScrollable && mobile.rowVisible, `Whale Watch: mobile containment failed ${JSON.stringify(mobile)}`);

    await page.evaluate(() => {
      window.__whaleWatchDirectRouteOpen = document.querySelector('#whale-watch-entry-card [aria-label="Open Whale Watch Chamber"]');
    });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#whale-watch-modal')?.classList.contains('active'), null, { timeout: 5000 });
    await page.waitForURL((url) => url.pathname === '/', { timeout: 5000 });
    await page.waitForFunction(() => document.activeElement === window.__whaleWatchDirectRouteOpen, null, { timeout: 5000 });
    const whaleDirectClose = await page.evaluate(() => ({
      bodyOverflow: document.body.style.overflow,
      exactFocus: document.activeElement === window.__whaleWatchDirectRouteOpen,
      focusConnected: Boolean(window.__whaleWatchDirectRouteOpen?.isConnected),
      focusLabel: document.activeElement?.getAttribute('aria-label') || '',
      htmlOverflow: document.documentElement.style.overflow,
      route: window.location.pathname
    }));
    assert(
      whaleDirectClose.route === '/'
        && whaleDirectClose.exactFocus
        && whaleDirectClose.focusConnected
        && whaleDirectClose.focusLabel === 'Open Whale Watch Chamber'
        && whaleDirectClose.bodyOverflow !== 'hidden'
        && whaleDirectClose.htmlOverflow !== 'hidden',
      `Whale Watch: direct-route close must restore /, scroll, and the exact connected Open button ${JSON.stringify(whaleDirectClose)}`
    );

    await page.setViewportSize({ width: 1440, height: 1000 });
    response = await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    assert(response?.ok(), `Whale Watch: dashboard lifecycle route failed with HTTP ${response?.status()}`);
    await page.locator('#chambers-grid > .chamber-category[data-chamber-category="capital"] .chamber-category-toggle').click();
    await page.locator('#whale-watch-entry-card').dispatchEvent('pointerenter');
    const whaleOpenCue = page.locator('#whale-watch-entry-card [aria-label="Open Whale Watch Chamber"]');
    await whaleOpenCue.waitFor({ state: 'visible', timeout: 15000 });
    const footerBefore = await page.evaluate(() => {
      const loadedModuleUrl = performance.getEntriesByType('resource')
        .map((entry) => entry.name)
        .find((url) => /\/js\/features\/whale-chamber\.js(?:\?|$)/.test(url));
      if (!loadedModuleUrl) throw new Error('Whale Watch loaded module URL is unavailable');
      window.__whaleChamberModuleUrl = loadedModuleUrl;
      const cue = document.querySelector('#whale-watch-entry-card [aria-label="Open Whale Watch Chamber"]');
      window.__whaleWatchOpenCue = cue;
      cue?.focus({ preventScroll: true });
      return {
        ariaLabel: cue?.getAttribute('aria-label') || '',
        connected: Boolean(cue?.isConnected),
        focused: document.activeElement === cue,
        text: cue?.textContent?.replace(/\s+/g, ' ').trim() || ''
      };
    });
    assert(footerBefore.connected && footerBefore.focused && footerBefore.ariaLabel === 'Open Whale Watch Chamber', `Whale Watch: could not establish footer Open focus before refresh ${JSON.stringify(footerBefore)}`);
    await page.evaluate(async () => {
      const feature = await import(window.__whaleChamberModuleUrl);
      await feature.refreshWhaleChamber({ quiet: true });
    });
    const footerAfter = await page.evaluate(() => {
      const cue = document.querySelector('#whale-watch-entry-card [aria-label="Open Whale Watch Chamber"]');
      return {
        ariaLabel: cue?.getAttribute('aria-label') || '',
        connected: Boolean(cue?.isConnected),
        focused: document.activeElement === cue,
        sameNode: cue === window.__whaleWatchOpenCue,
        text: cue?.textContent?.replace(/\s+/g, ' ').trim() || ''
      };
    });
    assert(footerAfter.sameNode && footerAfter.connected && footerAfter.focused && footerAfter.ariaLabel === 'Open Whale Watch Chamber', `Whale Watch: quiet entry refresh replaced or defocused its footer Open control ${JSON.stringify({ footerBefore, footerAfter })}`);

    mockState.failWhaleLane('unstake');
    const atomicFailure = await page.evaluate(async () => {
      const chamber = await import(window.__whaleChamberModuleUrl);
      const whales = await import('/js/features/whales.js');
      const before = whales.getWhaleSnapshot();
      await chamber.refreshWhaleChamber({ quiet: true });
      const after = whales.getWhaleSnapshot();
      const cue = document.querySelector('#whale-watch-entry-card [aria-label="Open Whale Watch Chamber"]');
      return {
        afterIds: after.operations.map((operation) => String(operation.id)),
        beforeIds: before.operations.map((operation) => String(operation.id)),
        complete: after.coverage?.complete,
        error: after.error || '',
        focused: document.activeElement === cue,
        lanes: after.coverage?.lanes || [],
        mode: after.coverage?.mode || '',
        sameFooter: cue === window.__whaleWatchOpenCue,
        sameUpdatedAt: after.updatedAt === before.updatedAt,
        uncommittedLaneRow: after.operations.some((operation) => Number(operation.id) === 9999)
      };
    });
    mockState.failWhaleLane('');
    assert(
      atomicFailure.beforeIds.join(',') === atomicFailure.afterIds.join(',')
        && atomicFailure.sameUpdatedAt
        && !atomicFailure.uncommittedLaneRow
        && atomicFailure.mode === 'all-or-nothing'
        && atomicFailure.complete === false
        && atomicFailure.lanes.join(',') === 'transactions,delegations,stake,unstake'
        && /unstake operations unavailable \(503\)/i.test(atomicFailure.error)
        && atomicFailure.sameFooter
        && atomicFailure.focused,
      `Whale Watch: one failed TzKT lane must retain the complete four-lane snapshot and focused footer node ${JSON.stringify(atomicFailure)}`
    );

    response = await page.goto(`${baseUrl}/#giants`, { waitUntil: 'domcontentloaded' });
    assert(response == null || response.ok(), `Whale Watch: legacy #giants route failed with HTTP ${response?.status()}`);
    await page.locator('#whale-watch-modal.active #whale-watch-panel-dormant').waitFor({ state: 'visible', timeout: 15000 });
    assert(await page.locator('#whale-watch-tab-dormant').getAttribute('aria-selected') === 'true', 'Whale Watch: legacy #giants did not canonicalize to Deep Sleep');
    assert((await page.locator('#whale-watch-panel-dormant').innerText()).includes('Deep Vault'), 'Whale Watch: legacy #giants lost the shared dormant artifact');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#whale-watch-modal')?.classList.contains('active'), null, { timeout: 5000 });

    await context.close();
    assert(issues.length === 0, `Whale Watch Chamber browser issues:\n${issues.join('\n')}`);
    log('ok - Whale Watch complete receipts, grouped flows, dormancy, awakenings, legacy alias, quiet prepend anchoring, and mobile smoke');
  }

  async function smokeCycleHistoryChamber(browser, baseUrl) {
    const issues = [];
    const context = await browser.newContext({
      viewport: { width: 1366, height: 900 },
      serviceWorkers: 'block'
    });
    await installFeatureMocks(context);
    await context.addInitScript(() => {
      localStorage.setItem('tezos-systems-theme', 'matrix');
      localStorage.setItem('tezos-toured', '1');
      localStorage.setItem('tezos-welcomed', '1');
      localStorage.setItem('tezos-systems-my-tezos-dismissed', '1');
    });

    const page = await context.newPage();
    attachIssueCollectors(page, 'Cycle History Chamber', issues);
    let response = await page.goto(`${baseUrl}/history/?range=24h&metric=price`, { waitUntil: 'domcontentloaded' });
    assert(response?.ok(), `Cycle History: direct route failed with HTTP ${response?.status()}`);
    await page.locator('#history-modal.active.cycle-history-chamber').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForFunction(() => document.querySelector('#history-modal')?.getAttribute('aria-busy') !== 'true', null, { timeout: 15000 });
    const directState = await page.evaluate(() => {
      const modal = document.querySelector('#history-modal');
      const focus = modal?.querySelector('[data-history-metric="price"]');
      return {
        range: modal?.dataset.historyRange || '',
        metric: modal?.dataset.historyMetric || '',
        focusedCurrent: focus?.getAttribute('aria-current') || '',
        focusedVisible: Boolean(focus?.getBoundingClientRect().height),
        contentTop: modal?.querySelector('.cycle-history-content')?.scrollTop || 0,
        title: modal?.querySelector('#history-modal-title')?.textContent || '',
        chartCount: modal?.querySelectorAll('[data-history-metric]').length || 0,
        sourceLedgers: modal?.querySelectorAll('.cycle-history-source').length || 0,
        sourceCadences: Array.from(modal?.querySelectorAll('.cycle-history-source h4 small') || []).map((item) => item.textContent?.trim() || ''),
        sourceCoverage: Array.from(modal?.querySelectorAll('.cycle-history-source-coverage') || []).map((item) => item.textContent?.trim() || ''),
        launcherFreshness: document.querySelector('#cycle-history-entry-card')?.dataset.updatedLabel || '',
        launcherFooter: document.querySelector('#cycle-history-entry-card .chamber-entry-freshness')?.textContent?.trim() || ''
      };
    });
    assert(directState.range === '24h' && directState.metric === 'price' && directState.focusedCurrent === 'true', `Cycle History: direct range/metric state failed ${JSON.stringify(directState)}`);
    assert(directState.title === 'History' && directState.chartCount === 15 && directState.sourceLedgers === 5 && directState.focusedVisible, `Cycle History: full Chamber anatomy failed ${JSON.stringify(directState)}`);
    assert(directState.sourceCadences.includes('Scheduled every 2h')
      && directState.sourceCadences.filter((label) => label === 'Scheduled every 30m').length === 4
      && directState.sourceCoverage.some((label) => /observed median ~/.test(label)), `Cycle History: scheduled and observed cadence truth missing ${JSON.stringify(directState)}`);
    assert(!directState.launcherFreshness && !directState.launcherFooter, 'Cycle History direct boot must not build a hidden home launcher');

    const historical = await page.evaluate(async () => {
      const url = performance.getEntriesByType('resource').find(row => new URL(row.name).pathname === '/js/features/history.js')?.name;
      const history = await import(url);
      const metric = 'qa_marker';
      const holder = document.createElement('div');
      holder.dataset.historyMetric = metric;
      holder.className = 'chart-section';
      holder.innerHTML = '<canvas id="qa-history-marker"></canvas>';
      document.body.append(holder);
      const end = Date.now() - 60000;
      const rows = [{ timestamp: end - 60000, [metric]: 1 }, { timestamp: end, [metric]: 2 }];
      history.setLatestLiveMetric(metric, 5, new Date(end + 60000));
      history.createFullChart('qa-history-marker', rows, metric, 'Price', ' USD');
      const chart = Chart.getChart('qa-history-marker');
      const sets = chart.data.datasets;
      const snapshot = {
        retained: sets[0].data.at(-1).y === 2 && sets[0].data.at(-1).x === end,
        live: sets[1]?.data.length === 1 && sets[1].data[0].y === 5 && sets[1].showLine === false,
        receipt: holder.querySelector('.history-metric-coverage')?.innerText || ''
      };
      chart.destroy();
      holder.remove();
      return snapshot;
    });
    assert(historical.retained && historical.live && /UTC.*Live/i.test(historical.receipt), `Cycle History: live marker lost the stored endpoint or its coverage ${JSON.stringify(historical)}`);

    // Clean rooms have dark surfaces. Test the actual painted text-fill against
    // sampled pixels from their gradient, including every semantic change state.
    await page.addStyleTag({ url: `${baseUrl}/css/themes/clean.min.css` });
    const settledContrast = await page.addStyleTag({ content: '.cycle-history-content, .cycle-history-content * { transition: none !important; }' });
    await page.evaluate(() => { document.body.dataset.theme = 'clean'; });
    for (const width of [1366, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const chart = page.locator('.chart-section[data-history-metric="price"]');
      await chart.scrollIntoViewIfNeeded();
      const receipts = await chart.locator('.chart-stats .stat-value').evaluateAll(values => {
        const result = values.map(node => {
          const rect = node.getBoundingClientRect();
          return { text: node.textContent, tone: 'value', fill: getComputedStyle(node).webkitTextFillColor, x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        });
        const node = values[0];
        const original = node.className;
        for (const tone of ['positive', 'negative', 'neutral']) {
          node.className = `stat-value ${tone}`;
          result.push({ ...result[0], tone, fill: getComputedStyle(node).webkitTextFillColor });
        }
        node.className = original;
        return result;
      });
      assert(receipts.length >= 5 && receipts.every(({ text }) => /\d/.test(text)), `Cycle History Clean ${width}: populated values required ${JSON.stringify(receipts.map(({ text }) => text))}`);
      const hiddenInk = await page.addStyleTag({ content: '.chart-stats .stat-value { opacity: 0 !important; }' });
      const background = (await page.screenshot()).toString('base64');
      await hiddenInk.evaluate(node => node.remove());
      const contrasts = await page.evaluate(async ({ receipts, background }) => {
        const canvas = document.createElement('canvas');
        canvas.width = innerWidth; canvas.height = innerHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const image = new Image(); image.src = `data:image/png;base64,${background}`; await image.decode();
        ctx.drawImage(image, 0, 0);
        const luminance = rgb => rgb.slice(0, 3).reduce((sum, value, i) => {
          const c = value / 255;
          return sum + (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i];
        }, 0);
        return receipts.map(receipt => {
          const samples = [.15, .5, .85].map(fraction => luminance([...ctx.getImageData(
            Math.floor(receipt.x + receipt.width * fraction), Math.floor(receipt.y + receipt.height / 2), 1, 1).data]));
          ctx.fillStyle = receipt.fill; ctx.fillRect(0, 0, 1, 1);
          const ink = luminance([...ctx.getImageData(0, 0, 1, 1).data]);
          return { tone: receipt.tone, text: receipt.text, fill: receipt.fill, ratio: Math.min(...samples.map(bg => (Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05))) };
        });
      }, { receipts, background });
      assert(contrasts.every(receipt => receipt.ratio >= 4.5), `Cycle History Clean ${width}: painted chart values require 4.5:1 contrast ${JSON.stringify(contrasts)}`);
    }
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.evaluate(() => { document.body.dataset.theme = 'matrix'; });
    await settledContrast.evaluate(node => node.remove());

    await page.locator('.history-controls .time-range-btn[data-range="7d"]').click();
    await page.waitForFunction(() => document.querySelector('#history-modal')?.dataset.historyRange === '7d' && document.querySelector('#history-modal')?.getAttribute('aria-busy') !== 'true', null, { timeout: 15000 });
    assert(new URL(page.url()).searchParams.get('range') === '7d', `Cycle History: range did not synchronize to direct route ${page.url()}`);
    const immediateMetricState = await page.locator('[data-history-focus="network-health"]').evaluate((button) => {
      button.click();
      const section = document.querySelector('.chart-section[data-history-metric="network-health"]');
      return {
        current: section?.getAttribute('aria-current') || '',
        className: section?.className || '',
        modalMetric: document.querySelector('#history-modal')?.dataset.historyMetric || ''
      };
    });
    await page.waitForTimeout(100);
    const metricInteractionState = await page.evaluate(() => ({
      modalMetric: document.querySelector('#history-modal')?.dataset.historyMetric || '',
      current: document.querySelector('.chart-section[data-history-metric="network-health"]')?.getAttribute('aria-current') || '',
      route: window.location.href,
      status: document.querySelector('#cycle-history-route-status')?.textContent || ''
    }));
    assert(metricInteractionState.current === 'true', `Cycle History: tapping a chart did not open it ${JSON.stringify({ immediateMetricState, metricInteractionState })}`);
    const metricRoute = new URL(page.url());
    assert(metricRoute.searchParams.get('metric') === 'network-health' && metricRoute.searchParams.get('range') === '7d', `Cycle History: focused metric route drifted ${page.url()}`);
    await page.waitForFunction(() => {
      const content = document.querySelector('.cycle-history-content');
      const section = document.querySelector('.chart-section[data-history-metric="network-health"]');
      const contentRect = content?.getBoundingClientRect();
      const sectionRect = section?.getBoundingClientRect();
      return Boolean(content && section && content.scrollTop > 0 && contentRect && sectionRect
        && sectionRect.bottom > contentRect.top && sectionRect.top < contentRect.bottom);
    }, null, { timeout: 10000 });
    const focusState = await page.evaluate(() => {
      const content = document.querySelector('.cycle-history-content');
      const section = document.querySelector('.chart-section[data-history-metric="network-health"]');
      const contentRect = content?.getBoundingClientRect();
      const sectionRect = section?.getBoundingClientRect();
      return {
        scrollTop: content?.scrollTop || 0,
        sectionInView: Boolean(contentRect && sectionRect && sectionRect.bottom > contentRect.top && sectionRect.top < contentRect.bottom),
        status: document.querySelector('#cycle-history-route-status')?.textContent || ''
      };
    });
    assert(focusState.scrollTop > 0 && focusState.sectionInView, `Cycle History: an opened chart must be in view ${JSON.stringify(focusState)}`);

    await page.evaluate(() => {
      window.__cycleHistoryLastGoodCanvas = document.querySelector('#chart-price');
      const nativeGetElementById = Document.prototype.getElementById;
      Document.prototype.getElementById = function smokeFailCycleHistoryRange(id) {
        if (id === 'history-freshness-strip') {
          Document.prototype.getElementById = nativeGetElementById;
          throw new Error('smoke forced Cycle History range refresh failure');
        }
        return nativeGetElementById.call(this, id);
      };
    });
    await page.locator('.history-controls .time-range-btn[data-range="30d"]').click();
    await page.waitForFunction(() => {
      const modal = document.querySelector('#history-modal');
      const status = document.querySelector('#cycle-history-route-status')?.textContent || '';
      return modal?.dataset.historyRange === '7d'
        && !modal.hasAttribute('aria-busy')
        && /could not refresh.*last good (?:7d|week)/i.test(status);
    }, null, { timeout: 10000 });
    const failedRangeState = await page.evaluate(() => ({
      activeRange: document.querySelector('.history-controls .time-range-btn.active')?.dataset.range || '',
      attemptedActive: document.querySelector('.history-controls .time-range-btn[data-range="30d"]')?.getAttribute('aria-pressed') || '',
      canvasIdentity: document.querySelector('#chart-price') === window.__cycleHistoryLastGoodCanvas,
      metric: document.querySelector('#history-modal')?.dataset.historyMetric || '',
      range: document.querySelector('#history-modal')?.dataset.historyRange || '',
      route: window.location.href,
      status: document.querySelector('#cycle-history-route-status')?.textContent || ''
    }));
    const failedRangeRoute = new URL(failedRangeState.route);
    assert(
      failedRangeState.range === '7d'
        && failedRangeState.activeRange === '7d'
        && failedRangeState.attemptedActive === 'false'
        && failedRangeState.metric === 'network-health'
        && failedRangeState.canvasIdentity
        && failedRangeRoute.searchParams.get('range') === '7d'
        && failedRangeRoute.searchParams.get('metric') === 'network-health'
        && /could not refresh.*last good (?:7d|week)/i.test(failedRangeState.status),
      `Cycle History: failed range refresh drifted the last-good range, route, metric, or rendered nodes ${JSON.stringify(failedRangeState)}`
    );
    const expectedFailureIssue = issues.findIndex((issue) => issue.includes('smoke forced Cycle History range refresh failure'));
    assert(expectedFailureIssue >= 0, `Cycle History: deterministic failed-range probe did not reach the guarded refresh path ${JSON.stringify(issues)}`);
    issues.splice(expectedFailureIssue, 1);

    await Promise.all([
      page.waitForURL((url) => url.pathname === '/', { waitUntil: 'domcontentloaded', timeout: 30000 }),
      page.locator('#history-modal-close').click()
    ]);
    await page.locator('main').waitFor({ state: 'visible', timeout: 10000 });
    const restoredHistoryToggle = page.locator('#chambers-grid > .chamber-category[data-chamber-category="history"] .chamber-category-toggle');
    if (await restoredHistoryToggle.getAttribute('aria-expanded') !== 'true') await restoredHistoryToggle.click();
    await page.locator('#cycle-history-entry-card').scrollIntoViewIfNeeded();
    const launcherFreshness = await page.locator('#cycle-history-entry-card').evaluate(card => ({
      label: card.dataset.updatedLabel, footer: card.querySelector('.chamber-entry-freshness')?.textContent.trim()
    }));
    assert(/^History · oldest source \w+(?: · refresh delayed)?$/.test(launcherFreshness.label)
      && launcherFreshness.label === launcherFreshness.footer, `Cycle History: handoff launcher freshness missing ${JSON.stringify(launcherFreshness)}`);
    await assertPromotedLauncherGeometry(page, 'Cycle History desktop launcher geometry');
    assert(await page.locator('#cycle-history-entry-card .cycle-history-entry-route').getAttribute('href') === '/history/', 'Cycle History: entry card must retain the canonical first-party route');
    const cycleKeyboardLauncher = page.locator('#cycle-history-entry-card [aria-label="Open Cycle History Chamber"]');
    await cycleKeyboardLauncher.waitFor({ state: 'visible', timeout: 5000 });
    await cycleKeyboardLauncher.focus();
    await page.evaluate(() => {
      window.__cycleHistoryKeyboardLauncher = document.activeElement;
    });
    await page.keyboard.press('Enter');
    await page.locator('#history-modal.active').waitFor({ state: 'visible', timeout: 10000 });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#history-modal')?.classList.contains('active'), null, { timeout: 5000 });
    await page.waitForFunction(() => document.activeElement === window.__cycleHistoryKeyboardLauncher, null, { timeout: 5000 });
    const restored = await page.evaluate(() => ({
      exactFocus: document.activeElement === window.__cycleHistoryKeyboardLauncher,
      focusConnected: Boolean(window.__cycleHistoryKeyboardLauncher?.isConnected),
      focusLabel: document.activeElement?.getAttribute('aria-label') || '',
      bodyOverflow: document.body.style.overflow,
      htmlOverflow: document.documentElement.style.overflow
    }));
    assert(
      restored.exactFocus
        && restored.focusConnected
        && restored.focusLabel === 'Open Cycle History Chamber'
        && restored.bodyOverflow !== 'hidden'
        && restored.htmlOverflow !== 'hidden',
      `Cycle History: keyboard close did not restore the exact connected Open button and scroll lock ${JSON.stringify(restored)}`
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await assertPromotedLauncherGeometry(page, 'Cycle History mobile launcher geometry');
    await page.evaluate(async () => window.openCycleHistoryChamber({ range: 'all', metric: 'governance' }));
    await page.waitForFunction(() => document.querySelector('#history-modal')?.getAttribute('aria-busy') !== 'true', null, { timeout: 15000 });
    await waitForSettledAnimations(page, '#history-modal');
    const mobile = await page.evaluate(() => {
      const content = document.querySelector('.cycle-history-content');
      const controls = document.querySelector('.history-controls');
      const focused = document.querySelector('.chart-section[data-history-metric="governance"]');
      const actions = document.querySelector('.cycle-history-header-actions');
      const sourceStrip = document.querySelector('.cycle-history-lead');
      const actionRect = actions?.getBoundingClientRect();
      const stripRect = sourceStrip?.getBoundingClientRect();
      actions?.scrollIntoView({ block: 'center', behavior: 'instant' });
      const actionSizes = Array.from(actions?.querySelectorAll('button') || []).filter((button) => button.offsetParent).map((button) => {
        const rect = button.getBoundingClientRect();
        const style = getComputedStyle(button);
        const x = rect.left + rect.width / 2;
        const reach = [rect.top - 3, rect.bottom + 3].every((y) => document.elementFromPoint(x, y)?.closest('button') === button);
        return { width: rect.width, height: rect.height, reach, cssWidth: style.width, cssHeight: style.height, transform: style.transform };
      });
      const contentStyle = content ? getComputedStyle(content) : null;
      const overlayStyle = getComputedStyle(document.querySelector('#history-modal'));
      const actionAncestors = [];
      for (let node = actions; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        actionAncestors.push({
          id: node.id || '',
          className: typeof node.className === 'string' ? node.className : '',
          transform: style.transform,
          zoom: style.zoom,
          animation: style.animationName
        });
      }
      return {
        bodyOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        contentInsideViewport: Boolean(content && content.getBoundingClientRect().left >= -1 && content.getBoundingClientRect().right <= window.innerWidth + 1),
        controlsInsideViewport: Boolean(controls && controls.getBoundingClientRect().right <= window.innerWidth + 1),
        focused: focused?.getAttribute('aria-current') || '',
        range: document.querySelector('#history-modal')?.dataset.historyRange || '',
        actionSizes,
        contentTransform: contentStyle?.transform || '',
        contentAnimation: contentStyle?.animationName || '',
        overlayTransform: overlayStyle.transform,
        viewportScale: window.visualViewport?.scale || 1,
        actionAncestors,
        headerActionsClear: Boolean(actionRect && stripRect && actionRect.bottom <= stripRect.top + 1)
      };
    });
    assert(mobile.bodyOverflow <= 1
      && mobile.contentInsideViewport
      && mobile.controlsInsideViewport
      && mobile.focused === 'true'
      && mobile.range === 'all'
      && mobile.headerActionsClear
      && mobile.overlayTransform === 'none'
      && mobile.actionSizes.length === 1
      && mobile.actionSizes.every(({ width, reach }) => width >= 43.9 && reach),
    `Cycle History: mobile focus, action geometry, or source-strip containment failed ${JSON.stringify(mobile)}`);
    await page.keyboard.press('Escape');

    await context.close();
    assert(issues.length === 0, `Cycle History Chamber browser issues:\n${issues.join('\n')}`);
    log('ok - Cycle History direct route, range, metric focus, close lifecycle, entry focus, and mobile smoke');
  }

  return { smokeLedgerFlowChamber, smokeWhaleWatchChamber, smokeCycleHistoryChamber };
}
