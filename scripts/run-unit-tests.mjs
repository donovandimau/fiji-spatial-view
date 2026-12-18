import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

export const ALLOCATION_TEST_FILES = Object.freeze([
  'src/data/focusAllocations.test.mjs',
  'src/overlays/worldOverlayAllocation.test.mjs',
]);

/** Whether this runtime matches a supported major the allocation budgets are calibrated on. */
export function isCalibratedAllocationRuntime(version = process.versions.node) {
  const major = Number.parseInt(String(version).split('.')[0], 10);
  return major === 24 || major === 26;
}

/** Require a runtime on which allocation budgets are calibrated. */
export function assertCalibratedAllocationRuntime(version = process.versions.node) {
  if (!isCalibratedAllocationRuntime(version)) {
    throw new Error(`Allocation budgets require calibrated Node 24 or 26; received ${version}`);
  }
  return version;
}

/**
 * Directories this runner searches for `*.test.mjs`, in stable order.
 *
 * `server/` belongs here because provider modules own tests of their own: a
 * suite placed beside the module it covers must run, and CI's unit-test job runs
 * `npm test`, so a directory missing from this list is a suite that never runs
 * there. `unitTestRunner.test.mjs` asserts the list covers every `*.test.mjs`
 * outside dependencies, build output and dot-directories, so adding a tree
 * without adding it here fails.
 */
export const UNIT_TEST_ROOTS = Object.freeze(['src', 'server']);

/** Discover repository unit tests in stable path order. */
export function discoverUnitTestFiles(root = process.cwd()) {
  const files = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.mjs'))
    .map((entry) => entry.name);
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.isFile() && entry.name.endsWith('.test.mjs')) {
        files.push(path.relative(root, absolute).split(path.sep).join('/'));
      }
    }
  };
  for (const testRoot of UNIT_TEST_ROOTS) visit(path.join(root, testRoot));
  return files.sort();
}

/** Partition ordinary parallel tests from the two GC-bracketed probes. */
export function buildUnitTestPlan(files) {
  const known = new Set(files);
  const missingAllocationTests = ALLOCATION_TEST_FILES.filter((file) => !known.has(file));
  if (missingAllocationTests.length) {
    throw new Error(`Missing allocation microbenchmarks: ${missingAllocationTests.join(', ')}`);
  }
  const allocationSet = new Set(ALLOCATION_TEST_FILES);
  return {
    parallel: files.filter((file) => !allocationSet.has(file)).sort(),
    serializedAllocations: [...ALLOCATION_TEST_FILES],
  };
}

/** Build the isolated Node invocation for one GC-bracketed allocation probe. */
export function allocationTestArgs(file) {
  if (!ALLOCATION_TEST_FILES.includes(file)) {
    throw new Error(`Not an allocation microbenchmark: ${file}`);
  }
  return ['--expose-gc', '--test', '--test-concurrency=1', file];
}

/** Node flags every unit-test process receives. */
export const UNIT_TEST_NODE_FLAGS = Object.freeze([
  // Single-file components compile on import.
  '--import=./build/registerVue.js',
]);

function runTests(args, env = process.env) {
  const result = spawnSync(process.execPath, [...UNIT_TEST_NODE_FLAGS, ...args], {
    cwd: process.cwd(),
    stdio: 'inherit',
    env,
  });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

const serialGroups = [
  { optIn: 'GEV_BLENDER_TESTS', files: [
    'src/aircraftViewsUnknownSubject.test.mjs',
    'src/tooling/blenderCamera.test.mjs',
  ] },
  { optIn: 'GEV_LIVE_ENDPOINT_TESTS', files: [
    'server/ocean/globalCurrents.test.mjs',
    'server/ocean/hycomCurrents.test.mjs',
  ] },
  { files: [
    'src/devCctv.test.mjs',
    'src/devFreshDotenv.test.mjs',
    'src/toolProjectRoot.test.mjs',
  ] },
];

export function runUnitTests({
  complete = false,
  files = discoverUnitTestFiles(),
  run = runTests,
} = {}) {
  if (complete) assertCalibratedAllocationRuntime();
  const plan = buildUnitTestPlan(files);
  // A single argv with every test exceeds Windows' 32,767-character limit.
  const windows = process.platform === 'win32';
  const batchSize = windows ? 150 : Math.max(plan.parallel.length, 1);
  let status = 0;
  const env = { ...process.env };
  // Keep running the remaining batches but report the first failure.
  function execute(args, optIn) {
    const result = run(args, optIn ? { ...env, [optIn]: '1' } : env);
    if (status === 0) status = result;
  }
  if (complete) {
    const serial = new Set(serialGroups.flatMap((group) => group.files));
    const missing = [...serial].filter((file) => !plan.parallel.includes(file));
    if (missing.length) throw new Error('Missing serial tests: ' + missing.join(', '));
    const perf = plan.parallel.filter((file) => file.endsWith('.perf.test.mjs'));
    // With no file arguments Node would discover and run the entire suite.
    if (!perf.length) throw new Error('Missing performance tests');
    plan.parallel = plan.parallel.filter((file) => !serial.has(file) && !perf.includes(file));
    for (const key of ['GEV_PERF_BUDGETS', 'GEV_BLENDER_TESTS', 'GEV_LIVE_ENDPOINT_TESTS']) {
      delete env[key];
    }
    const flags = ['--test', '--test-concurrency=1'];
    const heap = windows ? ['--max-semi-space-size=64'] : [];
    execute([...heap, ...flags, ...perf], 'GEV_PERF_BUDGETS');
    for (const group of serialGroups) execute([...flags, ...group.files], group.optIn);
  }
  for (let i = 0; i < plan.parallel.length; i += batchSize) {
    execute([
      '--test',
      ...(windows ? ['--test-concurrency=4'] : []),
      ...plan.parallel.slice(i, i + batchSize),
    ]);
  }
  if (!complete && status !== 0) return status;

  // The GC-bracketed budgets are calibrated on every supported Node major.
  // Unsupported runtimes may still run ordinary tests, so uncalibrated runtimes skip the
  // probes with a warning. Set GEV_REQUIRE_ALLOCATION_GATE=1 (pinned CI /
  // release batteries) to make an uncalibrated runtime a hard failure.
  if (!isCalibratedAllocationRuntime()) {
    if (process.env.GEV_REQUIRE_ALLOCATION_GATE === '1') {
      assertCalibratedAllocationRuntime();
    }
    console.warn(
      `[unit] SKIPPED ${ALLOCATION_TEST_FILES.length} allocation microbenchmarks: `
      + `budgets are calibrated for Node 24 and 26, running ${process.versions.node}. `
      + 'Run under Node 24 or 26 (or set GEV_REQUIRE_ALLOCATION_GATE=1 to fail instead).',
    );
    return 0;
  }
  for (const file of plan.serializedAllocations) {
    execute(allocationTestArgs(file));
  }
  return status;
}

// Node resolves module URLs through junctions. argv[1] may use the alias.
if (import.meta.main) process.exitCode = runUnitTests({ complete: process.argv.includes('--complete') });
