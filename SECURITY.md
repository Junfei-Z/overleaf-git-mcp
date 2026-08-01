# Security Policy

## Supported versions

Security fixes are provided for the latest released minor version.

| Version | Supported |
| --- | --- |
| 1.2.x | Yes |
| 1.1.x and earlier | No |

## Reporting a vulnerability

Please do not open a public issue for a suspected vulnerability involving token
exposure, command execution, path traversal, unauthorized writes, or loss of
Overleaf content.

Use GitHub's **Report a vulnerability** flow in the repository Security tab. If
private vulnerability reporting is unavailable, contact the maintainer through
the email listed on the maintainer's GitHub profile and include only enough
information to establish a secure follow-up channel.

Include:

- affected version and platform;
- reproduction steps or a minimal proof of concept;
- expected and observed impact; and
- suggested mitigations, if known.

Do not include real Overleaf tokens or private manuscript content. Use a test
project and a revoked or synthetic token in demonstrations.

The maintainer aims to acknowledge complete reports within seven days, provide
a status update within fourteen days, and coordinate disclosure after a fix is
available. These are goals rather than a service-level guarantee.

## Security model

Overleaf Git MCP runs locally with the user's filesystem and Git permissions.
Its tools can modify and explicitly push manuscript files. Treat MCP access as
equivalent to granting a local program access to the configured projects.

The project follows these rules:

- Git commands are executed without a shell.
- Overleaf tokens are passed through process environment only when Git requests
  credentials; they are not embedded in remote URLs or command arguments.
- Project file paths are resolved and checked against the worktree boundary.
- A push is refused when the remote changed after local edits, preserving local
  work for explicit reconciliation.
- `projects.json` remains local and must never be committed.

Users should create a dedicated Overleaf Git token, protect `projects.json`,
review changes with `status_summary`, and rotate the token after suspected
exposure.
