import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { makeFixtureRoot } from './fixtureRoot.mjs';

// Use a directory junction on Windows, which needs no symlink privilege.
test('a fixture root is physical even when the temp root is a symlink', async (t) => {
  // macOS reaches its own temp directory through a symlink and Linux does
  // not, so build one explicitly: without it this check would pass on the
  // Linux runner while every Mac contributor still saw the failure it exists
  // to prevent.
  const scratch = await realpath(
    await mkdtemp(path.join(tmpdir(), 'gev-fixture-root-')),
  );
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const physical = path.join(scratch, 'physical');
  const viaLink = path.join(scratch, 'link');
  await mkdir(physical);
  await symlink(
    physical,
    viaLink,
    process.platform === 'win32' ? 'junction' : 'dir',
  );

  const key = process.platform === 'win32' ? 'TEMP' : 'TMPDIR';
  const before = process.env[key];
  process.env[key] = viaLink;
  t.after(() => {
    if (before === undefined) delete process.env[key];
    else process.env[key] = before;
  });
  // Fail rather than pass vacuously: if the temp root is not the symlink,
  // the condition under test was never set up.
  assert.equal(
    tmpdir(),
    viaLink,
    'the symlinked temp root was not in force, so nothing was exercised',
  );

  const root = await makeFixtureRoot('gev-fixture-case-');
  assert.equal(
    root,
    await realpath(root),
    'the fixture root still contains a symlink',
  );
  assert.ok(
    root.startsWith(`${physical}${path.sep}`),
    `${root} is not under the physical temp root ${physical}`,
  );
});
