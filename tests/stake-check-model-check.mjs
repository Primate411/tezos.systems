import assert from 'node:assert/strict';
import { bakerSwitchImpact, exchangeName, formatTez, rewardsVerdict, stakeProtocol, unstakeTimeline } from '../js/features/stake-check-model.mjs';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-27T12:00:00Z');
const iso = (time) => new Date(time).toISOString();
const XTZ = 1e6;
const constants = {
  limit_of_delegation_over_baking: 9, minimal_stake: '6000000000', minimal_frozen_stake: '600000000',
  consensus_rights_delay: 2, unstake_finalization_delay: 3, blocks_per_cycle: 14400, minimal_block_delay: '6'
};
const protocol = stakeProtocol(constants);
assert.equal(protocol.cycleMs, DAY);
assert.equal(stakeProtocol({ ...constants, minimal_stake: null }), null, 'a missing constant is not read as zero');
assert.equal(stakeProtocol(null), null);

const baker = {
  address: 'tz1Baker', alias: 'QA Baker', active: true, bakingPower: 50_000 * XTZ, stakedBalance: 10_000 * XTZ,
  externalStakedBalance: 0, externalDelegatedBalance: 40_000 * XTZ, limitOfStakingOverBaking: 9_000_000, edgeOfBakingOverStaking: 50_000_000
};
const wallet = { type: 'user', balance: 100 * XTZ, stakedBalance: 0, unstakedBalance: 0, delegate: baker, delegationTime: iso(NOW - 200 * DAY) };
const rows = (mutez) => [1456, 1455, 1454].map((cycle) => ({ cycle, mutez }));
const payer = { address: 'tz1Pay', alias: '', likely: true, everyDays: 3, typicalMutez: 250_000, lastTime: NOW - 4 * DAY };
const verdict = (over = {}) => rewardsVerdict({ account: wallet, baker, delegating: rows(20_000), cycle: 1456, protocol, now: NOW, ...over });
const reason = (over) => verdict(over).id;

// Each reason, alone.
assert.equal(reason({ account: { type: 'empty' }, baker: null }), 'empty');
assert.equal(reason({ account: { ...wallet, alias: 'Upbit 12' } }), 'exchange-wallet');
assert.equal(reason({ account: { ...wallet, delegate: null }, baker: null }), 'not-delegated');
assert.equal(reason({ baker: { ...baker, active: false } }), 'baker-inactive');
assert.equal(reason({ baker: { ...baker, bakingPower: 5_999 * XTZ } }), 'baker-too-small');
assert.equal(reason({ baker: { ...baker, externalDelegatedBalance: 90_001 * XTZ } }), 'baker-full');
assert.equal(reason({ baker: { ...baker, externalDelegatedBalance: 90_000 * XTZ } }), 'ask-baker', 'exactly full is not over');
assert.equal(reason({ baker: { ...baker, alias: 'Kraken Baker' } }), 'exchange-baker');
assert.equal(reason({ account: { ...wallet, delegationTime: iso(NOW - 2 * DAY) } }), 'too-early');
assert.equal(reason({ senders: [payer] }), 'paying');
assert.equal(reason({ account: { type: 'delegate', active: true, balance: 9 }, baker: null }), 'own-baker');
assert.equal(reason({ account: { type: 'delegate', active: false, balance: 9 }, baker: null }), 'own-baker-inactive');
assert.equal(reason(), 'ask-baker');

const staked = { ...wallet, stakedBalance: 90 * XTZ };
assert.match(verdict({ account: staked, staking: rows(30_000) }).detail, /added to your staked balance every cycle, so no transfer.*0\.06 XTZ in the last 2 finished cycles/);
assert.equal(reason({ account: staked, staking: rows(0) }), 'staked-new');
assert.equal(reason({ account: staked, staking: rows(0), baker: { ...baker, edgeOfBakingOverStaking: 1_000_000_000 } }), 'staked-edge');
assert.match(verdict({ account: { ...wallet, stakedBalance: XTZ }, staking: rows(30_000) }).detail, /99 XTZ you have not staked is only delegated/);

// What stops rewards by itself wins over what merely shrinks or delays them.
assert.equal(reason({ account: staked, staking: rows(30_000), baker: { ...baker, active: false } }), 'baker-inactive');
assert.equal(reason({ senders: [payer], baker: { ...baker, externalDelegatedBalance: 95_000 * XTZ } }), 'paying');

// Unstaking: locked and unlocked are different next steps, and a small part of the wallet is not the reason.
const leaving = { ...wallet, unstakedBalance: 99 * XTZ };
const request = { unlockTime: iso(NOW + 2 * DAY), ready: false };
assert.match(verdict({ account: leaving, unstakes: [request] }).detail, /unlocks around Dec 29, 2026, and then has to be finalized/);
assert.match(verdict({ account: leaving, unstakes: [{ ...request, ready: true }] }).detail, /unlocked now\. Finalize it/);
assert.equal(reason({ account: { ...leaving, delegate: null }, baker: null, unstakes: [request] }), 'unstaking');
assert.equal(reason({ account: { ...wallet, unstakedBalance: XTZ }, unstakes: [request] }), 'ask-baker');

// A payer that has gone quiet is evidence, not an answer.
const quiet = verdict({ senders: [{ ...payer, lastTime: NOW - 40 * DAY }] });
assert.equal(quiet.id, 'ask-baker');
assert.match(quiet.detail, /came on Nov 17, 2026/);
assert.doesNotMatch(quiet.detail, /looks like a payout\.$/);
assert.match(verdict().detail, /0\.04 XTZ over the last 2 finished cycles, before its fee.*looks like a payout\.$/);
assert.equal(reason({ senders: [{ ...payer, likely: false }] }), 'ask-baker', 'an unlikely sender is never called a payout');

assert.equal(exchangeName('Bake Nug'), '');
assert.equal(exchangeName('Gate.io Baker'), 'Gate.io Baker');
assert.equal(formatTez(1234.5 * XTZ), '1,235 XTZ');
assert.equal(formatTez(1200), '0.0012 XTZ');
assert.equal(formatTez(0), '0 XTZ');
// The timeline: unlocking is automatic, finalizing is its own step.
const pending = {
  id: 7, cycle: 1454, baker: { address: 'tz1Old', alias: 'Old Oven' }, requestedAmount: 100 * XTZ, restakedAmount: 0, slashedAmount: 0,
  actualAmount: 100 * XTZ, status: 'pending', unlockCycle: 1458, unlockTime: '2026-12-29T09:42:13Z', firstTime: '2026-12-25T20:30:31Z', lastTime: '2026-12-25T20:30:31Z'
};
const steps = (row, cycle) => unstakeTimeline(row, cycle).steps.map((step) => step.state).join();
assert.equal(steps(pending, 1457), 'done,now,next,next');
assert.equal(steps(pending, 1458), 'done,done,now,next', 'the unlock cycle itself is already unlocked');
assert.equal(unstakeTimeline(pending, 1458).state, 'ready');
assert.equal(steps({ ...pending, status: 'finalized' }, 1457), 'done,done,done,done');
assert.match(unstakeTimeline(pending, 1457).steps[0].detail, /Dec 25, 20:30 UTC, in cycle 1454/);
const again = unstakeTimeline({ ...pending, status: 'finalized', restakedAmount: 100 * XTZ, actualAmount: 0 }, 1457);
assert.deepEqual([again.state, again.amount, again.notes], ['restaked', 0, ['100 XTZ of the request was staked again.']]);
assert.match(unstakeTimeline({ ...pending, slashedAmount: 5 * XTZ, actualAmount: 95 * XTZ }, 1457).notes[0], /5 XTZ was lost to a slashing/);

// Changing baker: everything staked leaves, and the wait matches the chain's own unlock time for that cycle.
const impact = (account, unstakes = []) => bakerSwitchImpact({ account, unstakes, protocol, cycle: 1456, cycleEnd: Date.parse('2026-12-28T09:42:07Z') });
const move = impact(staked);
assert.equal(move.title, 'Changing baker unstakes all 90 XTZ');
assert.match(move.detail, /about 4 days.*finalize it, and only then.*around Dec 31, 09:42 UTC/);
assert.equal(impact(wallet), null, 'delegating alone has nothing to warn about');
assert.match(impact(wallet, [pending]).title, /cannot stake with QA Baker yet/);
assert.equal(impact({ ...wallet, delegate: { address: 'tz1Old' } }, [pending]), null, 'the same baker takes new stake at any time');
assert.equal(impact(wallet, [{ ...pending, unlockCycle: 1456 }]), null, 'unlocked requests no longer block staking');

console.log('ok - rewards check: one reason for each cause, unstake steps and baker switch');
