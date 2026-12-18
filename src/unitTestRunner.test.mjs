import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOCATION_TEST_FILES,
  UNIT_TEST_ROOTS,
  allocationTestArgs,
  assertCalibratedAllocationRuntime,
  buildUnitTestPlan,
  discoverUnitTestFiles,
  isCalibratedAllocationRuntime,
  runUnitTests,
} from '../scripts/run-unit-tests.mjs';

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));

/** Every `*.test.mjs` a contributor could add, found without consulting the runner. */
function testFilesOnDisk(root) {
  // Build outputs and dependencies are not places a contributor writes a test,
  // and walking them would be slow enough to matter. Everything else counts.
  const skip = new Set(['node_modules', 'dist', 'build', 'public']);
  const found = [];
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || skip.has(entry.name)) continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.isFile() && entry.name.endsWith('.test.mjs')) {
        found.push(path.relative(root, absolute).split(path.sep).join('/'));
      }
    }
  };
  visit(root);
  return found.sort();
}

test('unit runner serializes only GC-bracketed allocation microbenchmarks', () => {
  const ordinary = [
    'src/data/manager.test.mjs',
    'src/data/radio.test.mjs',
    'src/unitTestRunner.test.mjs',
  ];
  const plan = buildUnitTestPlan([
    ordinary[1],
    ALLOCATION_TEST_FILES[1],
    ordinary[0],
    ALLOCATION_TEST_FILES[0],
    ordinary[2],
  ]);

  assert.deepEqual(plan.parallel, ordinary);
  assert.deepEqual(plan.serializedAllocations, ALLOCATION_TEST_FILES);
  assert.equal(plan.parallel.some((file) => ALLOCATION_TEST_FILES.includes(file)), false);
  for (const file of ALLOCATION_TEST_FILES) {
    assert.deepEqual(allocationTestArgs(file), [
      '--expose-gc', '--test', '--test-concurrency=1', file,
    ]);
  }
  assert.throws(
    () => allocationTestArgs('src/data/radio.test.mjs'),
    /Not an allocation microbenchmark/,
  );
});

test('the runner discovers every test file in the repository', () => {
  // CI's unit-test job runs `npm test`, which runs exactly what this function
  // returns. A `*.test.mjs` outside the searched roots therefore never runs
  // there, while still reading — in review and to its author — like covered
  // code. Compare the two sets rather than their sizes, so the failure names the
  // files instead of only disagreeing about a count. The final equality also
  // catches the reverse: files the runner finds that this walk skips.
  const discovered = discoverUnitTestFiles(repositoryRoot);
  const onDisk = testFilesOnDisk(repositoryRoot);
  const undiscovered = onDisk.filter((file) => !discovered.includes(file));
  assert.deepEqual(
    undiscovered,
    [],
    `test files the runner never executes: ${undiscovered.join(', ')}`,
  );
  assert.deepEqual(discovered, onDisk);
  for (const file of discovered) {
    assert.ok(
      !file.includes('/') || UNIT_TEST_ROOTS.some((root) => file.startsWith(`${root}/`)),
      `${file} should be at the repository root or under one of ${UNIT_TEST_ROOTS.join(', ')}`,
    );
  }
});

test('allocation runtime calibration covers both supported Node majors', () => {
  assert.equal(assertCalibratedAllocationRuntime('24.19.0'), '24.19.0');
  assert.throws(
    () => assertCalibratedAllocationRuntime('22.23.1'),
    /calibrated Node 24 or 26/,
  );
  assert.equal(assertCalibratedAllocationRuntime('26.0.0'), '26.0.0');
  assert.equal(isCalibratedAllocationRuntime('24.19.0'), true);
  assert.equal(isCalibratedAllocationRuntime('22.23.1'), false);
  assert.equal(isCalibratedAllocationRuntime('26.3.0'), true);
});

test('npm test calibrates both supported engines while retaining off-range warnings', () => {
  // package.json wiring: `npm test` must invoke this runner, and the engines
  // range it advertises must not be narrower than what the runner tolerates.
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.scripts.test, 'node scripts/run-unit-tests.mjs');
  const enginesNode = String(pkg.engines?.node || '');
  assert.ok(enginesNode, 'engines.node must be declared');
  // Unsupported runtimes only skip probes without the explicit opt-in hard gate.
  // Node 26 is calibrated and runs those probes with the same budgets.
  const runner = readFileSync(new URL('../scripts/run-unit-tests.mjs', import.meta.url), 'utf8');
  assert.match(runner, /GEV_REQUIRE_ALLOCATION_GATE/);
  assert.match(runner, /SKIPPED .*allocation microbenchmarks/);
});

test('complete runs isolate opt-ins, run each file once and preserve the first failure', () => {
  if (!isCalibratedAllocationRuntime()) return;
  const files = discoverUnitTestFiles(repositoryRoot);
  const calls = [];
  const status = runUnitTests({
    complete: true, files,
    run(args, env) {
      const batch = args.filter((arg) => arg.endsWith('.test.mjs'));
      assert.ok(batch.length);
      for (const file of batch) {
        const blender = /\/(aircraftViewsUnknownSubject|blenderCamera)\.test\.mjs$/.test(file);
        const live = /\/ocean\/(global|hycom)Currents\.test\.mjs$/.test(file);
        assert.equal(env.GEV_BLENDER_TESTS, blender ? '1' : undefined, file);
        assert.equal(env.GEV_LIVE_ENDPOINT_TESTS, live ? '1' : undefined, file);
        assert.equal(env.GEV_PERF_BUDGETS, file.endsWith('.perf.test.mjs') ? '1' : undefined, file);
      }
      calls.push(batch);
      return calls.length === 1 ? 7 : 2;
    },
  });
  assert.equal(status, 7);
  assert.deepEqual(calls.flat().sort(), files);
});

test('complete runs reject missing serial files and empty benchmark groups before spawning', () => {
  if (!isCalibratedAllocationRuntime()) return;
  const files = discoverUnitTestFiles(repositoryRoot);
  const run = () => assert.fail('unexpected subprocess');
  const without = (suffix) => runUnitTests({
    complete: true, run, files: files.filter((file) => !file.endsWith(suffix)),
  });
  assert.throws(() => without('/blenderCamera.test.mjs'), /Missing serial tests.*blenderCamera/);
  assert.throws(() => without('.perf.test.mjs'), /Missing performance tests/);
});

test('invoking the runner through a directory alias never silently skips the suite', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'gev-runner-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of UNIT_TEST_ROOTS) mkdirSync(path.join(root, dir));
  const alias = path.join(root, 'alias');
  symlinkSync(path.join(repositoryRoot, 'scripts'), alias, process.platform === 'win32' ? 'junction' : 'dir');
  // An empty workspace must fail discovery even when argv uses a junction.
  const result = spawnSync(process.execPath, [path.join(alias, 'run-unit-tests.mjs')], {
    cwd: root, encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Missing allocation microbenchmarks/);
});
