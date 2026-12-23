#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const reportNightlyTests = createRequire(import.meta.url)('../.github/scripts/report-nightly-tests.js');
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'tezos-nightly-report-'));
const historyFile = path.join(temporary, 'cache', 'history.json');
const DAY = 86_400_000;
let now = Date.parse('2026-12-01T10:00:00Z');
let issue = null;
let night = 0;

// Runs one night against a recording GitHub client and returns its writes.
async function run(core = {}, { live = {}, missing = [] } = {}) {
  const directory = path.join(temporary, `night-${++night}`);
  for (const [name, suites] of [['nightly-1', { healthy: 'passed', ...core }], ['live-upstream-canary', { kraken: 'passed', ...live }]]) {
    if (missing.includes(name)) continue;
    await fs.mkdir(path.join(directory, name), { recursive: true });
    await fs.writeFile(path.join(directory, name, 'results.json'), JSON.stringify({ results: Object.entries(suites).map(([suite, status]) => ({
      name: suite, status, iterations: [{ attempts: [{ error: status === 'passed' ? null : { message: `${suite} broke\n    at line 1` } }] }]
    })) }));
  }
  const writes = [];
  const github = { rest: { issues: {
    async listForRepo() { return { data: [{ number: 9, state: 'open', user: { login: 'visitor' }, body: '<!-- tezos-systems-nightly-browser-tests -->' }, ...(issue ? [issue] : [])] }; },
    async create(input) { writes.push('create'); issue = { number: 10, state: 'open', user: { login: 'github-actions[bot]' }, body: input.body }; },
    async update(input) { writes.push(input.state); assert.equal(input.issue_number, 10); Object.assign(issue, { state: input.state, body: input.body }); }
  } } };
  await reportNightlyTests({ github, core: { info() {} }, now, context: { repo: { owner: 'fixture', repo: 'site' }, runId: night },
    env: { RESULTS_DIR: directory, HISTORY_FILE: historyFile, EXPECTED_RESULTS: 'nightly-1,live-upstream-canary', GITHUB_SERVER_URL: 'https://github.com' } });
  now += DAY;
  return writes;
}

try {
  assert.deepEqual(await run(), [], 'a healthy night writes nothing');
  assert.deepEqual(await run({ wobbly: 'flaky' }), [], 'one retry is not worth an alert');
  assert.deepEqual(await run({}, { live: { kraken: 'failed' } }), [], 'a one-night third-party outage stays quiet');
  assert.deepEqual(await run(), []);

  assert.deepEqual(await run({ tooltip: 'failed' }), ['create']);
  assert.match(issue.body, /\*\*tooltip\*\*: `tooltip broke`/);
  assert.deepEqual(await run({ tooltip: 'failed' }), [], 'the same failure is reported once');
  assert.deepEqual(await run({ tooltip: 'failed', drawer: 'failed' }), ['open'], 'a new failure updates the same issue');
  assert.deepEqual(await run({}, { missing: ['live-upstream-canary'] }), [], 'an incomplete night cannot prove recovery');
  assert.deepEqual(await run(), ['closed']);

  assert.deepEqual(await run({ wobbly: 'flaky' }), []);
  assert.deepEqual(await run({ wobbly: 'flaky' }), ['open'], 'the third retry in two weeks asks for a fix');
  assert.match(issue.body, /Keeps needing a retry[\s\S]*\*\*wobbly\*\*: 3 nights/);
  now += 14 * DAY;
  assert.deepEqual(await run(), ['closed'], 'old retries expire');

  assert.deepEqual(await run({}, { live: { kraken: 'failed' } }), []);
  assert.deepEqual(await run({}, { live: { kraken: 'failed' } }), ['open'], 'two nights in a row is a real third-party break');
  await assert.rejects(run({}, { missing: ['nightly-1', 'live-upstream-canary'] }), /No nightly browser results/);
  console.log('ok - nightly report files one issue for repeat failures and unreliable suites, and stays quiet otherwise');
} finally {
  await fs.rm(temporary, { recursive: true, force: true });
}
