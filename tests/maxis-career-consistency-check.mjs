import assert from 'node:assert/strict';
import { buildMaxisGovernanceCareerArtifact } from '../scripts/refresh-maxis-careers.mjs';
import { buildGovernanceCareerArtifact, governanceCareerContentHash, validateGovernanceCareerArtifact } from '../scripts/lib/maxis-governance-career.mjs';

// Votes keep landing while a refresh runs. The careers must then still agree
// with the season's earlier count, and with themselves, without hiding a real
// disagreement.
const A = 'tz1X568Wdkb1ZUs8qfVYcsZD31YQ4UV3sdY4', B = 'tz1gBXG9fg8RMDH69KfKqwoTH5sFDmzt5yzm';
const CUTOFF = '2026-12-28T20:37:30.000Z';
const at = seconds => new Date(Date.parse(CUTOFF) + seconds * 1000).toISOString();
const periods = [
  { index: 0, epoch: 0, kind: 'exploration', status: 'success', firstLevel: 1, lastLevel: 99, startTime: at(-90000) },
  { index: 1, epoch: 1, kind: 'proposal', status: 'active', firstLevel: 100, lastLevel: 199, startTime: at(-80000) }
];
const oldBallot = { id: 1, level: 50, timestamp: at(-85000), status: 'applied', delegate: { address: A }, period: { index: 0 } };
const vote = (id, seconds, address = B, period = 1) => ({ id, level: 100 + id, timestamp: at(seconds), status: 'applied', delegate: { address }, period: { index: period } });
const receiptPeriod = ({ index, epoch, kind, firstLevel, lastLevel }) => ({ index, epoch, kind, firstLevel, lastLevel });
const source = rows => ({ rows, receipt: { complete: true, truncated: false, rows: rows.length, expectedRows: rows.length } });
const count = (rows, address) => rows.filter(row => row.delegate.address === address).length;
const delegatesFor = (ballots, proposals) => [A, B].map(address => ({ address, numBallots: count(ballots, address), numProposals: count(proposals, address), lastActivityTime: at(0) }));

const build = ({ proposals, receipt = 2, ledger = periods, seen = [periods[1]], observedThrough = CUTOFF }) => buildGovernanceCareerArtifact({
  generatedAt: at(120), ballots: source([oldBallot]), proposals: source(proposals), votingPeriods: source(ledger),
  activeDelegates: source(delegatesFor([oldBallot], proposals)),
  head: { row: { level: 190, timestamp: at(110) }, receipt: { complete: true, level: 190, timestamp: at(110) } },
  season: { id: 'season', activationLevel: 100, activatedAt: at(-80000) },
  seasonGovernanceReceipt: { complete: true, ballots: 0, proposals: receipt, votingPeriods: seen.map(receiptPeriod) },
  seasonObservedThrough: observedThrough
});
const early = [vote(2, -4000), vote(3, -3000)];
const valid = artifact => assert.deepEqual(validateGovernanceCareerArtifact(artifact), []);

{
  const artifact = build({ proposals: [...early, vote(4, 28)] }), context = artifact.currentProtocolContext;
  valid(artifact);
  assert.deepEqual([context.proposals, context.actions, context.receipt.proposals], [2, 2, 2], 'the season context keeps the season clock, which the deploy gate compares');
  assert.deepEqual(context.sinceReceipt, { ballots: 0, proposals: 1 }, 'a later vote is recorded, not dropped');
  assert.equal(context.observedThrough, CUTOFF);
  assert.equal(artifact.records[B].lifetimeProposals, 3, 'the career itself counts every vote');
}
{
  const artifact = build({ proposals: early });
  valid(artifact);
  assert.deepEqual(artifact.currentProtocolContext.sinceReceipt, { ballots: 0, proposals: 0 });
}
// A vote seconds before the cutoff may not have been indexed when the season read it.
valid(build({ proposals: [...early, vote(4, -5)] }));
// Anything older was there to be read, so a difference is a real one.
assert.throws(() => build({ proposals: [...early, vote(4, -120)] }), /receipt counts 0\/2 disagree/);
assert.throws(() => build({ proposals: [...early, vote(4, 28)], receipt: 3 }), /receipt counts 0\/3 disagree/, 'a season cannot count a vote from after its cutoff');
assert.throws(() => build({ proposals: [...early, vote(4, 28)], observedThrough: null }), /disagree/, 'without a cutoff the counts must match exactly');
{
  // A voting period may also open between the two reads.
  const next = { index: 2, epoch: 1, kind: 'exploration', status: 'active', firstLevel: 200, lastLevel: 299, startTime: at(40) };
  const artifact = build({ proposals: early, ledger: [...periods, next] });
  valid(artifact);
  assert.deepEqual(artifact.currentProtocolContext.actionablePeriods.map(period => period.index), [1]);
  assert.throws(() => build({ proposals: early, ledger: [...periods, { ...next, startTime: at(-600) }] }), /period ledger disagrees/);
  assert.throws(() => build({ proposals: early, seen: [] }), /period ledger disagrees/);
}
{
  const forged = structuredClone(build({ proposals: [...early, vote(4, 28)] }));
  forged.currentProtocolContext.sinceReceipt.proposals = 0;
  const { integrity, ...unsigned } = forged;
  integrity.contentHash = governanceCareerContentHash(unsigned);
  assert(validateGovernanceCareerArtifact(forged).some(error => /do not reconstruct/.test(error)), 'counts that leave a vote out are rejected');
}

// The careers' own reads: one fixed block, read again when a vote lands meanwhile.
const originalFetch = globalThis.fetch;
async function readWhileVoting(landings, { brokenCounter = false } = {}) {
  let head = 110, reads = 0;
  const ballots = [oldBallot], proposals = [vote(2, -4000)], queries = [];
  globalThis.fetch = async address => {
    const url = new URL(address), query = url.searchParams, name = url.pathname.replace('/v1', '');
    queries.push(name + url.search);
    const rows = (name.includes('ballots') ? ballots : proposals)
      .filter(row => row.level <= Number(query.get('level.le') ?? Infinity) && row.level > Number(query.get('level.gt') ?? 0));
    if (name === '/head') { reads += 1; return Response.json({ level: head, timestamp: at(0) }); }
    if (name === '/voting/periods') return Response.json(periods);
    if (name === '/delegates/count') return Response.json(2);
    if (name === '/delegates') {
      if (landings.length) { head += 1; proposals.push({ ...vote(landings.shift(), 10), level: head }); }
      const delegates = delegatesFor(ballots, proposals);
      if (brokenCounter) delegates[0].numBallots += 1;
      return Response.json(delegates);
    }
    return Response.json(name.endsWith('/count') ? rows.length : rows);
  };
  const artifact = await buildMaxisGovernanceCareerArtifact(at(60), { wait: async () => {}, readSeason: async () => ({ season: null, seasonGovernanceReceipt: null }) });
  return { artifact, reads, queries };
}
try {
  const quiet = await readWhileVoting([]);
  assert.equal(quiet.reads, 1, 'a quiet refresh reads once');
  assert(quiet.queries.filter(query => /\/operations\/(ballots|proposals)(\/count)?\?/.test(query)).every(query => /level\.(le|gt)=110/.test(query)), 'every vote read stops at the same block');
  const busy = await readWhileVoting([3]);
  assert.equal(busy.reads, 2, 'a vote that lands mid-read causes one fresh read');
  assert.equal(busy.artifact.records[B].lifetimeProposals, 2);
  valid(busy.artifact);
  await assert.rejects(readWhileVoting([3, 4, 5, 6, 7]), /kept arriving/, 'constant voting ends after a bounded number of reads');
  await assert.rejects(readWhileVoting([], { brokenCounter: true }), /counters disagree/, 'a real mismatch is never read away');
} finally {
  globalThis.fetch = originalFetch;
}
console.log('ok - governance careers stay exact when votes land during a refresh, and still reject real disagreements');
