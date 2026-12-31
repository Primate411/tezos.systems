import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import sharp from 'sharp';
import { cardWords, formatClosing, previewCard, readPreviewFacts, renderCard } from '../scripts/lib/preview-cards.mjs';
import { CHAMBER_ROUTES, PREVIEW_VERSION, routeImage } from '../scripts/lib/chamber-routes.mjs';

const room = (slug) => CHAMBER_ROUTES.find((entry) => entry.slug === slug);
const words = (slug, facts) => cardWords(room(slug), facts);
const BROKEN = /[Uu]navailable|undefined|\bnull\b|NaN|Infinity|[Nn]ot known|[Ll]oading|[{}]/;

// A source that fails must leave a clean card, never a gap with a label on it.
const broken = [null, undefined, '', false, 'unknown', NaN, Infinity, {}, []];
const stored = await readPreviewFacts({ live: false });
for (const entry of CHAMBER_ROUTES) {
  const cards = [{}, stored, ...broken.map((value) => Object.fromEntries(Object.keys(stored).concat('voters', 'delegates', 'blocks', 'domains', 'stakedHistory').map((name) => [name, value])))
    .filter((facts) => Object.values(facts).every((value) => value === null || value === undefined || typeof value === 'object'))];
  for (const facts of cards) {
    const card = previewCard(entry, facts), html = renderCard(entry, facts);
    assert.ok(card.big && card.line, `${entry.slug}: every card has a headline and a sentence`);
    assert.doesNotMatch(cardWords(entry, facts), BROKEN, `${entry.slug}: missing data must not be printed`);
    assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, ''), BROKEN, `${entry.slug}: the picture must not print missing data`);
    assert.ok(card.big.length <= 14, `${entry.slug}: "${card.big}" is too long to read on a phone`);
    assert.ok(card.line.length <= 100, `${entry.slug}: the sentence is too long to read on a phone`);
  }
}

// The governance card follows the vote.
const vote = (values, voters) => ({ report: { currentGovernance: { proposalName: 'Example', endTime: '2026-09-09T05:05:46Z', tally: {}, ...values } }, voters });
const ballots = [...Array(60).fill('upvoted'), ...Array(127).fill('none')];
assert.match(words('chamber', vote({ kind: 'proposal' }, ballots)), /60 of 187 .*Example leads.*Closes about Sep 9, 05:05 UTC/);
assert.match(words('chamber', vote({ kind: 'proposal', upvotes: 41 }, null)), /Example .*41 bakers behind it/);
assert.match(words('chamber', vote({ kind: 'exploration', tally: { yayPct: 90, participationPct: 75 } }, null)), /90% yes .*Example.*75% of voting power/);
assert.match(words('chamber', vote({ kind: 'exploration', tally: { yayPct: 100, participationPct: 0.1 } }, null)), /Example.*is up for a vote/, 'one early ballot is not a result');
assert.match(words('chamber', vote({ kind: 'promotion', tally: { yayPct: 0, participationPct: 0 } }, ballots.fill('none'))), /Example \| is up for a vote/, 'no ballots yet is not a result');
assert.match(words('chamber', vote({ kind: 'testing' })), /Next vote opens about/);
assert.doesNotMatch(words('chamber', vote({ kind: 'testing' })), /live|activat/i, 'Cooldown never promises activation');
assert.match(words('chamber', vote({ kind: 'adoption' })), /Goes live about/);
assert.equal(formatClosing('invalid'), '');
assert.equal(formatClosing('2026-09-09T00:05:46Z'), 'Closes about Sep 9, 00:05 UTC');

// Prices carry the day they were read, and that day alone never redraws a card.
const priced = (lastUpdated) => ({ capital: { markets: { xtz: { coin: { currentPriceUsd: .5, lastUpdated } } } } });
assert.equal(previewCard(room('capital'), priced('2026-12-30T05:27:51Z')).note, 'As of Dec 30, 2026');
assert.equal(words('capital', priced('2026-12-30T05:27:51Z')), words('capital', priced('2026-12-31T05:27:51Z')));

assert.equal(words('tezlink', stored).split(' | ').slice(1).join(), words('tezosx', stored).split(' | ').slice(1).join(), 'aliases say the same thing');
assert.equal(routeImage(room('anthology')), `https://tezos.systems/og/anthology.png?v=${PREVIEW_VERSION}`, 'the archive uses its own picture');
assert.deepEqual(previewCard({ slug: 'future-room', shortTitle: 'Future Room', description: 'A reviewed room.' }, stored), { big: 'Future Room', line: 'A reviewed room.' }, 'a new room never borrows another room\u2019s figures');

// Every committed picture exists, at the size social sites expect, with its words on record.
const ledger = JSON.parse(await fs.readFile(new URL('../og/cards.json', import.meta.url), 'utf8'));
await Promise.all(CHAMBER_ROUTES.map(async ({ slug }) => {
  const { width, height, format } = await sharp(new URL(`../og/${slug}.png`, import.meta.url).pathname).metadata();
  assert.deepEqual([width, height, format], [1200, 630, 'png'], `${slug}: preview size`);
  assert.ok(ledger[slug]?.words && Date.parse(ledger[slug].drawnAt), `${slug}: og/cards.json records what the picture says`);
  assert.doesNotMatch(ledger[slug].words, BROKEN, `${slug}: the published picture prints missing data`);
}));
console.log('ok - preview pictures: one fact each, no missing data, vote stages, dates and sizes');
