// Static contracts owned by harness. Shared dependencies remain explicit.
export function createHarnessStaticChecks({
  fail,
  pass,
  readText
}) {
  async function checkSmokeSuiteCatalogContracts() {
    const smoke = await readText('tests/smoke.mjs');
    const versionResolver = await readText('scripts/resolve-playwright-version.mjs');
    const ciWorkflow = await readText('.github/workflows/ci.yml');
    const canaryWorkflow = await readText('.github/workflows/smoke-canary.yml');
    const intentionalWaits = JSON.parse(await readText('tests/fixtures/smoke-intentional-waits.json'));
    const suiteCosts = JSON.parse(await readText('tests/fixtures/smoke-suite-costs.json'));

    // Catalog equality and suite ownership run against the CLI in test-layout-check.
    // Retry, failure classification and shard selection run in smoke-harness-check.
    for (const snippet of [
      'instrumentBrowserForArtifacts',
      'instrumentBrowserForHermeticNetwork',
      'fulfillHermeticSharedAsset',
      'fulfillHermeticSharedWebSocket',
      "['127.0.0.1', 'localhost', '::1', '[::1]']",
      "context.routeWebSocket('**/*'",
      'closeOpenBrowserContexts',
      'writeSmokeResults',
      'aggregateSmokeFailure'
    ]) {
      if (!smoke.includes(snippet)) fail(`browser smoke runner must preserve ${snippet}`);
    }
    const jobSource = (workflow, job) => workflow.split(`\n  ${job}:\n`)[1]?.split(/\n  [a-z][a-z0-9-]+:\n/)[0] || '';
    const release = jobSource(ciWorkflow, 'browser-smoke');
    const nightly = jobSource(canaryWorkflow, 'full-catalog');
    const nightlyReport = jobSource(canaryWorkflow, 'report');
    const upstream = jobSource(canaryWorkflow, 'live-upstream');
    for (const [label, source, required] of [
      ['CI', ciWorkflow, ['pull_request:', 'branches: [main]', 'workflow_dispatch:', "github.event_name == 'workflow_dispatch'", 'npm run test:static']],
      ['release', release, ['npm run test:smoke:ci', 'shard: [1, 2]', '--shard ${{ matrix.shard }}/2']],
      ['upstream', upstream, ['--allow-live-network', '--strict-external', 'octez-connect-sdk-loader,kraken-websocket-canary', '--retry-failures 1', 'continue-on-error: true', 'if: always()']],
      ['nightly canary', canaryWorkflow, ["cron: '17 9 * * *'"]],
      ['nightly', nightly, ['npm run test:smoke:full', 'shard: [1, 2, 3, 4]', '--shard ${{ matrix.shard }}/4', 'continue-on-error: true']],
      ['nightly report', nightlyReport, ['needs: [full-catalog, live-upstream]', 'always()', 'issues: write', 'report-nightly-tests.js', 'EXPECTED_RESULTS: nightly-1,nightly-2,nightly-3,nightly-4,live-upstream-canary']],
      ['Pages', jobSource(ciWorkflow, 'deploy-pages'), ['pages: write', 'id-token: write', 'actions/configure-pages@v6', 'actions/upload-pages-artifact@v5', 'include-hidden-files: true', 'actions/deploy-pages@v5']]
    ]) {
      for (const snippet of required) {
        if (!source.includes(snippet)) fail(`${label} workflow must include ${snippet}`);
      }
    }
    // Only a suite that fails twice blocks a deploy. The nightly report tracks
    // suites that keep needing the retry.
    if (!smoke.includes('reportAcceptedFlakes') || !smoke.includes("acceptFlaky: ACCEPT_FLAKY") || !smoke.includes('::warning title=Flaky smoke suite')) {
      fail('browser smoke runner must surface accepted flakes as warnings and annotations');
    }
    for (const [label, source] of [['release', release], ['nightly', nightly]]) {
      for (const snippet of ['fail-fast: false', 'if: always()', './.github/actions/upload-artifact']) {
        if (!source.includes(snippet)) fail(`${label} shards must include ${snippet}`);
      }
    }
    for (const [label, workflow] of [['CI', ciWorkflow], ['nightly canary', canaryWorkflow]]) {
      if (!workflow.includes('run: node scripts/resolve-playwright-version.mjs')) {
        fail(`${label} must resolve the installed Playwright version through the tested portable helper`);
      }
      if (!workflow.includes('playwright-image: ${{ steps.playwright-version.outputs.image }}') || !workflow.includes('shell: bash')) {
        fail(`${label} must publish the matching browser image and preserve bash in container jobs`);
      }
      if (/playwright install|ms-playwright|playwright-cache/.test(workflow)) {
        fail(`${label} must use preinstalled browser dependencies instead of per-job package downloads`);
      }
      if (workflow.includes('node -p \\"require(')) {
        fail(`${label} must not restore the nested shell quoting that breaks Playwright version resolution`);
      }
    }
    for (const [workflow, job, producer] of [
      [ciWorkflow, 'browser-smoke', 'static-contracts'],
      [ciWorkflow, 'initial-load', 'static-contracts'],
      [canaryWorkflow, 'full-catalog', 'prepare'],
      [canaryWorkflow, 'live-upstream', 'prepare']
    ]) {
      const source = jobSource(workflow, job);
      if (!source.includes(`needs: ${producer}`) || !source.includes(`image: \${{ needs.${producer}.outputs.playwright-image }}`) || !source.includes('options: --ipc=host') || !source.includes('git config --global --add safe.directory "$GITHUB_WORKSPACE"')) {
        fail(`${job} must use the official image matching the installed Playwright package with shared browser memory`);
      }
    }
    for (const snippet of ['process.env.GITHUB_OUTPUT', "new URL('../node_modules/playwright/package.json'", 'appendFileSync(outputPath', 'Invalid installed Playwright version']) {
      if (!versionResolver.includes(snippet)) fail(`Playwright version resolver must preserve ${snippet}`);
    }
    if (/--(?:gate|risk|only|affected-since|allow-live-network)\b/.test(nightly)) {
      fail('nightly must exercise the complete hermetic suite catalog');
    }

    const directLongWaits = Array.from(smoke.matchAll(/waitForTimeout\(\s*([\d_]+)\s*\)/g))
      .map((match) => ({ literal: match[1], milliseconds: Number(match[1].replaceAll('_', '')) }))
      .filter((wait) => wait.milliseconds >= 1000);
    if (directLongWaits.length) {
      fail(`browser smoke contains undocumented direct waits >=1s: ${JSON.stringify(directLongWaits)}`);
    }
    for (const [key, receipt] of Object.entries(intentionalWaits)) {
      if (!Number.isInteger(receipt?.milliseconds) || receipt.milliseconds < 1000 || typeof receipt.reason !== 'string' || receipt.reason.length < 20) {
        fail(`intentional smoke wait ${key} needs a >=1s duration and specific reason`);
      }
      if (!smoke.includes(`'${key}'`)) {
        fail(`intentional smoke wait ${key} is not referenced by the executable runner`);
      }
    }
    for (const [suite, seconds] of Object.entries(suiteCosts)) {
      if (!Number.isInteger(seconds) || seconds <= 0) fail(`invalid smoke suite cost for ${suite}: ${seconds}`);
    }
    pass(`browser isolation, CI delivery, canaries, intentional waits and ${Object.keys(suiteCosts).length} cost estimates checked`);
  }

  return { checkSmokeSuiteCatalogContracts };
}
