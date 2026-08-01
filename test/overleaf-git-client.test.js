import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createProjectRegistry, OverleafGitClient } from '../src/overleaf-git-client.js';

function fakeGit(args) {
  if (args[0] === 'rev-parse') {
    if (args.includes('--is-inside-work-tree')) return Promise.resolve({ stdout: 'true\n', stderr: '' });
    return Promise.resolve({ stdout: args.includes('@{upstream}') ? 'origin/main\n' : 'abc123\n', stderr: '' });
  }
  if (args[0] === 'rev-list') return Promise.resolve({ stdout: '0\n', stderr: '' });
  return Promise.resolve({ stdout: '', stderr: '' });
}

async function fixtureClient() {
  const repoPath = await mkdtemp(path.join(os.tmpdir(), 'overleaf-client-'));
  await mkdir(path.join(repoPath, '.git'));
  await writeFile(path.join(repoPath, 'main.tex'), '\\section{Intro}\nHello');
  return new OverleafGitClient('project-1', 'secret', { repoPath, runGit: fakeGit });
}

test('project registry preserves client and smart-read state across calls', async () => {
  const repoPath = await mkdtemp(path.join(os.tmpdir(), 'overleaf-registry-'));
  await mkdir(path.join(repoPath, '.git'));
  await writeFile(path.join(repoPath, 'main.tex'), 'Hello');
  const getProject = createProjectRegistry({
    projects: { default: { projectId: 'project-1', gitToken: 'secret' } },
  }, { repoPath, runGit: fakeGit });
  assert.equal(getProject(), getProject());
  assert.match(await getProject().readFileSmart('main.tex'), /first read/);
  assert.equal(await getProject().readFileSmart('main.tex'), '[No changes since last read]');
});

test('write and patch reject paths outside the project', async () => {
  const client = await fixtureClient();
  await assert.rejects(client.writeFile('../outside.tex', 'owned'), { code: 'PATH_OUTSIDE_PROJECT' });
  await assert.rejects(client.patchFile('../outside.tex', 'a', 'b'), { code: 'PATH_OUTSIDE_PROJECT' });
});

test('patch requires one exact occurrence and updates the file', async () => {
  const client = await fixtureClient();
  await client.patchFile('main.tex', 'Hello', 'Hello world');
  assert.equal(await readFile(path.join(client.repoPath, 'main.tex'), 'utf8'), '\\section{Intro}\nHello world');
  await assert.rejects(client.patchFile('main.tex', 'missing', 'x'), /not found/);
});

test('section parsing remains compatible', async () => {
  const client = await fixtureClient();
  assert.deepEqual(await client.getSections('main.tex'), [{ title: 'Intro', type: 'section', index: 0 }]);
  assert.equal(await client.getSectionContent('main.tex', 'Intro'), '\\section{Intro}\nHello');
});

test('push preserves local edits when the remote has advanced', async () => {
  const repoPath = await mkdtemp(path.join(os.tmpdir(), 'overleaf-remote-change-'));
  await mkdir(path.join(repoPath, '.git'));
  const commands = [];
  const runGit = async (args) => {
    commands.push(args);
    if (args.includes('--is-inside-work-tree')) return { stdout: 'true\n', stderr: '' };
    if (args[0] === 'status') return { stdout: ' M main.tex\n', stderr: '' };
    if (args[0] === 'rev-parse') return { stdout: 'origin/main\n', stderr: '' };
    if (args[0] === 'rev-list') return { stdout: '1\n', stderr: '' };
    return { stdout: '', stderr: '' };
  };
  const client = new OverleafGitClient('project-1', 'secret', { repoPath, runGit });
  await assert.rejects(client.commitAndPush('safe message'), { code: 'REMOTE_CHANGED' });
  assert.equal(commands.some((args) => args[0] === 'commit'), false);
  assert.equal(commands.some((args) => args[0] === 'push'), false);
});
