import { installChamberClock } from './lib/chamber-clock.mjs';
import { waitForSettledAnimations } from './lib/smoke-animation-ready.mjs';

const rooms = [
  { route: 'history', query: '?range=7d&metric=price', ms: 300_000, focus: '[data-history-focus="price"]',
    subject: '#chart-price', title: '#history-modal-title', control: '.time-range-btn[aria-pressed="true"]' },
  { route: 'ledger-flow', ms: 300_000, focus: '#ledger-flow-counterparty-query',
    subject: '[data-chamber-verdict="ledger-flow"]', title: '#ledger-flow-title', control: '[data-ledger-window][aria-pressed="true"]' },
  { route: 'domains', ms: 120_000, focus: '#tezos-domains-lookup-input',
    subject: '.td-block', title: '#tezos-domains-title' },
  { route: 'pulse', ms: 120_000, focus: '[data-network-pulse-metric="xtzPrice"] a',
    subject: '[data-network-pulse-metric="xtzPrice"] [data-pulse-value]', title: '.network-pulse-header .chamber-title' }
];

export async function smokeAnalyticsPolling(browser, baseUrl, { installFeatureMocks, attachIssueCollectors, assert, log, SAMPLE_ADDRESS }) {
  const issues = [];
  for (const [theme, width] of [['matrix', 1366], ['clean', 390]]) {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: 844 } });
    try {
      await installFeatureMocks(context, { ledgerFlowMocks: true, whaleChamberMocks: true });
      await installChamberClock(context);
      await context.addInitScript(({ theme, address }) => {
        localStorage.setItem('tezos-systems-theme', theme);
        localStorage.setItem('tezos-systems-ledger-flow-target', address);
        // Advance cache clocks without advancing browser animation or request deadlines.
        const now = Date.now;
        window.revision = 0;
        Date.now = () => now() + window.revision * 660_000;
        const read = window.fetch.bind(window);
        window.fetch = async (...args) => {
          const response = await read(...args);
          const url = new URL(args[0]?.url || args[0], location.href);
          if (url.pathname.endsWith('/market_history')) {
            const rows = await response.json();
            if (window.failRefresh) return Response.json({ unavailable: true });
            rows.at(-1).price_usd = 2 + window.revision;
            return Response.json(rows);
          }
          if (url.host === 'api.tezos.domains') {
            const result = await response.json();
            if (window.failRefresh) return Response.json({ errors: [{ message: 'fixture delayed' }] });
            if (result.data.block) result.data.block.level += window.revision;
            if (String(args[1]?.body).includes('TezosDomainsNameLookup')) window.lookups = (window.lookups || 0) + 1;
            return Response.json(result);
          }
          if (url.pathname.endsWith('/transactions') && url.searchParams.has('anyof.sender.target')) {
            const rows = await response.json();
            if (window.failRefresh) return Response.json([]);
            rows[0].amount = Number(rows[0].amount) + 1_000_000 * window.revision;
            return Response.json(rows);
          }
          return response;
        };
      }, { theme, address: SAMPLE_ADDRESS });
      for (const room of rooms) {
        const page = await context.newPage();
        const label = room.route + ' ' + width;
        attachIssueCollectors(page, label, issues);
        await page.goto(baseUrl + '/' + room.route + '/' + (room.query || ''), { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(route => document.documentElement.dataset.chamberReady === route, room.route);
        await page.locator(room.subject).waitFor({ state: 'visible' });
        if (room.route === 'domains') {
          await page.locator(room.focus).fill('viral.tez');
          await page.locator('#tezos-domains-lookup-form').evaluate(form => form.requestSubmit());
          await page.locator('#tezos-domains-lookup-result.success').waitFor();
        }
        await waitForSettledAnimations(page, '.chamber-room-scroll');
        await page.evaluate(room => {
          const subject = document.querySelector(room.subject);
          const roomScroll = subject.closest('.chamber-room-scroll');
          const focus = document.querySelector(room.focus);
          const title = document.querySelector(room.title);
          const control = room.control && document.querySelector(room.control);
          const chart = room.route === 'history' ? Chart.getChart(subject) : null;
          window.observed = () => {
            if (chart) return chart.data.datasets[0].data.at(-1).y;
            if (room.route === 'ledger-flow') return document.querySelector('.ledger-flow-body')._ledgerFlowModel.totals;
            return subject.textContent;
          };
          const tape = document.querySelector('.td-compact-list');
          if (tape) tape.scrollTop = 60;
          const disclosure = roomScroll.querySelector('details[data-chamber-disclosure]');
          if (disclosure) disclosure.open = true;
          focus.focus({ preventScroll: true });
          if (focus instanceof HTMLInputElement) {
            if (room.route === 'ledger-flow') focus.value = 'unfinished search';
            focus.setSelectionRange(1, 4);
          } else {
            const text = title.firstChild;
            getSelection().setBaseAndExtent(text, 0, text, 4);
          }
          roomScroll.scrollTop = 228;
          window.before = { roomScroll, subject, focus, title, chart, control, disclosure, scroll: roomScroll.scrollTop,
            page: scrollY, value: focus.value, tape, tapeTop: tape?.scrollTop, selection: getSelection().toString(),
            observed: JSON.stringify(window.observed()), url: location.href, lookups: window.lookups };
        }, room);
        const poll = () => page.evaluate(ms => window.__pollChamber(ms), room.ms);
        await page.evaluate(() => { window.revision++; });
        assert(await poll() === 1, label + ' should have one active timer');
        const state = await page.evaluate(async room => {
          const b = window.before;
          const style = getComputedStyle(b.title.closest('.chamber-header') || b.title);
          const current = {
            updated: b.observed !== JSON.stringify(window.observed()),
            identity: b.subject === document.querySelector(room.subject) && b.title.isConnected,
            selected: b.focus instanceof HTMLInputElement
              ? b.focus.value === b.value && b.focus.selectionStart === 1 && b.focus.selectionEnd === 4
              : b.selection.length > 0 && getSelection().toString() === b.selection,
            focus: b.focus === document.activeElement,
            control: !b.control || b.control === document.querySelector(room.control),
            scroll: b.scroll > 0 && b.scroll === b.roomScroll.scrollTop && scrollY === b.page,
            url: b.url === location.href,
            nested: !b.tape || (b.tape.isConnected && b.tapeTop === b.tape.scrollTop && window.lookups === b.lookups + 1),
            chart: !b.chart || (b.chart === Chart.getChart(b.subject) && b.chart.data.datasets[0].data.at(-1).y === 3),
            disclosure: !b.disclosure || (b.disclosure.isConnected && b.disclosure.open),
            settled: style.opacity === '1' && style.transform === 'none'
          };
          b.roomScroll.scrollTop += 45;
          const moved = b.roomScroll.scrollTop;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          current.followup = b.roomScroll.scrollTop === moved;
          return current;
        }, room);
        assert(Object.values(state).every(Boolean), label + ' quiet refresh ' + JSON.stringify(state));
        const value = await page.evaluate(() => {
          window.revision++;
          window.failRefresh = true;
          return JSON.stringify(window.observed());
        });
        const beforeFailure = issues.length;
        await poll();
        if (room.route !== 'ledger-flow') {
          const expected = room.route === 'domains'
            ? 'Tezos Domains chamber refresh failed Error: fixture delayed'
            : 'Supabase history table market_history unavailable; exposing an unavailable receipt until the next refresh succeeds. Error: market_history fetch returned a non-array response';
          assert(issues.length === beforeFailure + 1 && issues.at(-1).split('\n')[0] === label + ' console warning: ' + expected,
            label + ' unexpected source failure diagnostics ' + issues.slice(beforeFailure).join('\n'));
          issues.pop();
        }
        assert(await page.evaluate(() => JSON.stringify(window.observed())) === value, label + ' lost last-good reading');
        await page.evaluate(() => {
          window.failRefresh = false;
          window.revision++;
          window.__setChamberVisible(false);
        });
        assert(await poll() === 0, label + ' kept polling in background');
        await page.evaluate(() => window.__setChamberVisible(true));
        await page.waitForFunction(previous => JSON.stringify(window.observed()) !== previous, value, { timeout: 10_000 });
        await page.close();
        log('ok - ' + label + ' updates, preserves reading state, retains delayed data and catches up');
      }
    } finally {
      await context.close();
    }
  }
  assert(!issues.length, 'analytics polling issues ' + issues.join('\n'));
}
