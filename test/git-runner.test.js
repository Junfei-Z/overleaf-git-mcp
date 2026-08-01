import assert from 'node:assert/strict';
import { access, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runGit } from '../src/git-runner.js';

test('runGit passes arguments literally without shell expansion', async () => {
  const repo = await mkdtemp(path.join(os.tmpdir(), 'overleaf-git-runner-'));
  const sentinel = path.join(repo, 'should-not-exist');
  await runGit(['init'], { cwd: repo });
  await runGit(['config', 'user.name', 'Test User'], { cwd: repo });
  await runGit(['config', 'user.email', 'test@example.com'], { cwd: repo });
  await writeFile(path.join(repo, 'paper.tex'), 'test');
  await runGit(['add', 'paper.tex'], { cwd: repo });
  const message = `literal $(touch ${sentinel}) and \`touch ${sentinel}\``;
  await runGit(['commit', '-m', message], { cwd: repo });
  const { stdout } = await runGit(['log', '-1', '--pretty=%B'], { cwd: repo });
  assert.match(stdout, /literal \$\(touch/);
  await assert.rejects(access(sentinel));
});

test('runGit redacts credentials from errors', async () => {
  const token = 'olp_test_secret_value';
  await assert.rejects(
    runGit(['-c', `alias.leak=!echo ${token} >&2; exit 1`, 'leak'], { token }),
    (error) => {
      assert.doesNotMatch(error.message, new RegExp(token));
      assert.match(error.message, /\[REDACTED\]/);
      return true;
    },
  );
});
