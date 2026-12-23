import assert from 'node:assert/strict';
import { governanceShape, governanceStage } from '../js/core/governance-stage.mjs';
import published from '../data/governance-stage.mjs';

const now = Date.parse('2026-12-23T00:00:00Z'), open = '2026-12-31T00:00:00Z', closed = '2026-12-22T00:00:00Z';
const at = (index, kind, extra = {}) => ({ index, kind, endTime: open, proposals: 0, ...extra });
const shape = (...receipts) => governanceShape(receipts, now);

for (const [count, expected] of [[0, 'none'], [1, 'one'], [2, 'several'], [5, 'several']]) assert.equal(shape(at(189, 'proposal', { proposals: count })), expected);
for (const kind of ['exploration', 'promotion']) assert.equal(shape(at(190, kind)), 'ballot');
for (const kind of ['testing', 'cooldown', 'adoption']) assert.equal(shape(at(190, kind)), 'between');

// A first visit has only the published record; a later period or upvote wins.
assert.equal(shape(null, at(190, 'exploration')), 'ballot');
assert.equal(shape(at(190, 'exploration'), at(189, 'proposal', { proposals: 2 })), 'ballot');
assert.equal(shape(at(189, 'proposal', { proposals: 1 }), at(189, 'proposal', { proposals: 2 })), 'several');
// Unknown, unreadable and older formats fall back to the usual quiet window.
for (const junk of [[], [null], [['proposal', open]], [{ kind: 'exploration' }], [at(190, 'exploration', { endTime: 'soon' })]]) assert.equal(governanceShape(junk, now), 'none');

// Between refreshes a period can end; the next one is known by rule.
const ended = (kind, extra) => shape(at(190, kind, { endTime: closed, ...extra }));
assert.deepEqual(['exploration', 'testing', 'promotion', 'adoption'].map(kind => ended(kind)), ['between', 'ballot', 'between', 'none']);
assert.equal(ended('proposal', { proposals: 2 }), 'none');
assert.equal(ended('proposal', { proposals: 2, advances: true }), 'ballot');

const period = { index: 189, kind: 'proposal', endTime: open, proposalsCount: 2, topVotingPower: 6, totalVotingPower: 100, upvotesQuorum: 5 };
assert.equal(governanceStage(period).advances, true);
assert.equal(governanceStage({ ...period, topVotingPower: 4 }).advances, false);
assert.deepEqual(Object.keys(published).sort(), ['advances', 'endTime', 'index', 'kind', 'proposals'], 'published stage carries exactly the known fields');
assert.ok(Number.isInteger(published.index) && Number.isFinite(Date.parse(published.endTime)));
console.log('ok - governance stage shapes');
