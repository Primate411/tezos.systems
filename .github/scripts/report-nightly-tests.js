// Turn one night's browser results into at most one GitHub issue.
//
// A suite is reported when it failed twice in the same night, or when it only
// passed on a retry on several recent nights. Suites that use real third-party
// services must fail on two nights in a row, so a short outage stays quiet.
// The issue closes itself after a complete night with nothing to report.
const fs = require('node:fs');
const path = require('node:path');

const MARKER = '<!-- tezos-systems-nightly-browser-tests -->';
const DAY_MS = 86_400_000;
const FLAKE_WINDOW_DAYS = 14;
const FLAKE_NIGHTS = 3;

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function firstError(result) {
  const attempts = (result.iterations || []).flatMap((iteration) => iteration.attempts || []);
  const message = attempts.map((attempt) => attempt.error?.message).filter(Boolean).at(-1) || 'No error message recorded';
  return message.split('\n').map((line) => line.trim()).filter(Boolean)[0].replaceAll('`', "'").slice(0, 300);
}

// Each artifact directory holds one results.json; a missing one means the
// shard never finished, so that night cannot prove recovery.
function readNight(directory, expected) {
  const suites = [];
  const missing = [];
  for (const name of expected) {
    const payload = readJson(path.join(directory, name, 'results.json'), null);
    if (!Array.isArray(payload?.results) || payload.cancelled) missing.push(name);
    for (const result of payload?.results || []) {
      suites.push({ name: result.name, status: result.status, live: name.startsWith('live-'), error: firstError(result) });
    }
  }
  return { suites, missing };
}

function assess({ suites, missing }, history = {}, now = Date.now()) {
  const recent = (stamp) => now - Date.parse(stamp) < FLAKE_WINDOW_DAYS * DAY_MS;
  const flaky = {};
  for (const [name, stamps] of Object.entries(history.flaky || {})) {
    const kept = (Array.isArray(stamps) ? stamps : []).filter(recent);
    if (kept.length) flaky[name] = kept;
  }
  const liveFailed = [];
  const failed = [];
  for (const suite of suites) {
    if (suite.status === 'flaky' && !suite.live) {
      flaky[suite.name] = [...(flaky[suite.name] || []), new Date(now).toISOString()];
    } else if (suite.status === 'failed') {
      if (suite.live) liveFailed.push(suite.name);
      if (!suite.live || (history.liveFailed || []).includes(suite.name)) failed.push(suite);
    }
  }
  // A shard that never reported says nothing about its live suites.
  if (missing.some((name) => name.startsWith('live-'))) liveFailed.push(...(history.liveFailed || []));
  const unreliable = Object.entries(flaky)
    .filter(([name, stamps]) => stamps.length >= FLAKE_NIGHTS && !failed.some((suite) => suite.name === name))
    .map(([name, stamps]) => ({ name, nights: stamps.length }));
  return { failed, unreliable, missing, history: { flaky, liveFailed: [...new Set(liveFailed)] } };
}

function issueBody({ failed, unreliable, missing }, runUrl) {
  const names = [...failed.map((suite) => `failed:${suite.name}`), ...unreliable.map((suite) => `retry:${suite.name}`)].sort();
  return [
    MARKER,
    `<!-- nightly-signature:${names.join(',')} -->`,
    `Results: ${runUrl}`,
    ...(failed.length ? ['', '## Failed twice in one night', '', ...failed.map((suite) => `- **${suite.name}**: \`${suite.error}\``)] : []),
    ...(unreliable.length ? ['', '## Keeps needing a retry', '', `Fix or delete these tests. Each needed a retry on at least ${FLAKE_NIGHTS} nights in the last ${FLAKE_WINDOW_DAYS} days.`, '', ...unreliable.map((suite) => `- **${suite.name}**: ${suite.nights} nights`)] : []),
    ...(missing.length ? ['', `Did not report: ${missing.join(', ')}`] : []),
    '',
    'This does not block deploys. The issue is edited only when the list changes, and closes after a complete night with nothing to report.'
  ].join('\n');
}

module.exports = async function reportNightlyTests({ github, context, core, env = process.env, now = Date.now() }) {
  const expected = env.EXPECTED_RESULTS.split(',').map((name) => name.trim()).filter(Boolean);
  const night = readNight(env.RESULTS_DIR, expected);
  if (night.missing.length === expected.length) throw new Error('No nightly browser results were produced');
  const report = assess(night, readJson(env.HISTORY_FILE, {}), now);
  fs.mkdirSync(path.dirname(env.HISTORY_FILE), { recursive: true });
  fs.writeFileSync(env.HISTORY_FILE, `${JSON.stringify(report.history, null, 2)}\n`);

  const repo = { owner: context.repo.owner, repo: context.repo.repo };
  const runUrl = `${env.GITHUB_SERVER_URL}/${repo.owner}/${repo.repo}/actions/runs/${context.runId}`;
  const retried = night.suites.filter((suite) => suite.status === 'flaky').map((suite) => suite.name);
  core.info(`${night.suites.length} suites reported; failed: ${report.failed.map((suite) => suite.name).join(', ') || 'none'}; passed on retry: ${retried.join(', ') || 'none'}; missing: ${night.missing.join(', ') || 'none'}`);

  const { data: issues } = await github.rest.issues.listForRepo({ ...repo, state: 'all', sort: 'updated', direction: 'desc', per_page: 100 });
  const issue = issues.find((item) => !item.pull_request && item.user?.login === 'github-actions[bot]' && item.body?.includes(MARKER));
  if (report.failed.length || report.unreliable.length) {
    const body = issueBody(report, runUrl);
    const signature = body.split('\n')[1];
    if (!issue) await github.rest.issues.create({ ...repo, title: 'Nightly browser tests need attention', body });
    else if (issue.state !== 'open' || !issue.body.includes(signature)) {
      await github.rest.issues.update({ ...repo, issue_number: issue.number, state: 'open', body });
    }
  } else if (issue?.state === 'open' && !night.missing.length) {
    await github.rest.issues.update({ ...repo, issue_number: issue.number, state: 'closed', state_reason: 'completed', body: `${issue.body}\n\n## Resolved\nEvery suite passed in ${runUrl}.` });
  }
  return report;
};
