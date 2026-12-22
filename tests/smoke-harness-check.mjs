#!/usr/bin/env node

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  executeSuiteCatalog,
  formatSuiteSummary,
  isSmokeInfrastructureError,
  parseShard,
  planSuiteShards,
  selectSuiteCatalog,
  summarizeSuiteResults,
  SmokeInfrastructureError,
  withSmokeSuiteDeadline,
  flakySuiteResults,
  unstableSuiteResults
} from './lib/smoke-harness.mjs';
import { selectAffectedSmokeSuites, smokeGlobMatches } from './lib/smoke-affected.mjs';
import { changedFilesSince, chooseSmokeSelection } from '../scripts/select-ci-smoke.mjs';
import { SmokeCancelledError } from './lib/smoke-lifecycle.mjs';
import { checkSmokeProcessCancellation } from './lib/smoke-cancellation-check.mjs';
import { checkAsyncBrowserWork } from './lib/smoke-browser-work-check.mjs';
import { checkStableClickTarget } from './lib/smoke-click-ready-check.mjs';
import { checkSmokeArtifacts } from './lib/smoke-artifacts-check.mjs';
import { checkSettledAnimations } from './lib/smoke-animation-ready-check.mjs';

function expectThrow(run, pattern) {
  assert.throws(run, pattern);
}

async function main() {
  await checkAsyncBrowserWork();
  await checkStableClickTarget();
  await checkSmokeArtifacts();
  await checkSettledAnimations();
  const bounded = await executeSuiteCatalog([{ name: 'hung' }, { name: 'next' }], {
    continueOnFailure: true,
    retryInfrastructure: 2,
    runAttempt: suite => withSmokeSuiteDeadline(
      () => suite.name === 'hung' ? new Promise(() => {}) : 'complete',
      { suiteName: suite.name, timeoutMs: 10 }
    )
  });
  assert.deepEqual(bounded.map(result => result.status), ['failed', 'passed']);
  assert.equal(bounded[0].iterations[0].attempts.length, 1);
  assert.equal(bounded[0].iterations[0].attempts[0].error.name, 'SmokeSuiteTimeoutError');
  assert.equal(bounded[0].iterations[0].attempts[0].infrastructureFailure, false, 'a hung suite must never become a transparent infrastructure retry');
  const costsDir = await mkdtemp(path.join(os.tmpdir(), 'smoke-costs-check-'));
  try {
    const currentCosts = JSON.parse(await readFile('tests/fixtures/smoke-suite-costs.json', 'utf8'));
    const basePath = path.join(costsDir, 'base.json');
    const outputPath = path.join(costsDir, 'updated.json');
    const resultsPath = path.join(costsDir, 'results.json');
    await writeFile(basePath, JSON.stringify({ 'first-visit-tour': 10, 'retired-suite': 999 }));
    await writeFile(resultsPath, JSON.stringify({
      environment: { githubActions: true },
      summary: { failed: 0, flaky: 0 },
      results: [
        { name: 'first-visit-tour', status: 'passed', durationMs: 20_000 },
        { name: 'live-head-stall', status: 'passed', durationMs: 500_000, repeatEach: 5 },
        { name: 'retired-suite', status: 'passed', durationMs: 1_000 }
      ]
    }));
    const update = spawnSync(process.execPath, ['scripts/update-smoke-costs.mjs', '--base', basePath, '--output', outputPath, resultsPath], { encoding: 'utf8' });
    assert.equal(update.status, 0, update.stderr || update.stdout);
    const updated = JSON.parse(await readFile(outputPath, 'utf8'));
    assert.deepEqual(Object.keys(updated).sort(), Object.keys(currentCosts).sort(), 'old hosted caches must learn new suites and drop retired suites');
    assert.equal(updated['first-visit-tour'], 17, 'existing hosted timings must remain the blending baseline');
    assert.equal(updated['live-head-stall'], Math.round(70 + currentCosts['live-head-stall'] * 0.3), 'new suites must learn normalized repeat timings from the current fallback');
    assert.equal(updated['network-health'], currentCosts['network-health'], 'unobserved suites must retain current fallback costs');

    const mergedPath = path.join(costsDir, 'merged.json');
    await writeFile(mergedPath, JSON.stringify({ ...currentCosts, 'first-visit-tour': 10 }));
    const listShard = (costPath, shard) => {
      const result = spawnSync(process.execPath, ['tests/smoke.mjs', '--list', '--gate', '--shard', `${shard}/6`, '--suite-costs', costPath], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      return result.stdout.trim().split('\n').map(line => line.split(' - ')[0]);
    };
    const selected = [];
    for (let shard = 1; shard <= 6; shard += 1) {
      const names = listShard(basePath, shard);
      assert.deepEqual(names, listShard(mergedPath, shard), 'partial hosted ledgers must use current fallback costs for every missing suite');
      selected.push(...names);
    }
    const gate = spawnSync(process.execPath, ['tests/smoke.mjs', '--list', '--gate'], { encoding: 'utf8' });
    assert.equal(gate.status, 0, gate.stderr);
    assert.deepEqual(selected.sort(), gate.stdout.trim().split('\n').map(line => line.split(' - ')[0]).sort(),
      'the six release shards must cover the release set exactly once');
    assert(selected.length < Object.keys(currentCosts).length && selected.every(name => Object.hasOwn(currentCosts, name)));
    for (const name of ['dashboard-desktop', 'dashboard-mobile', 'network-health', 'quiet-refresh', 'source-payloads',
      'standalone-chamber-completion', 'baker-wallet-actions', 'ctez', 'app-shell', 'standalone-links']) {
      assert(selected.includes(name), `missing release coverage for ${name}`);
    }
  } finally {
    await rm(costsDir, { recursive: true, force: true });
  }
  assert.deepEqual(parseShard('2/4'), { index: 2, total: 4, value: '2/4' });
  assert.equal(parseShard(''), null);
  expectThrow(() => parseShard('2'), /expected <index>\/<total>/);
  expectThrow(() => parseShard('5/4'), /exceeds total/);

  const catalog = Array.from({ length: 11 }, (_, index) => ({
    name: `suite-${index + 1}`,
    description: `Suite ${index + 1}`
  }));
  const shards = Array.from({ length: 4 }, (_, index) => (
    selectSuiteCatalog(catalog, { shard: parseShard(`${index + 1}/4`) })
  ));
  assert.deepEqual(
    shards.flat().map((suite) => suite.name).sort(),
    catalog.map((suite) => suite.name).sort(),
    'every suite must belong to exactly one shard'
  );
  assert.ok(
    Math.max(...shards.map((shard) => shard.length)) - Math.min(...shards.map((shard) => shard.length)) <= 1,
    'round-robin shards must remain balanced'
  );
  for (const shard of shards) {
    const positions = shard.map((suite) => catalog.findIndex((entry) => entry.name === suite.name));
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b), 'shards must preserve catalog order');
  }
  const weightedCosts = {
    'suite-1': 100,
    'suite-2': 80,
    'suite-3': 60,
    'suite-4': 40,
    'suite-5': 20
  };
  const weightedShards = planSuiteShards(catalog, 4, weightedCosts);
  const heavyShardIndexes = ['suite-1', 'suite-2', 'suite-3', 'suite-4'].map((name) => (
    weightedShards.findIndex((shard) => shard.suites.some((suite) => suite.name === name))
  ));
  assert.equal(new Set(heavyShardIndexes).size, 4, 'long suites must be distributed before cheap suites');
  assert.ok(
    Math.max(...weightedShards.map((shard) => shard.estimatedCost))
      - Math.min(...weightedShards.map((shard) => shard.estimatedCost)) <= 100,
    'greedy runtime sharding must stay within one longest-suite cost'
  );
  for (let index = 0; index < weightedShards.length; index += 1) {
    assert.deepEqual(
      selectSuiteCatalog(catalog, {
        shard: parseShard(`${index + 1}/4`),
        suiteCosts: weightedCosts
      }).map((suite) => suite.name),
      weightedShards[index].suites.map((suite) => suite.name),
      'selected runtime shard must match the deterministic plan'
    );
  }
  assert.deepEqual(
    selectSuiteCatalog(catalog, { onlySuites: ['suite-7', 'suite-2'] }).map((suite) => suite.name),
    ['suite-2', 'suite-7'],
    'focused selection must preserve canonical execution order'
  );
  expectThrow(
    () => selectSuiteCatalog(catalog, { onlySuites: ['missing-suite'] }),
    /unknown smoke suite/
  );
  expectThrow(
    () => selectSuiteCatalog([{ name: 'duplicate' }, { name: 'duplicate' }]),
    /duplicate smoke suite/
  );

  const attemptCounts = new Map();
  const executionCatalog = [
    { name: 'pass', description: 'passes immediately' },
    { name: 'flake', description: 'passes only on diagnostic retry' },
    { name: 'fail', description: 'fails both attempts' },
    { name: 'after-failure', description: 'still runs after another suite fails' }
  ];
  const results = await executeSuiteCatalog(executionCatalog, {
    continueOnFailure: true,
    retryFailures: 1,
    runAttempt: async (suite) => {
      const count = (attemptCounts.get(suite.name) || 0) + 1;
      attemptCounts.set(suite.name, count);
      if (suite.name === 'flake' && count === 1) throw new Error('transient fixture race');
      if (suite.name === 'fail') throw new Error(`deterministic failure ${count}`);
    }
  });
  assert.deepEqual(results.map((result) => result.status), ['passed', 'flaky', 'failed', 'passed']);
  assert.equal(attemptCounts.get('pass'), 1);
  assert.equal(attemptCounts.get('flake'), 2);
  assert.equal(attemptCounts.get('fail'), 2);
  assert.equal(attemptCounts.get('after-failure'), 1);
  assert.equal(results[1].iterations[0].attempts[0].error.message, 'transient fixture race');
  assert.equal(results[2].iterations[0].attempts[1].error.message, 'deterministic failure 2');
  assert.deepEqual(summarizeSuiteResults(results), {
    selected: 4,
    executed: 4,
    passed: 2,
    flaky: 1,
    failed: 1,
    skipped: 0
  });
  assert.equal(formatSuiteSummary(results), '2 passed, 1 flaky, 1 failed, 0 not run (4 selected)');
  assert.deepEqual(unstableSuiteResults(results).map((result) => result.name), ['flake', 'fail']);
  assert.deepEqual(unstableSuiteResults(results, { acceptFlaky: true }).map((result) => result.name), ['fail'],
    'the release gate may accept a pass-on-retry, never a suite that failed every attempt');
  assert.deepEqual(flakySuiteResults(results).map((result) => result.name), ['flake']);

  const failFastRuns = [];
  const failFast = await executeSuiteCatalog(executionCatalog, {
    runAttempt: async (suite) => {
      failFastRuns.push(suite.name);
      if (suite.name === 'flake') throw new Error('stop here');
    }
  });
  assert.deepEqual(failFastRuns, ['pass', 'flake']);
  assert.deepEqual(failFast.map((result) => result.status), ['passed', 'failed']);
  assert.equal(summarizeSuiteResults(failFast, executionCatalog.length).skipped, 2);

  let repeatRuns = 0;
  const repeated = await executeSuiteCatalog([{ name: 'repeat' }], {
    repeatEach: 3,
    runAttempt: async () => { repeatRuns += 1; }
  });
  assert.equal(repeatRuns, 3);
  assert.equal(repeated[0].iterations.length, 3);
  assert.equal(repeated[0].status, 'passed');

  let infrastructureRuns = 0;
  const infrastructureEvents = [];
  const infrastructureRecovered = await executeSuiteCatalog([{ name: 'infra-recovery' }], {
    retryInfrastructure: 1,
    runAttempt: async () => {
      infrastructureRuns += 1;
      if (infrastructureRuns === 1) throw new SmokeInfrastructureError('browser did not launch');
    },
    onEvent: async (event) => infrastructureEvents.push(event.type)
  });
  assert.equal(infrastructureRuns, 2);
  assert.equal(infrastructureRecovered[0].status, 'passed', 'pre-test infrastructure recovery must not be reported as a flaky assertion');
  assert.equal(infrastructureRecovered[0].iterations[0].attempts.length, 1);
  assert.equal(infrastructureRecovered[0].iterations[0].attempts[0].infrastructureRetries, 1);
  assert.ok(infrastructureEvents.includes('infrastructure-retry'));
  assert.ok(isSmokeInfrastructureError(new SmokeInfrastructureError('typed')));

  const infrastructureExhausted = await executeSuiteCatalog([{ name: 'infra-exhausted' }], {
    retryInfrastructure: 1,
    runAttempt: async () => { throw new SmokeInfrastructureError('still unavailable'); }
  });
  assert.equal(infrastructureExhausted[0].status, 'failed');
  assert.equal(infrastructureExhausted[0].iterations[0].attempts[0].infrastructureFailure, true);
  assert.equal(infrastructureExhausted[0].iterations[0].attempts[0].infrastructureRetries, 1);

  for (const thrownAfterAbort of [new Error('browser closed'), new SmokeInfrastructureError('launch closed'), null]) {
    const controller = new AbortController();
    const cancelledRuns = [];
    const cancellationEvents = [];
    const reason = new SmokeCancelledError('SIGTERM');
    await assert.rejects(executeSuiteCatalog([{ name: 'interrupted' }, { name: 'must-not-run' }], {
      continueOnFailure: true,
      repeatEach: 3,
      retryFailures: 2,
      retryInfrastructure: 2,
      signal: controller.signal,
      onEvent: event => cancellationEvents.push(event.type),
      runAttempt: async suite => {
        cancelledRuns.push(suite.name);
        controller.abort(reason);
        if (thrownAfterAbort) throw thrownAfterAbort;
      }
    }), error => error === reason);
    assert.deepEqual(cancelledRuns, ['interrupted'], 'cancellation must stop retries, repetitions, and the aggregate queue');
    assert.deepEqual(cancellationEvents, ['attempt-start'], 'cancellation is neither a passing test nor a flaky assertion');
  }
  const alreadyCancelled = new AbortController();
  alreadyCancelled.abort(new SmokeCancelledError('SIGINT'));
  await assert.rejects(executeSuiteCatalog([{ name: 'must-not-start' }], {
    signal: alreadyCancelled.signal,
    runAttempt: async () => assert.fail('an already cancelled run must not launch anything')
  }), error => error.exitCode === 130);
  await checkSmokeProcessCancellation();

  assert.ok(smokeGlobMatches('js/features/my-tezos*', 'js/features/my-tezos-memory.mjs'));
  assert.ok(smokeGlobMatches('data/maxis/**', 'data/maxis/seasons/season-1/summary.json'));
  assert.ok(!smokeGlobMatches('js/features/my-tezos*', 'js/core/my-tezos-db.mjs'));
  const ownershipCatalog = [
    { name: 'owned-a', files: ['js/features/a.js'], risk: 'normal' },
    { name: 'owned-b', files: ['js/features/b*'], risk: 'high' }
  ];
  assert.deepEqual(
    selectAffectedSmokeSuites(ownershipCatalog, ['js/features/b-room.js']).suites.map((suite) => suite.name),
    ['owned-b']
  );
  assert.equal(selectAffectedSmokeSuites(ownershipCatalog, ['README.md']).mode, 'none');
  assert.equal(selectAffectedSmokeSuites(ownershipCatalog, ['tests/smoke.mjs']).mode, 'full');
  assert.equal(selectAffectedSmokeSuites(ownershipCatalog, ['js/core/chamber-features.mjs']).mode, 'full');
  assert.equal(selectAffectedSmokeSuites(ownershipCatalog, ['js/features/unmapped.js']).mode, 'full');

  // Data-only CI selection: only generated data narrows the gate; any other
  // file, or no change at all, keeps the full gate.
  assert.equal(chooseSmokeSelection(['data/whale-watch.json', 'version.json', 'feed.xml']).selection, 'data');
  assert.equal(chooseSmokeSelection(['data/whale-watch.json', 'js/features/whale-chamber.js']).selection, 'gate');
  assert.equal(chooseSmokeSelection(['README.md']).selection, 'gate');
  assert.equal(chooseSmokeSelection([]).selection, 'gate');
  const selectionDir = await mkdtemp(path.join(os.tmpdir(), 'tezos-smoke-selection-'));
  try {
    const listAffected = async (files, shard = '') => {
      const listPath = path.join(selectionDir, 'changed-files.txt');
      await writeFile(listPath, `${files.join('\n')}\n`);
      const result = spawnSync(process.execPath, ['tests/smoke.mjs', '--list', '--gate', '--affected-files', listPath, ...(shard ? ['--shard', shard] : [])], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      return result.stdout.trim().split('\n').filter(Boolean).map((line) => line.split(' - ')[0]);
    };
    const gateNames = spawnSync(process.execPath, ['tests/smoke.mjs', '--list', '--gate'], { encoding: 'utf8' }).stdout.trim().split('\n').map((line) => line.split(' - ')[0]);
    const radar = await listAffected(['data/release-radar.json', 'version.json']);
    assert.deepEqual(radar.sort(), ['app-shell', 'release-radar-pulse'], 'a Release Radar review runs only the suites that render it');
    assert(radar.every((name) => gateNames.includes(name)), 'data-only selection must stay inside the release gate');
    assert.deepEqual(await listAffected(['data/unowned-new-artifact.json']), gateNames, 'an unowned data file runs the full gate');
    const sharded = [];
    for (let shard = 1; shard <= 6; shard += 1) sharded.push(...await listAffected(['data/release-radar.json', 'version.json'], `${shard}/6`));
    assert.deepEqual(sharded.sort(), radar, 'a narrow selection is split across shards exactly once');

    // Diffing against a base must never truncate a complete local clone.
    const repo = path.join(selectionDir, 'repo');
    const run = (...args) => spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
    spawnSync('git', ['init', '-q', repo]);
    for (const [file, message] of [['data/a.json', 'base'], ['data/b.json', 'refresh'], ['data/c.json', 'refresh again']]) {
      await mkdir(path.dirname(path.join(repo, file)), { recursive: true });
      await writeFile(path.join(repo, file), '{}\n');
      run('add', file);
      assert.equal(run('-c', 'user.name=smoke', '-c', 'user.email=smoke@localhost', 'commit', '-q', '-m', message).status, 0);
    }
    spawnSync('git', ['clone', '-q', '--bare', repo, path.join(selectionDir, 'origin.git')]);
    run('remote', 'add', 'origin', path.join(selectionDir, 'origin.git'));
    const base = run('rev-list', '--max-parents=0', 'HEAD').stdout.trim();
    assert.deepEqual(changedFilesSince(base, { cwd: repo }).sort(), ['data/b.json', 'data/c.json']);
    assert.equal(run('rev-parse', '--is-shallow-repository').stdout.trim(), 'false', 'a complete clone must stay complete');
    assert.equal(run('rev-list', '--count', 'HEAD').stdout.trim(), '3', 'build stamping counts the full history');
  } finally {
    await rm(selectionDir, { recursive: true, force: true });
  }

  let overrideRuns = 0;
  const suiteRepeatOverride = await executeSuiteCatalog([{ name: 'high-risk', repeatEach: 3 }], {
    repeatEach: 1,
    runAttempt: async () => { overrideRuns += 1; }
  });
  assert.equal(overrideRuns, 3);
  assert.equal(suiteRepeatOverride[0].repeatEach, 3);

  const versionOutputDir = await mkdtemp(path.join(os.tmpdir(), 'tezos-playwright-version-'));
  try {
    const versionOutputPath = path.join(versionOutputDir, 'github-output');
    const resolver = spawnSync(process.execPath, ['scripts/resolve-playwright-version.mjs'], {
      cwd: process.cwd(),
      env: { ...process.env, GITHUB_OUTPUT: versionOutputPath },
      encoding: 'utf8'
    });
    assert.equal(resolver.status, 0, resolver.stderr || resolver.stdout);
    const packageJson = JSON.parse(await readFile('node_modules/playwright/package.json', 'utf8'));
    assert.equal(
      await readFile(versionOutputPath, 'utf8'),
      `version=${packageJson.version}\nimage=mcr.microsoft.com/playwright:v${packageJson.version}-noble\n`,
      'workflow helper must publish the installed Playwright version and matching browser image through GITHUB_OUTPUT'
    );
  } finally {
    await rm(versionOutputDir, { recursive: true, force: true });
  }

  console.log('ok - smoke harness sharding, affected ownership, repetition, assertion/infra retry classification, continuation, and summaries');
}

main().catch((error) => {
  console.error(`fail - ${error.stack || error.message}`);
  process.exit(1);
});
