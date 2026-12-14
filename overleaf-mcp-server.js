#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { spawn } from 'child_process';
import { readFile, writeFile as fsWriteFile, unlink, stat } from 'fs/promises';
import { promisify } from 'util';
import { exec as execCallback, execFile as execFileCallback } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import os from 'os';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const execRaw = promisify(execCallback);
const execFile = promisify(execFileCallback);

// The git helpers below use POSIX shell syntax (`test -d`, `cd dir && ...`).
// On Windows the default shell is cmd.exe, where `test` does not exist and
// `cd` cannot switch drives, so run them through Git Bash instead.
// Override with OVERLEAF_MCP_SHELL if Git is installed elsewhere.
const WINDOWS_SHELL =
  process.env.OVERLEAF_MCP_SHELL || 'C:\\Program Files\\Git\\bin\\bash.exe';
const exec = (command, options = {}) =>
  execRaw(
    command,
    process.platform === 'win32' ? { shell: WINDOWS_SHELL, ...options } : options
  );

// Load projects configuration. It is re-read on every tool call, so edits to
// projects.json (e.g. adding a project) take effect without a restart.
const configPath = path.join(__dirname, 'projects.json');
async function loadProjectsConfig() {
  const config = JSON.parse(await readFile(configPath, 'utf-8'));
  if (!config || typeof config.projects !== 'object' || config.projects === null) {
    throw new Error('projects.json must contain a "projects" object');
  }
  return config;
}

let projectsConfig;
try {
  projectsConfig = await loadProjectsConfig();
} catch (error) {
  console.error('Error loading projects.json:', error.message);
  console.error('Please create projects.json from projects.example.json');
  process.exit(1);
}

// Labels on the conflict markers written when unpushed local edits overlap
// with changes made on Overleaf
const LOCAL_LABEL = 'unpushed local edits';
const REMOTE_LABEL = 'Overleaf';
const CONFLICT_MARKER = new RegExp(
  `^(<<<<<<< ${LOCAL_LABEL}|>>>>>>> ${REMOTE_LABEL})\\r?$`,
  'm'
);

// The useful part of a failed git command's output
function gitErrorText(error) {
  return String(error.stderr || error.message || error).trim();
}

// Git operations helper
class OverleafGitClient {
  constructor(projectId, gitToken) {
    this.projectId = projectId;
    this.gitToken = gitToken;
    this.repoPath = path.join(os.tmpdir(), `overleaf-${projectId}`);
    this.gitUrl = `https://git.overleaf.com/${projectId}`;
    this._lastPull = 0;
    this._lastRead = new Map(); // filePath -> content the MCP client last saw (smart diff baseline)
    this._notices = []; // sync messages waiting to be shown to the client
    // Only sync these file types (skip images, PDFs, etc.)
    this._textPatterns = ['*.tex', '*.bib', '*.bst', '*.cls', '*.sty', '*.bbl', '*.cfg'];
  }

  // Configure sparse checkout to only pull text files
  async _setupSparseCheckout() {
    const patterns = this._textPatterns.join('\n');
    await exec(`cd "${this.repoPath}" && git sparse-checkout init --cone`);
    await exec(`cd "${this.repoPath}" && git sparse-checkout set --no-cone ${this._textPatterns.join(' ')}`);
  }

  // Run git inside the local clone, without a shell (no quoting pitfalls)
  async _git(args, options = {}) {
    const { stdout } = await execFile('git', args, {
      cwd: this.repoPath,
      maxBuffer: 64 * 1024 * 1024,
      ...options,
    });
    return stdout;
  }

  async _repoExists() {
    try {
      return (await stat(path.join(this.repoPath, '.git'))).isDirectory();
    } catch {
      return false;
    }
  }

  // Messages produced while syncing (merges, conflicts); the tool handler
  // appends them to the next response and clears them.
  takeNotices() {
    const notices = this._notices;
    this._notices = [];
    return notices;
  }

  // First-time setup: clone with no-checkout, then set up sparse checkout.
  // core.autocrlf=false keeps the working copy byte-identical to Overleaf (LF),
  // so multi-line patch_file matches also work on Windows.
  async _clone() {
    await exec(
      `git clone --no-checkout -c core.autocrlf=false https://git:${this.gitToken}@git.overleaf.com/${this.projectId} "${this.repoPath}"`
    );
    await this._setupSparseCheckout();
    await exec(`cd "${this.repoPath}" && git checkout`);
  }

  // Content of `rel` at `rev` as it would appear in the working copy, or null
  // if the file does not exist there.
  async _show(rev, rel) {
    try {
      return await this._git(['cat-file', '--filters', `${rev}:${rel}`], { encoding: 'buffer' });
    } catch {
      return null;
    }
  }

  // Three-way merge of one file's contents. Returns { merged, conflicts }, or
  // null if it cannot be merged as text (e.g. binary).
  async _mergeFile(ours, base, theirs) {
    const id = crypto.randomUUID();
    const tmp = name => path.join(os.tmpdir(), `overleaf-mcp-merge-${id}-${name}.tmp`);
    const files = [tmp('ours'), tmp('base'), tmp('theirs')];
    try {
      await Promise.all([
        fsWriteFile(files[0], ours),
        fsWriteFile(files[1], base),
        fsWriteFile(files[2], theirs),
      ]);
      const args = ['merge-file', '-p',
        '-L', LOCAL_LABEL, '-L', 'common ancestor', '-L', REMOTE_LABEL, ...files];
      try {
        const merged = await this._git(args, { encoding: 'buffer' });
        return { merged, conflicts: 0 };
      } catch (error) {
        // Exit status is the number of conflicts; anything else is a real failure
        if (typeof error.code !== 'number' || error.code < 1 || error.code > 127) return null;
        return { merged: error.stdout, conflicts: error.code };
      }
    } finally {
      await Promise.all(files.map(f => unlink(f).catch(() => {})));
    }
  }

  // Bring the local clone up to date with Overleaf while keeping unpushed
  // local edits. Invariant: local HEAD is always a commit Overleaf already
  // has; local edits live only in the working tree until push_changes.
  async _syncWithRemote() {
    try {
      await this._git(['fetch', 'origin']);
    } catch (error) {
      throw new Error(
        `Could not fetch from Overleaf (local copy left untouched): ${gitErrorText(error)}`
      );
    }

    const head = (await this._git(['rev-parse', 'HEAD'])).trim();
    const upstream = (await this._git(['rev-parse', '@{upstream}'])).trim();
    if (head === upstream) return;

    const isAncestor = async (a, b) => {
      try {
        await this._git(['merge-base', '--is-ancestor', a, b]);
        return true;
      } catch {
        return false;
      }
    };
    if (await isAncestor(upstream, head)) return; // nothing new on Overleaf
    if (!(await isAncestor(head, upstream))) {
      throw new Error(
        `The local copy has commits that Overleaf does not have and has diverged from it. Resolve it manually with git in ${this.repoPath}.`
      );
    }

    // Locally edited (or new) files that Overleaf has changed as well
    const dirty = (await this._git(['status', '--porcelain', '-z', '--untracked-files=all']))
      .split('\0')
      .filter(Boolean)
      .map(entry => entry.slice(3));
    const changedRemotely = new Set(
      (await this._git(['diff', '--name-only', '-z', head, upstream])).split('\0').filter(Boolean)
    );
    const overlapping = dirty.filter(rel => changedRemotely.has(rel));

    // Work out every merge before touching anything, so a file that cannot be
    // merged leaves the local copy exactly as it was.
    const merges = [];
    for (const rel of overlapping) {
      const abs = path.join(this.repoPath, rel);
      const ours = await readFile(abs).catch(() => null);
      const base = await this._show(head, rel);
      const theirs = await this._show(upstream, rel);
      const result =
        ours && base && theirs ? await this._mergeFile(ours, base, theirs) : null;
      if (!result) {
        throw new Error(
          `Cannot sync with Overleaf: "${rel}" has unpushed local edits and was also added, deleted or changed on Overleaf in a way that cannot be merged automatically. Nothing was changed locally. Resolve it manually with git in ${this.repoPath}.`
        );
      }
      merges.push({ rel, abs, ours, ...result });
    }

    if (merges.length) {
      // Set the local versions aside so the fast-forward can proceed
      await this._git(['checkout', head, '--', ...merges.map(m => m.rel)]);
    }
    try {
      await this._git(['merge', '--ff-only', upstream]);
    } catch (error) {
      for (const m of merges) await fsWriteFile(m.abs, m.ours);
      throw new Error(
        `Could not update the local copy from Overleaf (local edits kept): ${gitErrorText(error)}`
      );
    }
    for (const m of merges) {
      await fsWriteFile(m.abs, m.merged);
      this._notices.push(
        m.conflicts
          ? `CONFLICT in ${m.rel}: Overleaf changes overlap with unpushed local edits in ${m.conflicts} place(s). The file now contains conflict markers ("<<<<<<< ${LOCAL_LABEL}" ... "=======" ... ">>>>>>> ${REMOTE_LABEL}"). Read the file, resolve each conflict with patch_file (keep the right text, remove the marker lines), then call push_changes. push_changes refuses to push while markers remain.`
          : `Note: ${m.rel} changed on Overleaf while it had unpushed local edits; both sets of changes were merged automatically without conflicts.`
      );
    }
  }

  // Files with local changes that still contain our conflict markers
  async _filesWithConflictMarkers() {
    const changed = (await this._git(['status', '--porcelain', '-z', '--untracked-files=all']))
      .split('\0')
      .filter(Boolean)
      .map(entry => entry.slice(3));
    const conflicted = [];
    for (const rel of changed) {
      const content = await readFile(path.join(this.repoPath, rel), 'utf-8').catch(() => '');
      if (CONFLICT_MARKER.test(content)) conflicted.push(rel);
    }
    return conflicted;
  }

  // git refuses to commit when no author identity is configured (common on a
  // fresh Windows install). In that case commit under a neutral identity
  // instead of failing; a configured user.name / user.email always wins.
  async _identityArgs() {
    try {
      await this._git(['var', 'GIT_COMMITTER_IDENT']);
      return [];
    } catch {
      return ['-c', 'user.name=Overleaf Git MCP', '-c', 'user.email=overleaf-git-mcp@localhost'];
    }
  }

  // Sync with Overleaf - always hits the network
  async _forcePull() {
    if (await this._repoExists()) {
      await this._syncWithRemote();
    } else {
      await this._clone();
    }
    this._lastPull = Date.now();
  }

  // For write operations: make sure a local clone exists, without syncing
  async _ensureRepo() {
    if (!(await this._repoExists())) {
      await this._forcePull();
    }
  }

  // Read operations: always pull to get latest from Overleaf
  async cloneOrPull() {
    await this._forcePull();
  }

  async listFiles(extension = '') {
    await this.cloneOrPull();
    // If no extension specified, list all text files that were checked out
    const extFilter = extension || '.tex';
    const { stdout } = await exec(
      `cd "${this.repoPath}" && git ls-files -- "*${extFilter}"`
    );
    return stdout
      .split('\n')
      .filter(f => f);
  }

  // List all synced text files (tex + bib + style files)
  async listAllTextFiles() {
    await this.cloneOrPull();
    const patterns = this._textPatterns.map(p => `"${p}"`).join(' ');
    const { stdout } = await exec(
      `cd "${this.repoPath}" && git ls-files -- ${this._textPatterns.join(' ')}`
    );
    return stdout
      .split('\n')
      .filter(f => f);
  }

  // Pull and return the current content WITHOUT touching the smart-diff
  // baseline. Used by helpers that only show the client part of the file
  // (section listing, single-section reads).
  async _readCurrent(filePath) {
    await this.cloneOrPull();
    return readFile(path.join(this.repoPath, filePath), 'utf-8');
  }

  // Unified diff from `previous` (what the client last saw) to the file as it
  // is on disk now. Returns null if no usable diff could be produced.
  async _diffSinceLastRead(filePath, previous) {
    const tmpPath = path.join(
      os.tmpdir(),
      `overleaf-mcp-lastread-${crypto.randomUUID()}.tmp`
    );
    try {
      await fsWriteFile(tmpPath, previous, 'utf-8');
      let stdout;
      try {
        ({ stdout } = await execFile(
          'git',
          ['diff', '--no-index', '--no-color', '--no-ext-diff', '--', tmpPath,
            path.join(this.repoPath, filePath)],
          { maxBuffer: 16 * 1024 * 1024 }
        ));
      } catch (error) {
        // `git diff --no-index` exits with 1 when the files differ
        if (error.code !== 1 || !error.stdout) return null;
        stdout = error.stdout;
      }
      const firstHunk = stdout.search(/^@@/m);
      if (firstHunk < 0) return null;
      return `--- ${filePath} (last read)\n+++ ${filePath} (current)\n${stdout.slice(firstHunk)}`;
    } catch {
      return null;
    } finally {
      await unlink(tmpPath).catch(() => {});
    }
  }

  // Read file with diff: returns only what changed since the client last saw it
  async readFileSmart(filePath) {
    const content = await this._readCurrent(filePath);
    const previous = this._lastRead.get(filePath);
    this._lastRead.set(filePath, content);

    if (previous === undefined) {
      return `[Full content - first read]\n${content}`;
    }

    if (previous === content) {
      return `[No changes since last read]`;
    }

    // Only worth sending the diff if it is smaller than the file itself
    const diff = await this._diffSinceLastRead(filePath, previous);
    if (diff && diff.length < content.length) {
      return `[Changed since last read - diff follows]\n${diff}`;
    }

    return `[Changed - full content]\n${content}`;
  }

  // Read full content (bypass diff, for when full content is explicitly needed)
  async readFileFull(filePath) {
    const content = await this._readCurrent(filePath);
    this._lastRead.set(filePath, content);
    return content;
  }

  async getSections(filePath) {
    const content = await this._readCurrent(filePath);
    const sections = [];
    const sectionRegex = /\\(?:section|subsection|subsubsection)\{([^}]+)\}/g;
    let match;

    while ((match = sectionRegex.exec(content)) !== null) {
      sections.push({
        title: match[1],
        type: match[0].split('{')[0].replace('\\', ''),
        index: match.index
      });
    }

    return sections;
  }

  // Write operations: no pull needed, write directly to local repo
  async writeFile(filePath, content) {
    await this._ensureRepo();
    const fullPath = path.join(this.repoPath, filePath);
    await fsWriteFile(fullPath, content, 'utf-8');
    // The client supplied the whole file, so it is the new smart-diff baseline
    this._lastRead.set(filePath, content);
    return `File written: ${filePath}`;
  }

  // Patch operation: replace specific text in a file without full content transfer
  async patchFile(filePath, oldText, newText) {
    await this._ensureRepo();
    const fullPath = path.join(this.repoPath, filePath);
    const content = await readFile(fullPath, 'utf-8');

    const occurrences = content.split(oldText).length - 1;
    if (occurrences === 0) {
      throw new Error(`Text to replace not found in ${filePath}`);
    }
    if (occurrences > 1) {
      throw new Error(`Found ${occurrences} occurrences of the text in ${filePath}. Please provide a more specific match (include surrounding context).`);
    }

    const newContent = content.replace(oldText, newText);
    await fsWriteFile(fullPath, newContent, 'utf-8');
    // Advance the smart-diff baseline only if the client had already seen the
    // pre-patch file; otherwise the next read must still show what it missed.
    if (this._lastRead.get(filePath) === content) {
      this._lastRead.set(filePath, newContent);
    }
    return `Patched ${filePath}: replaced 1 occurrence (${oldText.length} chars → ${newText.length} chars)`;
  }

  // Push: pull first to avoid conflicts, then commit and push
  async commitAndPush(message = 'Update from Claude Code') {
    // Always sync before push; this merges in anything new on Overleaf
    await this._forcePull();

    // Check if there are changes to commit
    const status = await this._git(['status', '--porcelain']);
    if (!status.trim()) {
      return 'No changes to commit.';
    }

    // Never push a file that still has unresolved conflict markers
    const conflicted = await this._filesWithConflictMarkers();
    if (conflicted.length) {
      throw new Error(
        `Not pushed: unresolved conflict markers in ${conflicted.join(', ')}. Read the file, resolve each "<<<<<<< ${LOCAL_LABEL}" ... ">>>>>>> ${REMOTE_LABEL}" block with patch_file, then call push_changes again.`
      );
    }

    // Show what will be committed
    const diffStat = await this._git(['diff', '--stat']);

    await this._git(['add', '-A']);
    const committed = await this._git([
      ...(await this._identityArgs()),
      'commit',
      '-m',
      message,
    ]);
    try {
      await this._git([
        'push',
        `https://git:${this.gitToken}@git.overleaf.com/${this.projectId}`,
      ]);
    } catch (error) {
      // Undo the commit but keep the edits, so the local copy never gets ahead
      // of Overleaf and the push can simply be retried.
      await this._git(['reset', '--mixed', '--quiet', 'HEAD~1']).catch(() => {});
      throw new Error(
        `Push to Overleaf failed; your edits are still in the local copy (not committed). ${gitErrorText(error)}`
      );
    }
    return `${diffStat}\n${committed}`;
  }

  async getSectionContent(filePath, sectionTitle) {
    const content = await this._readCurrent(filePath);
    const sections = [];
    const sectionRegex = /\\(?:section|subsection|subsubsection)\{([^}]+)\}/g;
    let match;
    while ((match = sectionRegex.exec(content)) !== null) {
      sections.push({
        title: match[1],
        type: match[0].split('{')[0].replace('\\', ''),
        index: match.index
      });
    }

    const targetSection = sections.find(s => s.title === sectionTitle);
    if (!targetSection) {
      throw new Error(`Section "${sectionTitle}" not found`);
    }

    const nextSection = sections.find(s => s.index > targetSection.index);
    const startIdx = targetSection.index;
    const endIdx = nextSection ? nextSection.index : content.length;

    return content.substring(startIdx, endIdx);
  }

  // Get diff stat for status summary
  async getDiffStat() {
    await this._ensureRepo();
    try {
      const { stdout: staged } = await exec(`cd "${this.repoPath}" && git diff --stat`);
      const { stdout: untracked } = await exec(`cd "${this.repoPath}" && git status --porcelain`);
      return { staged: staged.trim(), untracked: untracked.trim() };
    } catch {
      return { staged: '', untracked: '' };
    }
  }
}

// Create MCP server
const server = new Server(
  {
    name: 'overleaf-mcp-server',
    version: '1.1.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// One client per Overleaf project ID, kept for the life of the server
const clients = new Map();

// Helper to get project
function getProject(projectName = 'default') {
  const project = projectsConfig.projects[projectName];
  if (!project) {
    const available = Object.keys(projectsConfig.projects).join(', ') || '(none)';
    throw new Error(
      `Project "${projectName}" not found in configuration. Available: ${available}`
    );
  }
  // Overleaf Git tokens are account-wide, so a top-level "gitToken" is shared
  // by every project; a per-project "gitToken" still takes precedence.
  const gitToken = project.gitToken || projectsConfig.gitToken;
  if (!gitToken) {
    throw new Error(
      `No Git token for project "${projectName}": set a top-level "gitToken" in projects.json, or one on the project`
    );
  }
  // Reuse one client per Overleaf project so its last-read state (used by
  // smart diff) survives across tool calls.
  let client = clients.get(project.projectId);
  if (!client) {
    client = new OverleafGitClient(project.projectId, gitToken);
    clients.set(project.projectId, client);
  }
  client.gitToken = gitToken;
  return client;
}

// List all tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'list_projects',
        description: 'List all configured Overleaf projects',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'list_files',
        description: 'List text files in an Overleaf project (only .tex, .bib, .bst, .cls, .sty files are synced; images and PDFs are skipped)',
        inputSchema: {
          type: 'object',
          properties: {
            projectName: {
              type: 'string',
              description: 'Project identifier (optional, defaults to "default")',
            },
            extension: {
              type: 'string',
              description: 'File extension filter (optional, e.g., ".tex", ".bib"). Leave empty to list all text files.',
            },
          },
        },
      },
      {
        name: 'read_file',
        description: 'Read a file from an Overleaf project. Returns only the diff if the file was read before and has changes. Use mode="full" to force full content.',
        inputSchema: {
          type: 'object',
          properties: {
            filePath: {
              type: 'string',
              description: 'Path to the file',
            },
            projectName: {
              type: 'string',
              description: 'Project identifier (optional)',
            },
            mode: {
              type: 'string',
              enum: ['smart', 'full'],
              description: 'Read mode: "smart" returns diff if previously read (default), "full" always returns complete content',
            },
          },
          required: ['filePath'],
        },
      },
      {
        name: 'get_sections',
        description: 'Get all sections from a LaTeX file',
        inputSchema: {
          type: 'object',
          properties: {
            filePath: {
              type: 'string',
              description: 'Path to the LaTeX file',
            },
            projectName: {
              type: 'string',
              description: 'Project identifier (optional)',
            },
          },
          required: ['filePath'],
        },
      },
      {
        name: 'get_section_content',
        description: 'Get content of a specific section',
        inputSchema: {
          type: 'object',
          properties: {
            filePath: {
              type: 'string',
              description: 'Path to the LaTeX file',
            },
            sectionTitle: {
              type: 'string',
              description: 'Title of the section',
            },
            projectName: {
              type: 'string',
              description: 'Project identifier (optional)',
            },
          },
          required: ['filePath', 'sectionTitle'],
        },
      },
      {
        name: 'write_file',
        description: 'Write content to a file in an Overleaf project (does not auto-push). Does NOT pull from Overleaf first, so use read_file before if you need the latest version.',
        inputSchema: {
          type: 'object',
          properties: {
            filePath: {
              type: 'string',
              description: 'Path to the file',
            },
            content: {
              type: 'string',
              description: 'Complete content to write',
            },
            projectName: {
              type: 'string',
              description: 'Project identifier (optional)',
            },
          },
          required: ['filePath', 'content'],
        },
      },
      {
        name: 'patch_file',
        description: 'Replace specific text in a file without transferring the full content. Much more token-efficient than write_file for small edits. The old_text must match exactly one location in the file.',
        inputSchema: {
          type: 'object',
          properties: {
            filePath: {
              type: 'string',
              description: 'Path to the file',
            },
            oldText: {
              type: 'string',
              description: 'Exact text to find and replace (must be unique in the file)',
            },
            newText: {
              type: 'string',
              description: 'Text to replace it with',
            },
            projectName: {
              type: 'string',
              description: 'Project identifier (optional)',
            },
          },
          required: ['filePath', 'oldText', 'newText'],
        },
      },
      {
        name: 'push_changes',
        description: 'Commit and push all changes to Overleaf. Pulls latest changes first to avoid conflicts.',
        inputSchema: {
          type: 'object',
          properties: {
            message: {
              type: 'string',
              description: 'Commit message',
            },
            projectName: {
              type: 'string',
              description: 'Project identifier (optional)',
            },
          },
        },
      },
      {
        name: 'status_summary',
        description: 'Get a comprehensive project status summary including local changes (git diff stat)',
        inputSchema: {
          type: 'object',
          properties: {
            projectName: {
              type: 'string',
              description: 'Project identifier (optional)',
            },
          },
        },
      },
    ],
  };
});

// Git tokens end up in command lines and remote URLs, so git error text can
// contain them. Never let one reach the MCP client.
function redactTokens(text) {
  const tokens = [
    projectsConfig.gitToken,
    ...Object.values(projectsConfig.projects).map(p => p && p.gitToken),
  ].filter(t => typeof t === 'string' && t.length >= 8);
  return tokens.reduce((out, token) => out.split(token).join('***'), text);
}

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const response = await handleToolCall(request);

  // Tell the client about anything the sync with Overleaf did to local edits
  const notices = [...clients.values()].flatMap(client => client.takeNotices());
  if (notices.length) {
    response.content.push({ type: 'text', text: notices.join('\n\n') });
  }
  if (response.isError) {
    for (const item of response.content) {
      if (item.type === 'text') item.text = redactTokens(item.text);
    }
  }
  return response;
});

async function handleToolCall(request) {
  try {
    const { name, arguments: args = {} } = request.params;

    try {
      projectsConfig = await loadProjectsConfig();
    } catch (error) {
      throw new Error(`Could not load projects.json: ${error.message}`);
    }

    switch (name) {
      case 'list_projects': {
        const projects = Object.entries(projectsConfig.projects).map(([key, project]) => ({
          id: key,
          name: project.name,
          projectId: project.projectId,
        }));
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(projects, null, 2),
            },
          ],
        };
      }

      case 'list_files': {
        const client = getProject(args.projectName);
        const files = await client.listFiles(args.extension || '.tex');
        return {
          content: [
            {
              type: 'text',
              text: files.join('\n'),
            },
          ],
        };
      }

      case 'read_file': {
        const client = getProject(args.projectName);
        const mode = args.mode || 'smart';
        let text;
        if (mode === 'full') {
          text = await client.readFileFull(args.filePath);
        } else {
          text = await client.readFileSmart(args.filePath);
        }
        return {
          content: [
            {
              type: 'text',
              text,
            },
          ],
        };
      }

      case 'get_sections': {
        const client = getProject(args.projectName);
        const sections = await client.getSections(args.filePath);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(sections, null, 2),
            },
          ],
        };
      }

      case 'get_section_content': {
        const client = getProject(args.projectName);
        const content = await client.getSectionContent(args.filePath, args.sectionTitle);
        return {
          content: [
            {
              type: 'text',
              text: content,
            },
          ],
        };
      }

      case 'write_file': {
        const client = getProject(args.projectName);
        const result = await client.writeFile(args.filePath, args.content);
        return {
          content: [
            {
              type: 'text',
              text: result,
            },
          ],
        };
      }

      case 'patch_file': {
        const client = getProject(args.projectName);
        const result = await client.patchFile(args.filePath, args.oldText, args.newText);
        return {
          content: [
            {
              type: 'text',
              text: result,
            },
          ],
        };
      }

      case 'push_changes': {
        const client = getProject(args.projectName);
        const result = await client.commitAndPush(args.message || 'Update from Claude Code');
        return {
          content: [
            {
              type: 'text',
              text: result,
            },
          ],
        };
      }

      case 'status_summary': {
        const client = getProject(args.projectName);
        const files = await client.listAllTextFiles();
        const mainFile = files.find(f => f.includes('main.tex')) || files[0];
        let sections = [];

        if (mainFile) {
          sections = await client.getSections(mainFile);
        }

        const diffStat = await client.getDiffStat();

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                totalFiles: files.length,
                mainFile,
                totalSections: sections.length,
                files: files.slice(0, 10),
                localChanges: diffStat.staged || 'No local changes',
                untrackedFiles: diffStat.untracked || 'None',
              }, null, 2),
            },
          ],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    return {
      content: [
        {
          type: 'text',
          text: `Error: ${error.message}`,
        },
      ],
      isError: true,
    };
  }
}

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Overleaf MCP server v1.1.0 running on stdio');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
