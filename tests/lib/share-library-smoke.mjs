import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

/** Empty pixels between a picture's edge and the nearest thing drawn on it. */
async function clearMargin(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const drawn = (x, y) => [0, 1, 2].some(channel => Math.abs(data[(y * width + x) * channels + channel] - data[channel]) > 24);
  for (let inset = 0; inset < Math.min(width, height) / 2; inset += 1) {
    for (let x = inset; x < width - inset; x += 1) if (drawn(x, inset) || drawn(x, height - 1 - inset)) return inset;
    for (let y = inset; y < height - inset; y += 1) if (drawn(inset, y) || drawn(width - 1 - inset, y)) return inset;
  }
  return Math.min(width, height) / 2;
}

// Every other suite stubs html2canvas, so none of them can see a share image
// that is cut off, overprinted or never made. This one runs the pinned library
// for each launcher card and each feature that builds its own image.

// Runs beneath the app's own wrapper and records what the library is about to paint.
const CLONE_PROBE = `;(() => {
  const render = window.html2canvas;
  const name = (node) => node.textContent.trim().replace(/\\s+/g, ' ').slice(0, 40);
  const inspect = (doc, root) => {
    const style = (node) => doc.defaultView.getComputedStyle(node);
    const frameOf = (node) => node.getBoundingClientRect();
    const rootFrame = frameOf(root);
    const painted = [...root.querySelectorAll('*')].filter((node) => {
      if (node.childElementCount || !node.textContent.trim() || !node.getClientRects().length) return false;
      if (['STYLE', 'SCRIPT', 'TITLE', 'DESC', 'OPTION'].includes(node.tagName.toUpperCase()) || node.closest('svg')) return false;
      const box = frameOf(node);
      return box.width > 1 && box.height > 1 && style(node).visibility !== 'hidden' && Number(style(node).opacity) > 0;
    });
    const cutOff = painted.filter((node) => {
      if (style(node).overflowX !== 'visible' && node.scrollWidth > node.clientWidth + 1) return true;
      const text = frameOf(node);
      for (let box = node.parentElement; box && root.contains(box); box = box.parentElement) {
        if (box !== root && style(box).overflowX === 'visible') continue;
        const frame = frameOf(box);
        if (text.top < frame.top - 1.5 || text.left < frame.left - 1.5 || text.right > frame.right + 1.5 || text.bottom > frame.bottom + 1.5) return true;
      }
      return false;
    });
    const lines = painted.map((node) => {
      const range = doc.createRange();
      range.selectNodeContents(node);
      return { node, box: range.getBoundingClientRect() };
    });
    const overprinted = [];
    lines.forEach((a, index) => lines.slice(index + 1).forEach((b) => {
      const width = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      const height = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      const smaller = Math.min(a.box.width * a.box.height, b.box.width * b.box.height);
      if (width > 0 && height > 0 && width * height > smaller * 0.35) overprinted.push(name(a.node) + ' / ' + name(b.node));
    }));
    const spilled = lines.filter(({ node, box }) => box.right > frameOf(node.parentElement).right + 2).map(({ node }) => name(node));
    const wideCharts = [...root.querySelectorAll('svg')].filter((chart) => (
      frameOf(chart).width > 0 && frameOf(chart).right > frameOf(chart.parentElement).right + 2
    )).length;
    const brush = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const luminance = () => [...brush.getImageData(0, 0, 1, 1).data].slice(0, 3)
      .map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4))
      .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0);
    const fainterThan = (limit) => painted.filter((node) => {
      if (node.closest('[data-text-pending]')) return false; // Loading bubbles hide their filler on purpose.
      const layers = [];
      for (let box = node; box; box = box.parentElement) {
        const { backgroundColor, backgroundImage } = style(box);
        const solidStop = backgroundImage.match(/rgb\\([^)]*\\)/g)?.at(-1);
        layers.unshift(backgroundColor, ...(solidStop ? [solidStop] : []));
      }
      [...layers].forEach((color) => { brush.fillStyle = color; brush.fillRect(0, 0, 1, 1); });
      const behind = luminance();
      brush.fillStyle = style(node).color;
      brush.fillRect(0, 0, 1, 1);
      const front = luminance();
      return (Math.max(front, behind) + 0.05) / (Math.min(front, behind) + 0.05) < limit;
    }).map(name);
    const arrows = [...root.querySelectorAll('select')].filter((node) => style(node).backgroundImage !== 'none').length;
    const waiting = [...root.querySelectorAll('[data-text-pending]')].map((node) => node.textContent.trim()).filter((text) => text.length > 3);
    const filler = painted.filter((node) => !node.closest('[data-text-pending]') && waiting.some((text) => node.textContent.includes(text))).map(name);
    return { arrows, filler, text: painted.map(name).join(' | '), invisible: fainterThan(1.6), faint: fainterThan(2.5), cutOff: cutOff.map(name), spilled, overprinted, wideCharts, width: rootFrame.width, height: root.scrollHeight };
  };
  window.html2canvas = (element, options = {}) => render(element, {
    ...options,
    onclone: async (doc, root) => {
      await options.onclone?.(doc, root);
      const croppedPhotos = [];
      for (const photo of root.querySelectorAll('img')) {
        // The library reads naturalWidth as file pixels; responsive photos report CSS pixels.
        const file = new Image();
        file.src = photo.currentSrc || photo.src;
        await file.decode().catch(() => {});
        if (file.naturalWidth !== photo.naturalWidth) croppedPhotos.push(photo.src.split('/').pop());
      }
      window.__shareClone = { ...inspect(doc, root), croppedPhotos };
    }
  });
})();`;

/** One open Promotion vote whose period, epoch, roster and ballots agree. */
async function openLiveVote(context) {
  const now = Date.now();
  const at = (hours) => new Date(now + hours * 60 * 60 * 1000).toISOString();
  const period = {
    index: 173, epoch: 91, kind: 'promotion', status: 'active', firstLevel: 1500000, lastLevel: 1700000,
    startTime: at(-24), endTime: at(24), totalBakers: 10, totalVotingPower: 10000000, ballotsQuorum: 50, supermajority: 80,
    yayBallots: 6, yayVotingPower: 6000000, nayBallots: 1, nayVotingPower: 1000000, passBallots: 0, passVotingPower: 0
  };
  const voters = Array.from({ length: 10 }, (_, index) => ({
    delegate: { address: `tz1${'a'.repeat(32)}${index}`, alias: `Ballot Baker ${index + 1}` },
    votingPower: 1000000,
    status: index > 6 ? 'none' : index ? 'voted_yay' : 'voted_nay'
  }));
  const ballots = voters.slice(0, 7).map((voter, index) => ({
    ...voter, vote: index ? 'yay' : 'nay', id: index + 1, period: { index: 173 }, timestamp: at(index - 10)
  })).reverse();
  await context.route(/\/v1\/(voting\/periods\/(current|173\/voters)|voting\/epochs\/(current|91)|operations\/ballots)(\?|$)/, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/voters')) return route.fulfill({ json: voters });
    if (url.pathname.endsWith('/ballots')) {
      return url.searchParams.get('period') === '173' ? route.fulfill({ json: ballots }) : route.fallback();
    }
    return route.fulfill({
      json: url.pathname.includes('/epochs/')
        ? { index: 91, periods: [period], proposals: [{ hash: 'PtBallot', status: 'active' }] }
        : period
    });
  });
}

// Proposal, Cooldown and Adoption, with the Vienna totals of December 23, 2026.
/** Ten finished cycles, one of them without a receipt, then the open and future ones. */
async function openAttestationHistory(context) {
  await context.route(/\/rewards\/bakers\/.*expectedAttestations/, async (route) => {
    const head = 1278;
    await route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(Array.from({ length: 12 }, (_, index) => head + 2 - index).filter((cycle) => cycle !== 1274).map((cycle) => ({
        cycle,
        expectedAttestations: 10000,
        attestations: cycle > head ? 0 : cycle === head ? 4000 : cycle === 1272 ? 9300 : 9990,
        missedAttestations: cycle > head ? 0 : cycle === head ? 900 : cycle === 1272 ? 700 : 10
      })))
    });
  });
}

const openQuietPeriod = (kind) => async (context) => {
  const at = (hours) => new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
  const totals = { epoch: 103, totalBakers: 187, totalVotingPower: 657627160415998 };
  const period = {
    ...totals, index: 191, kind, status: 'active', firstLevel: 16277089, lastLevel: 16478688,
    startTime: at(-150), endTime: at(76.5), ...(kind === 'proposal' ? { upvotesQuorum: 5, proposalsCount: 2 } : {})
  };
  const ballot = {
    ...totals, index: 190, kind: kind === 'testing' ? 'exploration' : 'promotion', status: 'success',
    startTime: at(-500), endTime: at(-150), ballotsQuorum: 46.6, supermajority: 80,
    yayBallots: 120, yayVotingPower: 407728839457918, nayBallots: 3, nayVotingPower: 13152543208319,
    passBallots: 20, passVotingPower: 65762716041599
  };
  const initiator = { address: `tz1${'a'.repeat(33)}`, alias: 'QA Baker' };
  const proposals = [
    { hash: 'PtViennaBpBo7SqMhW2PbXBeBDnKS4QyyaBb3pQNkAx86WL8Ezc', upvotes: 23, votingPower: 14364415459016, status: 'active', initiator },
    { hash: 'PsViennaAZVMmEM7Fm8VfaY6fyRkyLiN7Cv96jM2yJywf24zK1N', upvotes: 6, votingPower: 4949215774794, status: kind === 'proposal' ? 'active' : 'skipped', initiator }
  ];
  const epoch = { index: 103, status: 'voting', proposals, periods: kind === 'proposal' ? [period] : [ballot, period] };
  await context.route(/\/v1\/(voting\/periods\/(current|190\/voters)|voting\/epochs\/(current|103)|operations\/(ballots|proposals))(\?|$)/, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.includes('/epochs/')) return route.fulfill({ json: epoch });
    return route.fulfill({ json: pathname.endsWith('/current') ? period : [] });
  });
};

const LIBRARY_READBACK_NOTICE = /Canvas2D: Multiple readback operations using getImageData/;

export async function smokeShareLibrary(browser, baseUrl, {
  part, address, assert, attachIssueCollectors, installFeatureMocks, log, waitForShareModal
}) {
  const library = await readFile(require.resolve('html2canvas/dist/html2canvas.min.js'), 'utf8');

  const openPage = async (label, { theme = 'valley', viewport = { width: 1440, height: 1000 }, path = '/', storage = {}, prepare, mobile = false } = {}) => {
    const issues = [];
    const context = await browser.newContext({
      viewport,
      // Real screens: photos offered in several sizes only misreport themselves above 1x.
      deviceScaleFactor: mobile ? 3 : 2,
      serviceWorkers: 'block',
      acceptDownloads: true,
      ...(mobile ? { hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Mobile Safari/537.36' } : {})
    });
    await installFeatureMocks(context);
    await prepare?.(context);
    await context.route('**/html2canvas@1.4.1/**', (route) => route.fulfill({
      contentType: 'application/javascript; charset=utf-8',
      body: library + CLONE_PROBE
    }));
    await context.addInitScript((values) => {
      Object.entries(values).forEach(([key, value]) => {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
      });
    }, {
      'tezos-systems-theme': theme,
      'tezos-toured': '1',
      'tezos-welcomed': '1',
      'tezos-systems-my-tezos-dismissed': '1',
      ...storage
    });
    const page = await context.newPage();
    attachIssueCollectors(page, label, issues);
    const response = await page.goto(`${baseUrl}${path}`, { waitUntil: 'domcontentloaded' });
    assert(response?.ok(), `${label}: page failed with HTTP ${response?.status()}`);
    return {
      page,
      issues,
      close: async () => {
        await context.close();
        const unexpected = issues.filter((issue) => !LIBRARY_READBACK_NOTICE.test(issue));
        assert(unexpected.length === 0, `${label} browser issues:\n${unexpected.join('\n')}`);
      }
    };
  };

  const checkClone = ({ clone, isBlank }, label, problems, { isCard = false } = {}) => {
    if (isBlank) problems.push(`${label} is a blank image`);
    if (!clone) problems.push(`${label}: the library never ran`);
    else {
      if (clone.cutOff.length) problems.push(`${label} cuts off: ${clone.cutOff.join('; ')}`);
      if (clone.overprinted.length) problems.push(`${label} overprints: ${clone.overprinted.slice(0, 6).join('; ')}`);
      const hidden = isCard ? clone.faint : clone.invisible;
      if (hidden.length) problems.push(`${label} hides: ${hidden.join('; ')}`);
      if (!isCard && clone.spilled.length) problems.push(`${label} runs into its neighbor: ${clone.spilled.join('; ')}`);
      if (clone.arrows) problems.push(`${label}: ${clone.arrows} dropdown arrows would land mid-field`);
      if (clone.croppedPhotos.length) problems.push(`${label} crops ${clone.croppedPhotos.join(', ')} to a corner`);
      if (clone.filler.length) problems.push(`${label} prints loading filler as fact: ${clone.filler.join('; ')}`);
      if (clone.wideCharts) problems.push(`${label}: ${clone.wideCharts} charts run past their panel`);
    }
  };

  const readShare = async (page, label, issues) => {
    // Reports read their sources first, so a busy machine needs longer than the modal check allows.
    await page.locator('#share-modal.visible').waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
    await waitForShareModal(page, label, issues);
    const share = await page.evaluate(async () => {
      const image = document.querySelector('#share-modal .share-modal-preview img');
      await image.decode();
      const sample = document.createElement('canvas');
      sample.width = sample.height = 96;
      const pixels = sample.getContext('2d', { willReadFrequently: true });
      pixels.drawImage(image, 0, 0, 96, 96);
      const { data } = pixels.getImageData(0, 0, 96, 96);
      const shades = new Set();
      for (let index = 0; index < data.length; index += 4) shades.add(`${data[index] >> 4},${data[index + 1] >> 4},${data[index + 2] >> 4}`);
      return { clone: window.__shareClone, isBlank: shades.size < 6, width: image.naturalWidth, height: image.naturalHeight };
    });
    if (process.env.SHARE_IMAGE_DIR) {
      const src = await page.locator('#share-modal .share-modal-preview img').getAttribute('src');
      const { writeFile } = await import('node:fs/promises');
      await writeFile(`${process.env.SHARE_IMAGE_DIR}/${label.replace(/[^\w-]+/g, '-')}.png`, Buffer.from(src.split(',')[1], 'base64'));
    }
    return share;
  };

  const shareCards = async ({ name, count, ...options }) => {
    const label = `share library cards ${name}`;
    const { page, issues, close } = await openPage(label, options);
    await page.locator('#live-head-stack .live-head-row[data-health-level]').first().waitFor({ state: 'visible', timeout: 20000 });
    await page.evaluate(() => document.querySelectorAll('.chamber-category-toggle[aria-expanded="false"]').forEach((toggle) => toggle.click()));
    // Launchers load as they come into view.
    await page.waitForFunction(() => {
      const waiting = document.querySelector('.chamber-entry-card.chamber-entry-skeleton, .chamber-entry-card[aria-busy="true"]');
      waiting?.scrollIntoView({ block: 'center' });
      return !waiting;
    }, null, { timeout: 30000, polling: 250 });
    const ids = await page.evaluate(() => [...document.querySelectorAll('.chamber-entry-card[id]')]
      .filter((card) => card.querySelector(':scope > .card-share-btn')).map((card) => card.id));
    // The image keeps the Tezos X transactions only when they fit, so two are left
    // for it: their names have a color of their own that must stay readable.
    await page.locator('#tezlink-entry-tape .tezlink-tape-method:not(:has(span))').first().waitFor({ state: 'attached', timeout: 20000 });
    await page.evaluate(() => document.querySelectorAll('#tezlink-entry-tape .tezlink-tape-row').forEach((row, index) => { if (index > 1) row.remove(); }));
    // One card is shared while its facts are still on their way.
    await page.evaluate(() => {
      const wait = (selector, filler) => {
        const slot = document.querySelector(`#tezlink-entry-card ${selector}`);
        slot.innerHTML = `<span data-text-pending="true">${filler}</span>`;
      };
      wait('.stat-value', '$00.0M');
      wait('.chamber-entry-status', 'Head 00,000,000');
      wait('.tezlink-entry-metric strong', '000.0K');
    });
    assert(ids.length >= count, `${label}: expected at least ${count} shareable cards, saw ${ids.join(', ')}`);

    const problems = [];
    for (const id of ids) {
      await page.evaluate((cardId) => {
        window.__shareClone = null;
        document.querySelector(`#${cardId} > .card-share-btn`).click();
      }, id);
      const share = await readShare(page, `${label} ${id}`, issues);
      checkClone(share, id, problems, { isCard: true });
      if (!/tezos\.systems\//.test(share.clone?.text || '')) problems.push(`${id} lost its link`);
      if (Math.abs(share.width / share.height - 1200 / 630) > 0.01) problems.push(`${id} is ${share.width}x${share.height}`);
      await page.locator('#share-modal .share-modal-close').click();
      await page.locator('#share-modal').waitFor({ state: 'detached', timeout: 5000 });
    }
    assert(problems.length === 0, `${label}:\n${problems.join('\n')}`);
    await close();
    log(`ok - ${label} (${ids.length})`);
  };

  const openMyTezos = async (page) => {
    await page.waitForFunction(() => typeof window.tezosSystemsOpenMyTezos === 'function', null, { timeout: 15000 });
    await page.evaluate(() => window.tezosSystemsOpenMyTezos());
    await page.waitForFunction(() => window._myTezosData?.story, null, { timeout: 20000 });
  };
  const click = async (page, selector) => {
    await page.locator(selector).first().waitFor({ state: 'attached', timeout: 20000 });
    await page.evaluate((target) => document.querySelector(target).click(), selector);
  };
  const account = { 'tezos-systems-my-baker-address': address };
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const localDay = [yesterday.getFullYear(), yesterday.getMonth() + 1, yesterday.getDate()].map((part) => String(part).padStart(2, '0')).join('-');

  const FEATURES = [
    { name: 'My Tezos story', storage: account, expected: /Days on Tezos/, run: async (page) => { await openMyTezos(page); await click(page, '.story-share-btn'); } },
    { name: 'My Tezos era', storage: account, expected: /First seen/, run: async (page) => { await openMyTezos(page); await click(page, '.tezos-era-share-btn'); } },
    { name: 'My Tezos summary', storage: account, expected: /Portfolio/, run: async (page) => { await openMyTezos(page); await click(page, '#drawer-share-btn'); } },
    { name: 'baker report', storage: account, prepare: openAttestationHistory, expected: /Baker Report Card.*98\.91%.*7 of the last 8 cycles.*Lowest 93\.00%, cycle 1272.*90%.*1273.*no data.*1275.*1277.*Attested, cycle 1277.*99\.90%/is, run: async (page) => { await openMyTezos(page); await click(page, '.report-card-btn'); } },
    { name: 'rewards export', storage: account, expected: /All rewards so far/, download: true, run: async (page) => { await openMyTezos(page); await click(page, '#rt-share-btn'); } },
    { name: 'streak', storage: { tezos_streak_count: '99', tezos_streak_last_visit: localDay }, expected: /100 days straight/, run: (page) => click(page, '.signal-bloom button') },
    {
      name: 'calculator',
     
      path: '/#calculator',
      expected: /over 5 years/,
      run: async (page) => {
        await page.locator('#calculator-section.visible').waitFor({ state: 'visible', timeout: 20000 });
        await page.locator('#calc-amount').fill('10000');
        await page.locator('#calc-delegate-payout-assumption').fill('80');
        await page.waitForFunction(() => document.querySelectorAll('#calc-compound-body .calc-compound-row').length === 5, null, { timeout: 20000 });
        await click(page, '#calc-projection-share-btn');
        await page.locator('#calc-projection-show-amounts').check();
        await page.locator('#calc-projection-generate').click();
      }
    },
    {
      name: 'Nakamoto',
      path: '/#health',
      expected: /Halt \/ fault/,
      run: async (page) => {
        await page.locator('#health-nc-share').waitFor({ state: 'attached', timeout: 20000 });
        await click(page, '#health-nc-share');
      }
    },
    {
      name: 'decentralization',
      path: '/#health',
      expected: /Can halt.*\b1 \| largest baker holds over 1\/3.*Can finalize.*\b2 \| largest bakers hold over 2\/3.*Top 10 bakers.*100\.0%.*Latest Octez.*7 of 8.*5\/6 RPCs.*Public access checked \w/is,
      run: async (page) => {
        await page.locator('#health-decentralization-share').waitFor({ state: 'attached', timeout: 20000 });
        await click(page, '#health-decentralization-share');
      }
    },
    {
      name: 'network moment',
      expected: /Milestone Card/,
      run: (page) => page.evaluate(async () => {
        const { captureNetworkMomentShare } = await import('/js/ui/share.js');
        await captureNetworkMomentShare({ id: 'smoke-staking-50', emoji: '🎯', title: 'Staking hits 50%!', tweet: 'Tezos staking just crossed 50%!', timestamp: Date.now() });
      })
    },
    {
      name: 'vote room',
      path: '/#chamber',
      prepare: openLiveVote,
      expected: /Live Vote Room/,
      run: (page) => click(page, '#chamber-share-vote[data-chamber-share-wired]:not([disabled])')
    },
    ...[
      ['proposal race', 'proposal', /Vienna B is ahead.*Proposal period closes in \| 3d 4h \| Estimated .* UTC.*2\.18%.*0\.75%.*5% needed/],
      ['cooldown', 'testing', /one more vote to go.*Promotion vote opens in \| 3d 4h \| Estimated .* UTC · level 16,.*Exploration turnout/],
      ['adoption', 'adoption', /Activates in \| 3d 4h \| Estimated .* UTC · level 16,.*Promotion turnout/]
    ].map(([name, kind, expected]) => ({
      name: `governance ${name}`, path: '/#chamber', prepare: openQuietPeriod(kind), expected,
      run: (page) => click(page, '#chamber-share-vote:not([disabled])')
    })),
    {
      name: 'history window',
     
      path: '/#history',
      expected: /^(?!.*Continue exploring).*How Tezos has changed.*320\.8M tez/,
      run: async (page) => {
        await page.waitForFunction(() => { const room = document.getElementById('history-modal'); return room.getAttribute('aria-busy') !== 'true' && [...room.querySelectorAll('.history-metric-coverage')].filter(line => /\d/.test(line.textContent)).length >= 7; }, null, { timeout: 20000 });
        await click(page, '#history-share-btn');
      }
    }
  ];

  const shareFeature = async ({ name, expected, run, download, ...options }) => {
    const label = `share library ${name}`;
    const { page, issues, close } = await openPage(label, options);
    const saved = download ? page.waitForEvent('download', { timeout: 40000 }) : null;
    await run(page);
    let share;
    if (saved) {
      const file = await saved;
      if (process.env.SHARE_IMAGE_DIR) await file.saveAs(`${process.env.SHARE_IMAGE_DIR}/${label.replace(/[^\w-]+/g, '-')}.png`);
      share = { clone: await page.evaluate(() => window.__shareClone), margin: await clearMargin(await file.path()) };
    } else {
      share = await readShare(page, label, issues);
    }
    const problems = [];
    checkClone(share, name, problems);
    if (share.margin < 24) problems.push(`${name}: words come within ${share.margin}px of the picture's edge`);
    if (!expected.test(share.clone?.text || '')) problems.push(`${name} is missing its content: ${(share.clone?.text || '').slice(0, 600)}`);
    assert(problems.length === 0, `${label}:\n${problems.join('\n')}`);
    await close();
    log(`ok - ${label}`);
  };

  const failures = [];
  // Valley is the default theme, so it is painted on both screens and, for the
  // cards, in its winter scene. Clean is the one light theme.
  const phone = { viewport: { width: 390, height: 844 }, mobile: true };
  const onPhone = (theme) => FEATURES.map((feature) => () => shareFeature({
    ...feature, ...phone, theme, name: `${feature.name} ${theme} phone`
  }));
  const jobs = {
    cards: () => [
      () => shareCards({ name: 'winter Valley desktop', count: 18, path: '/?theme=valley&season=winter' }),
      () => shareCards({ name: 'winter Valley phone', count: 18, path: '/?theme=valley&season=winter', ...phone })
    ],
    features: () => [...FEATURES.map((feature) => () => shareFeature(feature)), ...onPhone('valley')],
    clean: () => [() => shareCards({ name: 'Clean phone', count: 18, theme: 'clean', ...phone }), ...onPhone('clean')]
  }[part]();
  // Three pages at a time keeps the suite short without starving the browser.
  await Promise.all([0, 1, 2].map(async () => {
    while (jobs.length) await jobs.shift()().catch((error) => failures.push(error.message));
  }));
  assert(failures.length === 0, failures.join('\n\n'));
}
