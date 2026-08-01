import crypto from 'node:crypto';
import { readFile, rename, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { RemoteChangedError } from './errors.js';
import { runGit } from './git-runner.js';
import {
  resolveExistingProjectFile,
  resolveWritableProjectFile,
  validateExtension,
  validateProjectId,
} from './security.js';

export class OverleafGitClient {
  constructor(projectId, gitToken, options = {}) {
    this.projectId = validateProjectId(projectId);
    this.gitToken = gitToken;
    this.repoPath = options.repoPath || path.join(os.tmpdir(), `overleaf-${projectId}`);
    this.gitUrl = options.gitUrl || `https://git.overleaf.com/${projectId}`;
    this._runGit = options.runGit || runGit;
    this._readState = new Map();
    this._textPatterns = ['*.tex', '*.bib', '*.bst', '*.cls', '*.sty', '*.bbl', '*.cfg'];
  }

  _git(args, options = {}) {
    return this._runGit(args, {
      cwd: options.cwd ?? this.repoPath,
      token: this.gitToken,
      maxBuffer: options.maxBuffer,
    });
  }

  _hash(content) {
    return crypto.createHash('sha256').update(content).digest('hex');
  }

  async _repoExists() {
    try {
      if (!(await stat(path.join(this.repoPath, '.git'))).isDirectory()) return false;
      const { stdout } = await this._git(['rev-parse', '--is-inside-work-tree']);
      return stdout.trim() === 'true';
    } catch (error) {
      if (error.code === 'ENOENT' || error.code?.startsWith('GIT_')) return false;
      throw error;
    }
  }

  async _setupSparseCheckout() {
    await this._git(['sparse-checkout', 'init', '--no-cone']);
    await this._git(['sparse-checkout', 'set', '--no-cone', ...this._textPatterns]);
  }

  async _clone() {
    try {
      await stat(this.repoPath);
      const preservedPath = `${this.repoPath}.invalid-${Date.now()}`;
      await rename(this.repoPath, preservedPath);
      console.error(`Preserved an incomplete worktree at ${preservedPath}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await this._git(['clone', '--no-checkout', this.gitUrl, this.repoPath], { cwd: path.dirname(this.repoPath) });
    await this._setupSparseCheckout();
    const result = await this._git(['checkout']);
    return result.stdout;
  }

  async _ensureRepo() {
    if (!(await this._repoExists())) await this._clone();
    await this._git(['remote', 'set-url', 'origin', this.gitUrl]);
  }

  async _head() {
    return (await this._git(['rev-parse', 'HEAD'])).stdout.trim();
  }

  async cloneOrPull() {
    if (!(await this._repoExists())) return this._clone();
    await this._git(['remote', 'set-url', 'origin', this.gitUrl]);
    const result = await this._git(['pull', '--ff-only']);
    return result.stdout;
  }

  async listFiles(extension = '') {
    await this.cloneOrPull();
    const checked = validateExtension(extension);
    const patterns = checked ? [`*${checked}`] : this._textPatterns;
    const { stdout } = await this._git(['ls-files', '--', ...patterns]);
    return stdout.split('\n').filter(Boolean);
  }

  async listAllTextFiles() {
    return this.listFiles('');
  }

  async _readCurrent(filePath) {
    const fullPath = await resolveExistingProjectFile(this.repoPath, filePath);
    const content = await readFile(fullPath, 'utf8');
    return { content, hash: this._hash(content), head: await this._head() };
  }

  async readFile(filePath) {
    await this.cloneOrPull();
    const current = await this._readCurrent(filePath);
    const previous = this._readState.get(filePath);
    this._readState.set(filePath, current);
    return { ...current, previous, changed: !previous || previous.hash !== current.hash, isFirstRead: !previous };
  }

  async readFileSmart(filePath) {
    const result = await this.readFile(filePath);
    if (result.isFirstRead) return `[Full content - first read]\n${result.content}`;
    if (!result.changed) return '[No changes since last read]';
    if (result.previous.head !== result.head) {
      try {
        const { stdout } = await this._git(['diff', `${result.previous.head}..${result.head}`, '--', filePath]);
        if (stdout.trim()) return `[Changed - diff follows]\n${stdout}`;
      } catch {
        // A rewritten history or unavailable prior commit falls back to full content.
      }
    }
    return `[Changed - full content]\n${result.content}`;
  }

  async readFileFull(filePath) {
    await this.cloneOrPull();
    const current = await this._readCurrent(filePath);
    this._readState.set(filePath, current);
    return current.content;
  }

  _sections(content) {
    const sections = [];
    const regex = /\\(?:section|subsection|subsubsection)\{([^}]+)\}/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
      sections.push({ title: match[1], type: match[0].split('{')[0].slice(1), index: match.index });
    }
    return sections;
  }

  async getSections(filePath) {
    return this._sections(await this.readFileFull(filePath));
  }

  async getSectionContent(filePath, sectionTitle) {
    const content = await this.readFileFull(filePath);
    const sections = this._sections(content);
    const index = sections.findIndex((section) => section.title === sectionTitle);
    if (index === -1) throw new Error(`Section "${sectionTitle}" not found`);
    return content.slice(sections[index].index, sections[index + 1]?.index ?? content.length);
  }

  async writeFile(filePath, content) {
    await this._ensureRepo();
    const fullPath = await resolveWritableProjectFile(this.repoPath, filePath);
    await writeFile(fullPath, content, 'utf8');
    this._readState.set(filePath, { content, hash: this._hash(content), head: await this._head() });
    return `File written: ${filePath}`;
  }

  async patchFile(filePath, oldText, newText) {
    await this._ensureRepo();
    const fullPath = await resolveExistingProjectFile(this.repoPath, filePath);
    const content = await readFile(fullPath, 'utf8');
    const occurrences = oldText === '' ? 0 : content.split(oldText).length - 1;
    if (occurrences === 0) throw new Error(`Text to replace not found in ${filePath}`);
    if (occurrences > 1) throw new Error(`Found ${occurrences} occurrences in ${filePath}; include more surrounding context.`);
    const updated = content.replace(oldText, newText);
    await writeFile(fullPath, updated, 'utf8');
    this._readState.set(filePath, { content: updated, hash: this._hash(updated), head: await this._head() });
    return `Patched ${filePath}: replaced 1 occurrence (${oldText.length} chars → ${newText.length} chars)`;
  }

  async commitAndPush(message = 'Update from Overleaf Git MCP') {
    await this._ensureRepo();
    await this._git(['fetch', 'origin']);
    const { stdout: status } = await this._git(['status', '--porcelain']);
    const { stdout: upstream } = await this._git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}']);
    const { stdout: behindText } = await this._git(['rev-list', '--count', `HEAD..${upstream.trim()}`]);
    const behind = Number.parseInt(behindText.trim(), 10);

    if (status.trim() && behind > 0) {
      throw new RemoteChangedError('Overleaf changed after the local edit. Read the latest project, reapply the edit, and push again. Local changes were preserved.');
    }
    if (!status.trim()) {
      if (behind > 0) await this._git(['merge', '--ff-only', upstream.trim()]);
      return 'No local changes to commit.';
    }

    const { stdout: diffStat } = await this._git(['diff', '--stat']);
    await this._git(['add', '-A']);
    const { stdout: commitOutput } = await this._git(['commit', '-m', message]);
    const { stdout: pushOutput } = await this._git(['push', 'origin', 'HEAD']);
    return `${diffStat}\n${commitOutput}\n${pushOutput}`.trim();
  }

  async getDiffStat() {
    await this._ensureRepo();
    const [{ stdout: diff }, { stdout: status }] = await Promise.all([
      this._git(['diff', '--stat']),
      this._git(['status', '--porcelain']),
    ]);
    return { staged: diff.trim(), untracked: status.trim() };
  }
}

export function createProjectRegistry(projectsConfig, options = {}) {
  const clients = new Map();
  return function getProject(projectName = 'default') {
    const project = projectsConfig.projects[projectName];
    if (!project) throw new Error(`Project "${projectName}" not found in configuration`);
    if (!clients.has(projectName)) {
      clients.set(projectName, new OverleafGitClient(project.projectId, project.gitToken, options));
    }
    return clients.get(projectName);
  };
}
