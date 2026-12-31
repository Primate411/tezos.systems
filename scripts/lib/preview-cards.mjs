/**
 * What each room's preview picture says. One fact per room, read from the
 * published data files with a few live reads on top. A fact that cannot be read
 * is left out and the card falls back to plain words: a picture is seen for days,
 * so it must never say that something is missing.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getChamberCategories } from './chamber-catalog.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TZKT = 'https://api.tzkt.io/v1';

export const escapeHtml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const list = (value) => (Array.isArray(value) ? value : []);
const positive = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);
const count = (value) => Math.round(value).toLocaleString('en-US');
const percent = (value) => `${value.toFixed(1)}%`;
const usd = (value) => (value >= 1e6 ? `$${(value / 1e6).toFixed(1)}M` : value >= 1e3 ? `$${count(value)}` : `$${value.toFixed(2)}`);
const compactTez = (tez) => (tez >= 1e6 ? `${(tez / 1e6).toFixed(1)}M tez` : tez >= 1e4 ? `${Math.round(tez / 1e3)}K tez` : `${count(tez)} tez`);

export function formatClosing(iso) {
  const date = new Date(iso);
  if (!iso || !Number.isFinite(date.getTime())) return '';
  const text = date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
  return `Closes about ${text} UTC`;
}

const readJson = async (file) => {
  try { return JSON.parse(await fs.readFile(path.join(ROOT, file), 'utf8')); } catch { return null; }
};

async function readLive(url, options = {}) {
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
    return response.ok ? await response.json() : null;
  } catch { return null; }
}

/** Everything the cards may quote. `live: false` keeps to the files in the repository. */
export async function readPreviewFacts({ live = true, history = null } = {}) {
  const [report, milestones, ecosystem, capital, whales, metals, uranium, minerals, crp, maxis, l2, ttcrowd, hacktez, protocols] = await Promise.all([
    'governance-refresh-report', 'milestone-catalog', 'ecosystem-entry-summary', 'capital-entry-summary', 'whale-watch', 'metals-entry-summary',
    'uranium-entry-summary', 'minerals-snapshot', 'tezoscrp-summary', 'maxis/entry-summary', 'maxis-l2-governance',
    'community-funding-ttcrowd-preview', 'community-funding-hacktez-preview', 'protocol-data'
  ].map((name) => readJson(`data/${name}.json`)));
  const facts = { report, milestones, ecosystem, capital, whales, metals, uranium, minerals, crp, maxis, l2, ttcrowd, hacktez, protocols };
  if (!live) return facts;
  const [voters, delegates, blocks, domains, stakedHistory] = await Promise.all([
    readLive(`${TZKT}/voting/periods/current/voters?limit=10000&select=status`),
    readLive(`${TZKT}/delegates?active=true&limit=10000&select=address,consensusAddress,bakingPower`),
    readLive(`${TZKT}/blocks?sort.desc=level&limit=1&select=level,lbToggleEma`),
    readLive('https://api.tezos.domains/graphql', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{domains(where:{level:{equalTo:2},name:{endsWith:".tez"}}){totalCount}}' })
    }),
    history ? Promise.resolve().then(history).catch(() => null) : null
  ]);
  return { ...facts, voters, delegates, blocks, domains, stakedHistory };
}

// --- Pictures. Each is one SVG drawn from the figures it stands beside. ---
const svg = (body, label = '') => `<svg viewBox="0 0 440 400" role="img" aria-label="${escapeHtml(label)}">${body}</svg>`;

/** One dot per item, the first `lit` of them in the room's colour. */
function dots(total, lit) {
  const columns = Math.ceil(Math.sqrt(total * 1.12));
  const step = 440 / columns;
  return svg(Array.from({ length: total }, (_, index) => `<circle class="${index < lit ? 'on' : 'off'}" cx="${((index % columns + .5) * step).toFixed(1)}" cy="${((Math.floor(index / columns) + .5) * step).toFixed(1)}" r="${(step * .33).toFixed(1)}"/>`).join(''));
}

function ring(value, mark = null) {
  const radius = 160, length = 2 * Math.PI * radius;
  const angle = (mark ?? 0) * 3.6 - 90, at = (r) => `${(220 + r * Math.cos(angle * Math.PI / 180)).toFixed(1)}`, up = (r) => `${(200 + r * Math.sin(angle * Math.PI / 180)).toFixed(1)}`;
  return svg(`<circle class="track" cx="220" cy="200" r="${radius}"/>
    <circle class="fill" cx="220" cy="200" r="${radius}" stroke-dasharray="${(length * value / 100).toFixed(1)} ${length.toFixed(1)}" transform="rotate(-90 220 200)"/>
    ${mark === null ? '' : `<line class="mark" x1="${at(132)}" y1="${up(132)}" x2="${at(188)}" y2="${up(188)}"/>`}`);
}

function bars(values) {
  const top = Math.max(...values), step = 440 / values.length;
  return svg(values.map((value, index) => {
    const height = Math.max(8, 330 * value / top);
    return `<rect class="${index === values.length - 1 ? 'on' : 'soft'}" x="${(index * step + step * .14).toFixed(1)}" y="${(370 - height).toFixed(1)}" width="${(step * .72).toFixed(1)}" height="${height.toFixed(1)}" rx="5"/>`;
  }).join(''));
}

function line(values) {
  const low = Math.min(...values), span = Math.max(...values) - low || 1;
  const points = values.map((value, index) => [14 + index * 400 / (values.length - 1), 350 - 290 * (value - low) / span]);
  const path = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [x, y] = points.at(-1);
  return svg(`<polygon class="area" points="14,385 ${path} ${x.toFixed(1)},385"/><polyline class="stroke" points="${path}"/><circle class="on" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14"/>`);
}

/** Two flows meeting at one account, thicker where more moved. */
const flow = () => svg(`${[[40, 9], [120, 26], [200, 14], [290, 34], [365, 7]].map(([y, width]) => `<path class="soft-line" stroke-width="${width}" d="M8 ${y} C120 ${y} 120 200 208 200"/>`).join('')}${[[80, 38], [205, 12], [325, 20]].map(([y, width]) => `<path class="line" stroke-width="${width}" d="M232 200 C320 200 320 ${y} 432 ${y}"/>`).join('')}<circle class="node" cx="220" cy="200" r="52"/><text class="node-text" x="220" y="218">tz</text>`);

const tiles = (items, columns) => `<div class="tiles" style="--columns:${columns}">${items.map(([symbol, on = false]) => `<span class="tile${on ? ' on' : ''}">${escapeHtml(symbol)}</span>`).join('')}</div>`;
const rows = (items) => `<div class="rows">${items.map(([label, value = '']) => `<div class="row"><span>${escapeHtml(label)}</span>${value ? `<b>${escapeHtml(value)}</b>` : ''}</div>`).join('')}</div>`;
const element = (number, symbol, name) => `<div class="element"><small>${escapeHtml(number)}</small><strong${symbol.length > 2 ? ' class="long"' : ''}>${escapeHtml(symbol)}</strong><span>${escapeHtml(name)}</span></div>`;
const pill = (name, ending) => `<div class="pill"><span>${escapeHtml(name)}</span><b>${escapeHtml(ending)}</b></div>`;

/** The day a price or total was read, so an old picture cannot pass for today. */
const asOf = (iso) => {
  const date = new Date(iso);
  return iso && Number.isFinite(date.getTime()) ? `As of ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}` : '';
};

/** Two letters, plus what tells a follow-up apart: Pa and PaC, Us and Us2. */
export const shortName = (name) => name.slice(0, 2) + (name.match(/(?: ([A-Z])|(\d))$/)?.slice(1).find(Boolean) || '');

const milestone = (facts, id) => positive(facts.milestones?.tracks?.[id]?.current);

/** Funded active bakers, from the live list or the last milestone reading. */
function bakerCounts(facts) {
  const funded = Array.isArray(facts.delegates) ? facts.delegates.filter((baker) => Number(baker?.bakingPower) > 0) : [];
  if (funded.length) return { total: funded.length, tz4: funded.filter((baker) => String(baker.consensusAddress || baker.address || '').startsWith('tz4')).length, power: funded.map((baker) => Number(baker.bakingPower)).sort((a, b) => a - b) };
  const total = milestone(facts, 'bakers'), share = milestone(facts, 'tz4-adoption');
  return { total, tz4: total && share ? Math.round(total * share / 100) : null, power: [] };
}

function governanceCard(facts) {
  const vote = facts.report?.currentGovernance || {};
  const name = vote.proposalName || '';
  const closes = formatClosing(vote.endTime);
  const statuses = Array.isArray(facts.voters) ? facts.voters.map((voter) => voter?.status ?? voter).filter((status) => typeof status === 'string') : [];
  const voted = statuses.filter((status) => status !== 'none').length;
  const turnout = voted ? { big: `${voted} of ${statuses.length}`, picture: dots(statuses.length, voted), caption: 'Each dot is a baker. Lit means voted.' } : null;
  const yay = positive(vote.tally?.yayPct), participation = positive(vote.tally?.participationPct);

  if (vote.kind === 'proposal' && name) {
    if (turnout) return { ...turnout, line: `bakers have voted for the next Tezos upgrade. ${name} leads.`, note: closes };
    return { big: name, line: positive(vote.upvotes) ? `leads the race to be the next Tezos upgrade, with ${count(vote.upvotes)} bakers behind it.` : 'leads the race to be the next Tezos upgrade.', note: closes };
  }
  if (['exploration', 'promotion'].includes(vote.kind) && name) {
    // A handful of early votes is not a result yet.
    if (vote.tally && (participation || 0) < 5) return { big: name, line: 'is up for a vote. Watch the bakers decide.', note: closes, picture: turnout?.picture, caption: turnout?.caption };
    if (yay) return { big: `${yay.toFixed(0)}% yes`, line: `so far on ${name}, the next Tezos upgrade.`, note: closes, picture: turnout?.picture || ring(yay), caption: turnout?.caption || (participation ? `${participation.toFixed(0)}% of voting power has voted` : '') };
    if (turnout) return { ...turnout, line: `bakers have voted on ${name}, the next Tezos upgrade.`, note: closes };
    return { big: name, line: 'is up for a vote. Watch the bakers decide.', note: closes };
  }
  if (vote.kind === 'testing' && name) return { big: name, line: 'passed its first vote. The deciding vote comes next.', note: closes.replace('Closes', 'Next vote opens') };
  if (vote.kind === 'adoption' && name) return { big: name, line: 'won its votes and goes live on Tezos next.', note: closes.replace('Closes', 'Goes live') };
  return {
    big: 'Tezos votes', line: 'on its own upgrades. See what is on the table and who has voted.',
    picture: tiles(list(facts.protocols?.protocols).slice(-12).map((protocol, index, shown) => [shortName(protocol.name), index === shown.length - 1]), 4)
  };
}

const CARDS = {
  chambers: () => {
    const topics = getChamberCategories();
    const total = topics.reduce((sum, topic) => sum + topic.entryIds.length, 0);
    return { big: `${total} rooms`, line: 'Pick a question about Tezos. Get the live answer.', picture: rows(topics.slice(0, 4).map((topic) => [topic.title || topic.label])) };
  },
  my: () => ({ big: 'Your Tezos', line: 'Rewards, baker, votes and art for any address, on one page.', picture: pill('yourname', '.tez') }),
  anthology: (facts) => {
    const upgrades = milestone(facts, 'protocol-upgrades'), all = list(facts.protocols?.protocols);
    return {
      big: upgrades ? `${count(upgrades)} upgrades` : 'Every upgrade', line: 'Tezos keeps rewriting itself by vote. Here is every fight and every win.',
      picture: all.length ? tiles(all.slice(-20).map((protocol, index, shown) => [shortName(protocol.name), index === shown.length - 1]), 5) : ''
    };
  },
  history: (facts) => {
    const values = list(facts.stakedHistory).map(Number).filter((value) => value > 0);
    return { big: 'Rewind Tezos', line: 'Bakers, staking, price and votes, measured around the clock.', ...(values.length > 20 ? { picture: line(values), caption: 'Share of tez staked, last 30 days' } : { picture: flow() }) };
  },
  chamber: governanceCard,
  pulse: (facts) => {
    const transactions = milestone(facts, 'transactions'), staked = milestone(facts, 'staking'), { total } = bakerCounts(facts), cycle = milestone(facts, 'cycle');
    return {
      big: transactions ? `${Math.floor(transactions / 1e6)}M` : 'Tezos, live', line: transactions ? 'transactions on Tezos so far. See what it is doing right now.' : 'Every number that matters, on one page.',
      picture: rows([total && ['Bakers', count(total)], staked && ['Staked', percent(staked)], cycle && ['Cycle', count(cycle)]].filter(Boolean))
    };
  },
  capital: (facts) => {
    const xtz = facts.capital?.markets?.xtz, price = positive(xtz?.coin?.currentPriceUsd), prices = list(xtz?.priceHistory?.usd).map((row) => row.value).filter(positive);
    const tvl = list(facts.capital?.defi?.chains).reduce((sum, chain) => sum + (positive(chain?.tvl?.currentUsd) || 0), 0);
    return {
      note: asOf(xtz?.coin?.lastUpdated), big: price ? usd(price) : 'Money map', line: positive(tvl) ? `for one tez, and ${usd(tvl)} at work in Tezos and Etherlink apps.` : 'Follow the money across Tezos and Etherlink, from price to art.',
      ...(prices.length > 20 ? { picture: line(prices), caption: 'XTZ price, last 90 days' } : { picture: flow() })
    };
  },
  minerals: (facts) => {
    const all = list(facts.minerals?.taxonomy?.minerals);
    return { big: `${all.length || 60} minerals`, line: 'the U.S. calls critical. See who supplies them, and who does not.', picture: tiles(all.map(({ symbol }) => symbol).filter((symbol) => symbol?.length < 3).slice(0, 25).map((symbol) => [symbol, ['Co', 'Li', 'Cu'].includes(symbol)]), 5) };
  },
  uranium: (facts) => {
    const price = positive(facts.uranium?.market?.coin?.currentPriceUsd), prices = list(facts.uranium?.market?.priceHistoryUsd).map((row) => row.priceUsd).filter(positive);
    return { note: asOf(facts.uranium?.market?.coin?.lastUpdated), big: price ? usd(price) : 'Uranium', line: 'for one xU3O8, the uranium token on Etherlink.', ...(prices.length > 20 ? { picture: line(prices), caption: 'Price, last 90 days' } : { picture: element(92, 'U', 'Uranium') }) };
  },
  metals: (facts) => {
    const gold = list(facts.metals?.metals).find((metal) => metal.symbol === 'Au')?.quote, price = gold?.status === 'ok' ? positive(gold.priceUsdPerTroyOunce) : null;
    const months = list(facts.metals?.marketHistory?.series?.XAU?.rows).map((row) => row.priceUsdPerTroyOunce).filter(positive);
    return { note: price ? asOf(gold.observedAt) : '', big: price ? usd(price) : 'Eight metals', line: price ? 'for an ounce of gold. Seven more precious metals inside.' : 'from gold to osmium, with their prices side by side.', ...(months.length > 20 ? { picture: line(months), caption: 'Gold by month, last ten years' } : { picture: element(79, 'Au', 'Gold') }) };
  },
  ecosystem: (facts) => {
    const weeks = list(facts.ecosystem?.networkActivity?.weeks).filter((week) => week.status === 'complete').map((week) => positive(week.all?.activeWallets)).filter(Boolean);
    return weeks.length > 3
      ? { big: count(weeks.at(-1)), line: 'wallets were active on Tezos and Etherlink last week.', picture: bars(weeks), caption: 'Active wallets, week by week' }
      : { big: 'Who uses it?', line: 'The apps people open on Tezos and Etherlink, ranked every week.' };
  },
  whales: (facts) => {
    const day = facts.whales?.transfers24h, largest = positive(day?.largestOperation?.amountMutez), moves = list(day?.topFlowStories).map((story) => positive(story.grossObservedMutez)).filter(Boolean).slice(0, 16).reverse();
    return { note: largest ? asOf(day.largestOperation.timestamp) : '', big: largest ? compactTez(largest / 1e6) : 'Whale watch', line: largest ? 'in a single move. See who is shifting big money on Tezos.' : 'See who is shifting big money on Tezos.', ...(moves.length > 3 ? { picture: bars(moves), caption: 'The day’s biggest moves' } : { picture: flow() }) };
  },
  stake: (facts) => {
    const staked = milestone(facts, 'staking');
    return staked ? { big: percent(staked), line: 'of all tez is staked. See what yours could earn.', picture: ring(staked) } : { big: 'Stake your tez', line: 'See what yours could earn, and who is moving big stakes.' };
  },
  leaderboard: (facts) => {
    const { total, power } = bakerCounts(facts);
    return { big: total ? `${count(total)} bakers` : 'Every baker', line: 'want your tez. Compare them on facts, not hype.', ...(power.length > 40 ? { picture: bars(power.slice(-24)), caption: 'The 24 largest, by baking power' } : total ? { picture: dots(total, total) } : {}) };
  },
  maxis: (facts) => {
    const leaders = list(facts.maxis?.payload?.legacy?.leaders);
    const named = leaders.filter((leader) => /^[\w .'-]{3,18}$/.test(leader.alias || '')).slice(0, 3);
    return { big: leaders.length ? `${leaders.length} crowns` : 'Tezos Maxis', line: 'One wallet holds each. See who wears them now.', picture: rows(named.map((leader) => [leader.alias])), caption: named.length ? 'Some of today’s holders' : '' };
  },
  funding: (facts) => {
    const campaigns = positive(facts.ttcrowd?.openCount) || 0, projects = positive(facts.hacktez?.availableCount) || 0;
    return { big: campaigns + projects ? `${campaigns + projects} ideas` : 'Back an idea', line: 'from Tezos builders and artists could use your help today.', picture: rows([campaigns && ['Open campaigns', count(campaigns)], projects && ['Projects taking tips', count(projects)]].filter(Boolean)) };
  },
  tezoscrp: (facts) => {
    const people = positive(facts.crp?.totals?.people), top = list(facts.crp?.top_people).slice(0, 4);
    return { big: people ? `${count(people)} people` : 'Thank you', line: 'have been thanked for building the Tezos community. Are you one?', picture: rows(top.map((person) => [person.display_name, `${person.total_awards}×`])), caption: top.length ? 'Most awards so far' : '' };
  },
  health: (facts) => {
    const blocks = milestone(facts, 'blocks');
    return { big: blocks ? `${(Math.floor(blocks / 1e5) / 10).toFixed(1)}M blocks` : 'Is Tezos OK?', line: 'and counting. Watch each one land, and see who missed.', picture: svg(`<polyline class="stroke" points="8,220 96,220 122,176 150,220 186,220 212,70 246,348 276,220 312,220 336,186 362,220 432,220"/><circle class="on" cx="426" cy="220" r="14"/>`) };
  },
  tezosx: (facts) => {
    const chains = Object.fromEntries(list(facts.capital?.defi?.chains).map((chain) => [chain.id, positive(chain?.tvl?.currentUsd)]));
    return { note: chains.etherlink ? asOf(facts.capital.generatedAt) : '', big: chains.etherlink ? usd(chains.etherlink) : 'Tezos X', line: chains.etherlink ? 'is at work in apps on Etherlink, the fast lane of Tezos.' : 'Etherlink, the fast lane of Tezos, measured live.', picture: chains.etherlink && chains.tezos ? rows([['Etherlink', usd(chains.etherlink)], ['Tezos L1', usd(chains.tezos)]]) : flow() };
  },
  l2chamber: (facts) => {
    const voters = positive(facts.l2?.totals?.rankedActiveBakers), { total } = bakerCounts(facts);
    return voters && total >= voters ? { big: `${voters} of ${total}`, line: 'bakers have voted on how Etherlink is run.', picture: dots(total, voters), caption: 'Each dot is a baker. Lit means voted.' } : { big: 'Who runs it?', line: 'Tezos bakers vote on every Etherlink upgrade.' };
  },
  tz4: (facts) => {
    const { total, tz4 } = bakerCounts(facts);
    return total && tz4 ? { big: percent(100 * tz4 / total), line: 'of bakers now sign with the newer tz4 keys.', picture: dots(total, tz4), caption: 'Each dot is a baker. Lit means tz4.' } : { big: 'tz4 keys', line: 'See which bakers have switched to the newer keys.' };
  },
  lb: (facts) => {
    const average = positive(facts.blocks?.[0]?.lbToggleEma);
    if (!average) return { big: 'On or off?', line: 'Bakers decide whether Liquidity Baking pays out, block by block.' };
    const share = average / 2e7;
    return { big: share >= 50 ? 'Switched off' : 'Switched on', line: `Bakers vote on Liquidity Baking in every block. ${percent(share)} say off.`, picture: ring(share, 50), caption: 'It pays out below the 50% mark' };
  },
  'ledger-flow': () => ({ big: 'Follow the tez', line: 'Trace where any account’s money came from, and where it went.', picture: flow() }),
  domains: (facts) => {
    const total = positive(facts.domains?.data?.domains?.totalCount);
    return { big: total ? `${count(total)} names` : 'Get a name', line: total ? 'end in .tez. See who just took one.' : 'See who just took a .tez name, and what is up for grabs.', picture: pill('yourname', '.tez') };
  },
  ctez: () => ({ big: 'Old ctez?', line: 'There may be tez still locked behind it. Here is how to get it out.', picture: pill('ctez →', 'tez') })
};

/** The words and picture for one room, protocol story or widget. */
export function previewCard(route, facts = {}) {
  if (route.card) return route.card;
  const card = CARDS[route.canonicalSlug || route.slug]?.(facts || {});
  return card || { big: route.shortTitle, line: route.description };
}

export const storyElement = element;
export const storyRows = rows;

/** Only the words: a picture is drawn again when these change. */
export function cardWords(route, facts) {
  const { big, line, note = '', caption = '' } = previewCard(route, facts);
  // A new reading date alone is no reason for a new picture.
  return [route.shortTitle, big, line, note.startsWith('As of') ? '' : note, caption].join(' | ');
}

export function renderCard(route, facts = {}) {
  const card = previewCard(route, facts);
  const accent = route.accent || '#f3c47a';
  return `<!DOCTYPE html>
<html data-og-ready="false">
<head>
<meta charset="utf-8">
<style>
  @import url('https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=Orbitron:wght@700;900&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1200px; height: 630px; overflow: hidden; }
  body { --accent: ${accent}; position: relative; background: #182016; color: #fff4d6; font-family: 'Chakra Petch', sans-serif; }
  #valley-background-canvas { position: absolute !important; z-index: 0 !important; opacity: 1 !important; }
  .wash { position: absolute; inset: 0; z-index: 1; background:
    radial-gradient(circle at 82% 46%, color-mix(in srgb, var(--accent) 20%, transparent), transparent 40%),
    linear-gradient(90deg, rgba(9, 13, 9, .74), rgba(9, 13, 9, .42) 55%, rgba(9, 13, 9, .3)),
    linear-gradient(180deg, rgba(9, 13, 9, .1) 70%, rgba(9, 13, 9, .34)); }
  /* X lays the page title over the bottom left, so nothing is written below 520px. */
  .card { position: absolute; inset: 0 0 110px; z-index: 2; padding: 44px 60px 0; display: grid; grid-template: auto 1fr / 610px 1fr; column-gap: 50px; }
  .card.is-wide { grid-template-columns: 1fr; }
  .top { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; font-family: 'Orbitron', sans-serif; font-weight: 700; }
  .room { display: flex; align-items: center; gap: 16px; font-size: 33px; }
  .room::before { content: ''; width: 18px; height: 18px; border-radius: 50%; background: var(--accent); }
  .site { font-size: 25px; color: #f3c47a; }
  .words { align-self: center; min-width: 0; }
  .big { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 150px; line-height: 1.04; white-space: nowrap; width: max-content;
    background: linear-gradient(105deg, #fff8e6 10%, #f3c47a 70%, #dfa06f); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
  .line { margin-top: 20px; font-size: 43px; line-height: 1.2; font-weight: 600; text-wrap: balance; }
  .note { margin-top: 20px; font-size: 30px; font-weight: 600; color: color-mix(in srgb, var(--accent) 62%, #fff4d6); }
  .picture { align-self: center; min-width: 0; text-align: center; }
  .picture svg { display: block; width: 100%; height: 350px; overflow: visible; }
  .caption { margin-top: 12px; font-size: 25px; font-weight: 500; color: #ead9b6; }
  .on { fill: var(--accent); } .off { fill: rgba(255, 244, 214, .2); } .soft { fill: color-mix(in srgb, var(--accent) 45%, #1b2418); }
  .track, .fill { fill: none; stroke-width: 44; stroke: rgba(255, 244, 214, .16); } .fill { stroke: var(--accent); } .mark { stroke: #fff4d6; stroke-width: 7; stroke-linecap: round; }
  .area { fill: color-mix(in srgb, var(--accent) 20%, transparent); } .stroke { fill: none; stroke: var(--accent); stroke-width: 9; stroke-linejoin: round; stroke-linecap: round; }
  path.line, .soft-line { fill: none; stroke: var(--accent); } .soft-line { stroke: #f3c47a; opacity: .6; } .node { fill: #10160f; stroke: #fff4d6; stroke-width: 6; }
  .node-text { fill: #fff4d6; font: 900 46px 'Orbitron', sans-serif; text-anchor: middle; }
  .tiles { display: grid; grid-template-columns: repeat(var(--columns), 1fr); gap: 10px; }
  .tile, .element, .row, .pill { background: rgba(12, 17, 11, .8); border: 2px solid color-mix(in srgb, var(--accent) 34%, transparent); border-radius: 12px; }
  .tile { display: grid; place-items: center; aspect-ratio: 1.12; font-size: 32px; font-weight: 700; } .tile.on { background: var(--accent); color: #10160f; }
  .rows { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; text-align: left; } .row { display: flex; justify-content: space-between; align-items: center; gap: 18px; padding: 17px 22px; font-size: 30px; font-weight: 600; }
  .row span, .row b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .row b { color: color-mix(in srgb, var(--accent) 62%, #fff4d6); flex: none; }
  .pill { display: inline-flex; padding: 32px 38px; border-radius: 999px; font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 44px; white-space: pre; } .pill b { color: var(--accent); }
  .element { width: 330px; margin: auto; padding: 26px 30px; text-align: left; border-width: 4px; border-radius: 22px; font-family: 'Orbitron', sans-serif; } .element small { font-size: 34px; color: var(--accent); }
  .element strong { display: block; font-size: 142px; line-height: 1.15; } .element .long { font-size: 104px; } .element span { font-size: 27px; font-family: 'Chakra Petch', sans-serif; font-weight: 600; color: #ead9b6; }
</style>
</head>
<body>
  <div class="wash"></div>
  <main class="card${card.picture ? '' : ' is-wide'}">
    <div class="top"><h1 class="room">${escapeHtml(route.shortTitle)}</h1><div class="site">tezos.systems</div></div>
    <div class="words"><div class="big">${escapeHtml(card.big)}</div><p class="line">${escapeHtml(card.line)}</p>${card.note ? `<p class="note">${escapeHtml(card.note)}</p>` : ''}</div>
    ${card.picture ? `<div class="picture">${card.picture}${card.caption ? `<p class="caption">${escapeHtml(card.caption)}</p>` : ''}</div>` : ''}
  </main>
  <script type="module">
    import { createValleyEffect } from '../js/effects/valley-effects.js';
    const valley = createValleyEffect().start().seedStats({ stakingRatio: 31, cycleProgress: 58, transactions24h: 180000 });
    valley.pause();
    valley.drawScene(0, true);
    await Promise.all(['700 33px Orbitron', '900 90px Orbitron', '500 25px "Chakra Petch"', '600 43px "Chakra Petch"', '700 32px "Chakra Petch"'].map(font => document.fonts.load(font)));
    const big = document.querySelector('.big'), words = document.querySelector('.words');
    for (let size = 150; size > 60 && (big.offsetWidth > words.clientWidth || words.offsetHeight > 380); size -= 2) big.style.fontSize = size + 'px';
    document.documentElement.dataset.ogReady = 'true';
  </script>
</body>
</html>`;
}
