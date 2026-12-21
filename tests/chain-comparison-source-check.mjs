import assert from 'node:assert/strict';
import { readSolanaTiming } from '../scripts/lib/solana-comparison-receipt.mjs';

const guide = '(epoch 1064), Alpenglow replaced TowerBFT on mainnet. The target slot time on mainnet is 200ms. On mainnet this takes roughly 150 milliseconds.';
const upgrade = 'stage: live\nAlpenglow is live on mainnet. Its first phase, Votor, replaced TowerBFT at epoch 1064, targeting roughly 150ms finality.';
const slot = 'title: 200ms slot targets went live, completing Anza’s SIMD-0525 rollout';
assert.deepEqual(readSolanaTiming(guide, upgrade, slot), { slotMs: 200, finalitySeconds: 0.15 });
for (const variant of [upgrade.replace('live on mainnet', 'in development'), upgrade.replace('1064','1063'),
  upgrade.replace('stage: live','stage: planned'), upgrade + ' Mainnet Not activated', upgrade + ' Mainnet Unknown',
  upgrade.replace('150ms', '300ms'), 'Under Development. Current 400ms slots. 12.8-second TowerBFT finality.']) {
  assert.throws(() => readSolanaTiming(guide, variant, slot));
}
assert.throws(() => readSolanaTiming(guide.replace('200ms', '400ms'), upgrade, slot));
assert.throws(() => readSolanaTiming(guide, upgrade, slot.replace('went live', 'proposed')));
assert.throws(() => readSolanaTiming(guide.replace('150 milliseconds', '32 slots'), upgrade, slot));
console.log('ok - independent Solana mainnet activation, slot and finality evidence');
