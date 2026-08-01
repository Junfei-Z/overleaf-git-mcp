import { lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { PathSecurityError } from './errors.js';

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}

export function resolveProjectPath(repoPath, requestedPath) {
  if (typeof requestedPath !== 'string' || requestedPath.trim() === '') {
    throw new PathSecurityError('A non-empty project-relative file path is required.');
  }
  if (requestedPath.includes('\0')) {
    throw new PathSecurityError('File paths cannot contain null bytes.');
  }

  const root = path.resolve(repoPath);
  const candidate = path.resolve(root, requestedPath);
  if (!isInside(root, candidate)) {
    throw new PathSecurityError(`Path must remain inside the project worktree: ${requestedPath}`);
  }
  return candidate;
}

export async function resolveExistingProjectFile(repoPath, requestedPath) {
  const root = await realpath(repoPath);
  const candidate = resolveProjectPath(root, requestedPath);
  const resolved = await realpath(candidate);
  if (!isInside(root, resolved)) {
    throw new PathSecurityError(`Resolved path leaves the project worktree: ${requestedPath}`);
  }
  const entry = await lstat(resolved);
  if (!entry.isFile()) {
    throw new PathSecurityError(`Path is not a regular project file: ${requestedPath}`);
  }
  return resolved;
}

export async function resolveWritableProjectFile(repoPath, requestedPath) {
  const root = await realpath(repoPath);
  const candidate = resolveProjectPath(root, requestedPath);
  const parent = await realpath(path.dirname(candidate));
  if (parent !== root && !isInside(root, parent)) {
    throw new PathSecurityError(`Parent directory leaves the project worktree: ${requestedPath}`);
  }

  try {
    const entry = await lstat(candidate);
    if (entry.isSymbolicLink() || !entry.isFile()) {
      throw new PathSecurityError(`Refusing to write a symlink or non-file: ${requestedPath}`);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return candidate;
}

export function validateProjectId(projectId) {
  if (typeof projectId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(projectId)) {
    throw new PathSecurityError('Overleaf project IDs may contain only letters, numbers, underscores, and hyphens.');
  }
  return projectId;
}

export function validateExtension(extension) {
  if (extension === '') return '';
  if (typeof extension !== 'string' || !/^\.[A-Za-z0-9]+$/.test(extension)) {
    throw new PathSecurityError('File extension filters must look like ".tex" or ".bib".');
  }
  return extension;
}
