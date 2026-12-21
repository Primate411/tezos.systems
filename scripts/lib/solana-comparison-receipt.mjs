// The activated consensus and reduced slot target are separate deployments.
// A pre-Alpenglow TowerBFT slot count cannot establish either timing.
export function readSolanaTiming(guide, upgrade, slotRelease) {
  const timing = guide.replace(/\s+/g, ' ');
  const phase = upgrade.replace(/\s+/g, ' ');
  const epoch = timing.match(/epoch (\d+)\), Alpenglow replaced TowerBFT on mainnet/i)?.[1];
  const activation = phase.match(/Alpenglow is live on mainnet\. Its first phase, Votor, replaced TowerBFT at epoch (\d+), targeting roughly ([\d.]+)ms finality/i);
  if (!epoch || activation?.[1] !== epoch || !/^stage: live\s*$/m.test(upgrade)
      || /Mainnet (Not activated|Unknown)|Alpenglow is not live/i.test(phase)) {
    throw new Error('Solana mainnet consensus activation is ambiguous');
  }
  const slotMs = Number(timing.match(/target slot time on mainnet is ([\d.]+)ms/i)?.[1]);
  const releasedMs = Number(slotRelease.match(/^title: ([\d.]+)ms slot targets went live, completing Anza[’']s SIMD-0525 rollout/m)?.[1]);
  const finalMs = Number(timing.match(/On mainnet this takes roughly ([\d.]+) milliseconds/i)?.[1]);
  if (!(slotMs > 0 && slotMs === releasedMs && finalMs > 0 && finalMs === Number(activation[2]))) {
    throw new Error('Solana mainnet timing is missing or sources disagree');
  }
  return { slotMs, finalitySeconds: finalMs / 1000 };
}
