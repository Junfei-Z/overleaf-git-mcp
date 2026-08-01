import assert from 'node:assert/strict';
import { mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  resolveExistingProjectFile,
  resolveProjectPath,
  resolveWritableProjectFile,
  validateExtension,
  validateProjectId,
} from '../src/security.js';

test('resolveProjectPath rejects traversal and absolute paths', () => {
  const root = path.join(os.tmpdir(), 'safe-project');
  assert.throws(() => resolveProjectPath(root, '../secret.tex'), { code: 'PATH_OUTSIDE_PROJECT' });
  assert.throws(() => resolveProjectPath(root, path.join(os.tmpdir(), 'secret.tex')), { code: 'PATH_OUTSIDE_PROJECT' });
  assert.equal(resolveProjectPath(root, 'sections/method.tex'), path.join(root, 'sections/method.tex'));
});

test('real path checks reject symlinks that leave the worktree', async () => {
  const base = await mkdtemp(path.join(os.tmpdir(), 'overleaf-security-'));
  const root = path.join(base, 'repo');
  const outside = path.join(base, 'outside.tex');
  await mkdir(root);
  await writeFile(outside, 'secret');
  await symlink(outside, path.join(root, 'linked.tex'));

  await assert.rejects(resolveExistingProjectFile(root, 'linked.tex'), { code: 'PATH_OUTSIDE_PROJECT' });
  await assert.rejects(resolveWritableProjectFile(root, 'linked.tex'), { code: 'PATH_OUTSIDE_PROJECT' });
});

test('project IDs and extension filters accept only constrained values', () => {
  assert.equal(validateProjectId('abc-123_X'), 'abc-123_X');
  assert.throws(() => validateProjectId('abc/../../tmp'), { code: 'PATH_OUTSIDE_PROJECT' });
  assert.equal(validateExtension('.tex'), '.tex');
  assert.equal(validateExtension(''), '');
  assert.throws(() => validateExtension('.tex; touch owned'), { code: 'PATH_OUTSIDE_PROJECT' });
});
