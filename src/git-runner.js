import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GitOperationError } from './errors.js';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const askPassPath = path.resolve(moduleDir, '..', 'scripts', 'git-askpass.sh');

function redact(value, secrets) {
  let result = value || '';
  for (const secret of secrets) {
    if (secret) result = result.split(secret).join('[REDACTED]');
  }
  return result;
}

function classifyGitError(stderr) {
  if (/authentication failed|could not read username|invalid.*credentials|access denied/i.test(stderr)) {
    return 'GIT_AUTHENTICATION_FAILED';
  }
  if (/could not resolve host|failed to connect|connection.*timed out|network is unreachable/i.test(stderr)) {
    return 'GIT_NETWORK_ERROR';
  }
  if (/would be overwritten|merge conflict|not possible to fast-forward|divergent branches/i.test(stderr)) {
    return 'GIT_CONFLICT';
  }
  if (/not a git repository/i.test(stderr)) return 'GIT_REPOSITORY_MISSING';
  return 'GIT_OPERATION_FAILED';
}

export function runGit(args, options = {}) {
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== 'string')) {
    throw new TypeError('Git arguments must be an array of strings.');
  }

  const token = options.token || '';
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: askPassPath,
    OVERLEAF_GIT_USERNAME: 'git',
    OVERLEAF_GIT_TOKEN: token,
    ...(options.env || {}),
  };

  return new Promise((resolve, reject) => {
    const child = spawn('git', args, {
      cwd: options.cwd,
      env,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stdout = [];
    const stderr = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    const maxBuffer = options.maxBuffer || 1024 * 1024;

    child.stdout.on('data', (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes <= maxBuffer) stdout.push(chunk);
      else child.kill();
    });
    child.stderr.on('data', (chunk) => {
      stderrBytes += chunk.length;
      if (stderrBytes <= maxBuffer) stderr.push(chunk);
      else child.kill();
    });
    child.on('error', (error) => {
      reject(new GitOperationError('GIT_PROCESS_FAILED', 'Unable to start Git.', { cause: error }));
    });
    child.on('close', (exitCode, signal) => {
      const output = redact(Buffer.concat(stdout).toString('utf8'), [token]);
      const errorOutput = redact(Buffer.concat(stderr).toString('utf8'), [token]);
      if (stdoutBytes > maxBuffer || stderrBytes > maxBuffer) {
        reject(new GitOperationError('GIT_OUTPUT_LIMIT', `Git output exceeded ${maxBuffer} bytes.`));
      } else if (exitCode !== 0) {
        const code = classifyGitError(errorOutput);
        const detail = errorOutput.trim().split('\n').slice(-3).join('\n');
        reject(new GitOperationError(code, `Git operation failed${detail ? `: ${detail}` : '.'}`, {
          exitCode,
          stderr: errorOutput,
        }));
      } else {
        resolve({ stdout: output, stderr: errorOutput, exitCode, signal });
      }
    });
  });
}
