#!/usr/bin/env node
// One-time recovery for a protocol-season Transaction accumulator whose
// persisted complete boundary overshot the season's exact close. The last
// active scan resolves its head-lagged target from the live head, so it can
// persist a boundary past a protocol boundary that activated before the
// rollover was detected (a lane interval of detection latency). The
// tail-replay design cannot move a boundary backwards, and a full replay from
// activation exceeds the per-run page budget, so the exact-close finalization
// can never run again on its own once that happens.
//
// This tool rebuilds the exact-close state from the newest committed ancestor
// state that still precedes the close, driving the frozen v2 adapters and the
// frozen season rules only. The rebuilt state passes the same signed
// validation, client-verified row filters, terminal exhaustion proof, and
// full-range TzKT count check the lane itself applies; the frozen generator is
// left byte-identical, so every frozen season hash stays valid.
//
// Usage:
//   node scripts/repair-maxis-exact-close-state.mjs --season <seasonId> \
//     --end-level-exclusive <level> [--generated-at <iso>]
//
// --generated-at defaults to the manifest rollover protocolEndedAt (the next
// protocol's activation), matching the generatedAt the finalization itself
// uses for the exact-close target.

import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  createTransactionScanState,
  resolveTransactionTarget,
  scanTransactionTarget,
  seasonPaths,
  transactionAccumulatorErrors
} from './refresh-maxis-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_COMMITTED_STATE_BYTES = 64 * 1024 * 1024;

function argument(name) {
  const index = process.argv.indexOf(name);
  if (index < 0) return null;
  return process.argv[index + 1] || null;
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

function committedStateCommits(relativeFile, limit = 80) {
  const result = spawnSync('git', ['log', '--format=%H', `-n${limit}`, '--', relativeFile], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  if (result.error || result.status !== 0) {
    throw new Error(`git log failed for ${relativeFile}: ${result.stderr || result.error}`);
  }
  return result.stdout.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
}

function committedState(relativeFile, commit) {
  const result = spawnSync('git', ['show', `${commit}:${relativeFile}`], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: MAX_COMMITTED_STATE_BYTES
  });
  if (result.status !== 0) return null;
  try {
    return JSON.parse(result.stdout);
  } catch {
    return null;
  }
}

function seasonIdentity(summary, seasonId) {
  const season = summary?.season;
  if (!season?.id || season.id !== seasonId) {
    throw new Error(`Season summary identity does not match ${seasonId}`);
  }
  if (!season.protocolHash || !Number(season.activationLevel) || !season.activatedAt) {
    throw new Error(`Season summary for ${seasonId} lacks a complete identity`);
  }
  return season;
}

async function main() {
  const seasonId = argument('--season');
  const endLevelExclusive = Number(argument('--end-level-exclusive'));
  if (!seasonId) throw new Error('--season is required');
  if (!Number.isInteger(endLevelExclusive) || endLevelExclusive <= 0) {
    throw new Error('--end-level-exclusive must be a positive integer level');
  }
  const paths = seasonPaths(seasonId);
  const relativeStateFile = `${paths.relativeDirectory}/transaction-state.json`;
  const summary = await readJson(paths.summaryFile);
  const season = seasonIdentity(summary, seasonId);
  const rules = await readJson(paths.rulesFile);

  let generatedAt = argument('--generated-at');
  if (!generatedAt) {
    const manifest = await readJson(path.join(ROOT, 'data/maxis/manifest.json'));
    generatedAt = manifest?.rollover?.protocolEndedAt || null;
    if (!generatedAt) throw new Error('--generated-at is required when the manifest rollover has no protocolEndedAt');
  }
  if (!Number.isFinite(Date.parse(generatedAt))) throw new Error('--generated-at must be an ISO timestamp');

  let ancestor = null;
  let ancestorCommit = null;
  for (const commit of committedStateCommits(relativeStateFile)) {
    const document = committedState(relativeStateFile, commit);
    if (!document || document.status !== 'complete') continue;
    if (document?.season?.id !== seasonId) continue;
    if (Number(document?.boundary?.levelExclusive) > endLevelExclusive) continue;
    try {
      const state = createTransactionScanState({
        season,
        rules: { evaluatorVersion: rules.evaluatorVersion, rulesHash: rules.rulesHash },
        document
      });
      ancestor = { state, boundaryLevelExclusive: Number(document.boundary.levelExclusive) };
      ancestorCommit = commit;
      break;
    } catch {
      continue;
    }
  }
  if (!ancestor) {
    throw new Error(`No committed complete Transaction state for ${seasonId} precedes level ${endLevelExclusive}`);
  }
  console.log(`Ancestor state: boundary ${ancestor.boundaryLevelExclusive} from commit ${ancestorCommit.slice(0, 10)}`);

  const target = await resolveTransactionTarget(generatedAt, endLevelExclusive);
  console.log(`Exact-close target: levelExclusive ${target.levelExclusive} · boundary ${target.boundaryLevel} (${target.boundaryTimestamp}) · mode ${target.mode}`);

  const document = await scanTransactionTarget({
    state: ancestor.state,
    season,
    target,
    completeFile: paths.transactionStateFile,
    buildingFile: paths.transactionBuildingStateFile,
    fullReplay: false
  });
  const errors = transactionAccumulatorErrors(document);
  if (errors.length) throw new Error(`Rebuilt Transaction state is invalid: ${errors.join('; ')}`);
  if (Number(document.boundary.levelExclusive) !== endLevelExclusive || document.boundary.mode !== 'exact-close') {
    throw new Error(`Rebuilt Transaction state is not the exact close: ${document.boundary.levelExclusive}/${document.boundary.mode}`);
  }
  console.log(`Rebuilt exact-close state: boundary ${document.boundary.levelExclusive} · ${document.counts.scannedRows} scanned rows · ${document.counts.eligibleRows} eligible rows · ${document.counts.addresses} addresses · integrity ${document.integrity.contentHash.slice(0, 16)}…`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
