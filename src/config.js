import { readFile } from 'node:fs/promises';
import { ConfigurationError } from './errors.js';
import { validateProjectId } from './security.js';

export async function loadProjectsConfig(configPath) {
  let parsed;
  try {
    parsed = JSON.parse(await readFile(configPath, 'utf8'));
  } catch (error) {
    throw new ConfigurationError(`Unable to load ${configPath}: ${error.message}`, { cause: error });
  }

  if (!parsed?.projects || typeof parsed.projects !== 'object' || Array.isArray(parsed.projects)) {
    throw new ConfigurationError('projects.json must contain a "projects" object.');
  }
  for (const [key, project] of Object.entries(parsed.projects)) {
    if (!project || typeof project !== 'object') {
      throw new ConfigurationError(`Project "${key}" must be an object.`);
    }
    validateProjectId(project.projectId);
    if (typeof project.gitToken !== 'string' || project.gitToken.trim() === '') {
      throw new ConfigurationError(`Project "${key}" requires a non-empty gitToken.`);
    }
  }
  return parsed;
}
