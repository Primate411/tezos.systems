#!/usr/bin/env node
// Chooses the browser-smoke set for one Validate Site run.
//
// A main-branch commit that changes only generated data (scheduled lanes and
// receipt reviews) runs the gate suites that own the changed files. Anything
// else runs the full gate. The diff base is the last commit that passed
// Validate Site, so every passing run's code descends from a fully tested
// commit. Any uncertainty (no base, API or fetch failure, empty diff, pull
// request) falls back to the full gate.
//
//   choose                       decide once; writes selection=gate|data and base=<sha>
//   files --base <sha> --output <path>
//                                write the changed-file list a data shard selects from
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { smokeGlobMatches } from '../tests/lib/smoke-affected.mjs';
import { DATA_ONLY_SMOKE_PATTERNS } from '../tests/lib/smoke-metadata.mjs';

const SHA = /^[0-9a-f]{40}$/;

export function chooseSmokeSelection(changedFiles, patterns = DATA_ONLY_SMOKE_PATTERNS) {
  const files = [...new Set(changedFiles.map((file) => String(file).trim()).filter(Boolean))];
  if (!files.length) return { selection: 'gate', reason: 'nothing changed since the last validated commit', files };
  const other = files.find((file) => !patterns.some((pattern) => smokeGlobMatches(pattern, file)));
  if (other) return { selection: 'gate', reason: `${other} is not generated data`, files };
  return { selection: 'data', reason: `only generated data changed (${files.length} file(s))`, files };
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

// CI checks out one commit, so the base usually has to be fetched. Fetch only
// a missing commit, and pass --depth only to an already-shallow checkout:
// --depth in a complete clone would truncate its history.
function ensureCommit(sha, cwd) {
  try {
    git(['cat-file', '-e', `${sha}^{commit}`], cwd);
    return;
  } catch {}
  const shallow = git(['rev-parse', '--is-shallow-repository'], cwd).trim() === 'true';
  git(['fetch', '--no-tags', ...(shallow ? ['--depth=1'] : []), 'origin', sha], cwd);
}

export function changedFilesSince(base, { cwd } = {}) {
  if (!SHA.test(base)) throw new Error(`invalid base commit: ${base}`);
  ensureCommit(base, cwd);
  return git(['diff', '--name-only', base, 'HEAD'], cwd).split(/\r?\n/).filter(Boolean);
}

async function lastValidatedCommit({ repository, token }) {
  const url = `https://api.github.com/repos/${repository}/actions/workflows/ci.yml/runs?branch=main&status=success&exclude_pull_requests=true&per_page=1`;
  const response = await fetch(url, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
    signal: AbortSignal.timeout(20_000)
  });
  if (!response.ok) throw new Error(`workflow run lookup returned HTTP ${response.status}`);
  const sha = (await response.json()).workflow_runs?.[0]?.head_sha || '';
  if (!SHA.test(sha)) throw new Error('no successful Validate Site run on main');
  return sha;
}

function writeOutputs(values) {
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
  else console.log(lines.join('\n'));
}

function summarize(text) {
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

async function choose() {
  const { GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_REPOSITORY: repository, GITHUB_SHA: head, GH_TOKEN: token } = process.env;
  if (!['push', 'workflow_dispatch'].includes(event) || ref !== 'refs/heads/main') {
    writeOutputs({ selection: 'gate', base: '' });
    summarize(`Smoke selection: full gate (${event || 'local'} on ${ref || 'unknown ref'})`);
    return;
  }
  try {
    const base = await lastValidatedCommit({ repository, token });
    const result = base === head
      ? chooseSmokeSelection([])
      : chooseSmokeSelection(changedFilesSince(base));
    writeOutputs({ selection: result.selection, base: result.selection === 'data' ? base : '' });
    summarize(`Smoke selection: ${result.selection === 'data' ? 'data-only owners' : 'full gate'} since ${base.slice(0, 9)}: ${result.reason}`);
  } catch (error) {
    writeOutputs({ selection: 'gate', base: '' });
    summarize(`Smoke selection: full gate (could not establish a validated base: ${error.message})`);
  }
}

function files(argv) {
  const base = argv[argv.indexOf('--base') + 1] || '';
  const output = argv[argv.indexOf('--output') + 1] || '';
  if (!argv.includes('--base') || !argv.includes('--output') || !output) throw new Error('files requires --base <sha> --output <path>');
  const changed = changedFilesSince(base);
  const result = chooseSmokeSelection(changed);
  // The decision was made once upstream; a shard must not widen it silently.
  if (result.selection !== 'data') throw new Error(`base ${base.slice(0, 9)} no longer yields a data-only diff: ${result.reason}`);
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, `${result.files.join('\n')}\n`);
  console.log(`Wrote ${result.files.length} changed data file(s) since ${base.slice(0, 9)} to ${output}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'choose') await choose();
  else if (command === 'files') files(rest);
  else {
    console.error('Usage: node scripts/select-ci-smoke.mjs choose | files --base <sha> --output <path>');
    process.exit(2);
  }
}
