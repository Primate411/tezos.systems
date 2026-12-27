import assert from 'node:assert/strict';
import { explainersFor } from '../js/core/proposal-explainers.mjs';
import { proposalInfo } from '../js/core/proposal-race.mjs';

const A = 'PsViennaAZVMmEM7Fm8VfaY6fyRkyLiN7Cv96jM2yJywf24zK1N';
const B = 'PtViennaBpBo7SqMhW2PbXBeBDnKS4QyyaBb3pQNkAx86WL8Ezc';
const live = [B, A].map((hash) => ({ hash, name: proposalInfo(hash).name }));
const items = explainersFor(live);
assert.deepEqual(items.map(({ name }) => name), ['Post-quantum accounts', 'Vienna B', 'Vienna A']);
for (const item of items) {
  assert.ok(item.answer && item.points.length >= 3, `${item.name} answers first, then explains`);
  assert.ok(item.sources.length && item.sources.every(({ href }) => href.startsWith('https://')), `${item.name} names its sources`);
  assert.ok(Number.isFinite(Date.parse(item.checked)), `${item.name} says when it was checked`);
  assert.ok(item.points.every(([, text]) => text.split(/[.!?] /).every((sentence) => sentence.split(' ').length <= 32)), `${item.name} keeps its sentences short`);
}
assert.match(items[0].status, /not a vote/);
const unknown = explainersFor([{ hash: 'PtSomethingElse', name: 'Something else' }]);
assert.equal(unknown.length, 1, 'an unrelated proposal does not bring the draft along');
assert.equal(unknown[0].answer, undefined, 'an unreviewed proposal has no explanation');
assert.deepEqual(explainersFor([]), []);
console.log('ok - proposal explainers: order, sources, dates and unknown proposals');
