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
    // Retry, failure classification, shard selection and cost learning run in smoke-harness-check.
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
    const nightly = jobSource(canaryWorkflow, 'full-repeat');
    const upstream = jobSource(canaryWorkflow, 'live-upstream');
    for (const [label, source, required] of [
      ['CI', ciWorkflow, ['pull_request:', 'branches: [main]', 'workflow_dispatch:', "github.event_name == 'workflow_dispatch'", 'npm run test:static']],
      ['release', release, ['npm run test:smoke:ci', 'scripts/select-ci-smoke.mjs files', '$SMOKE_SELECTION_ARGS', "needs.static-contracts.outputs.smoke-selection == 'data'"]],
      ['smoke selection', jobSource(ciWorkflow, 'static-contracts'), ['actions: read', 'node scripts/select-ci-smoke.mjs choose', 'smoke-selection: ${{ steps.smoke-selection.outputs.selection }}', 'smoke-base: ${{ steps.smoke-selection.outputs.base }}']],
      ['upstream', upstream, ['--allow-live-network', '--strict-external', 'octez-connect-sdk-loader,kraken-websocket-canary', 'if: always()']],
      ['nightly canary', canaryWorkflow, ["cron: '17 9 * * *'", 'actions/cache/restore@v5', 'actions/download-artifact@v7', 'name: nightly-smoke-costs', 'include-hidden-files: true', 'cp tests/fixtures/smoke-suite-costs.json .cache/smoke-suite-costs.json']],
      ['adaptive timings', jobSource(ciWorkflow, 'update-smoke-costs'), ['needs: browser-smoke', "needs.browser-smoke.result == 'success'", 'scripts/update-smoke-costs.mjs', 'actions/cache/save@v5']],
      ['Pages', jobSource(ciWorkflow, 'deploy-pages'), ['pages: write', 'id-token: write', 'actions/configure-pages@v6', 'actions/upload-pages-artifact@v5', 'include-hidden-files: true', 'actions/deploy-pages@v5']]
    ]) {
      for (const snippet of required) {
        if (!source.includes(snippet)) fail(`${label} workflow must include ${snippet}`);
      }
    }
    // The release gate deploys a pass-on-retry as a warning; the nightly canary
    // never retries, so any intermittent failure there stays red.
    if (!smoke.includes('reportAcceptedFlakes') || !smoke.includes("acceptFlaky: ACCEPT_FLAKY") || !smoke.includes('::warning title=Flaky smoke suite')) {
      fail('browser smoke runner must surface accepted flakes as warnings and annotations');
    }
    if (/--retry-failures|--accept-flaky/.test(nightly)) {
      fail('nightly canary must not retry or accept flaky suites; it is the intermittent-failure detector');
    }
    for (const [label, source] of [['release', release], ['nightly', nightly]]) {
      for (const snippet of ['fail-fast: false', 'shard: [1, 2, 3, 4, 5, 6]', '--suite-costs .cache/smoke-suite-costs.json', '--shard ${{ matrix.shard }}/6', 'if: always()', './.github/actions/upload-artifact']) {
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
      [canaryWorkflow, 'full-repeat', 'smoke-costs'],
      [canaryWorkflow, 'live-upstream', 'smoke-costs']
    ]) {
      const source = jobSource(workflow, job);
      if (!source.includes(`needs: ${producer}`) || !source.includes(`image: \${{ needs.${producer}.outputs.playwright-image }}`) || !source.includes('options: --ipc=host') || !source.includes('git config --global --add safe.directory "$GITHUB_WORKSPACE"')) {
        fail(`${job} must use the official image matching the installed Playwright package with shared browser memory`);
      }
    }
    for (const snippet of ['process.env.GITHUB_OUTPUT', "new URL('../node_modules/playwright/package.json'", 'appendFileSync(outputPath', 'Invalid installed Playwright version']) {
      if (!versionResolver.includes(snippet)) fail(`Playwright version resolver must preserve ${snippet}`);
    }
    if (!/--repeat-each\s+2\b/.test(nightly) || !nightly.includes('--hermetic')
      || /--(?:gate|risk|only|affected-since|allow-live-network)\b/.test(nightly)) {
      fail('nightly full-repeat must exercise the complete hermetic suite catalog twice');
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
