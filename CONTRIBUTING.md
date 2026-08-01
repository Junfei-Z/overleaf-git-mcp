# Contributing

Thank you for helping improve Overleaf Git MCP. Contributions should preserve
researchers' work, credentials, and explicit control over remote writes.

## Before opening a change

- Search existing issues and discussions.
- For behavior changes or new MCP tools, open an issue before implementation.
- Keep security fixes private according to `SECURITY.md`.
- Do not use private papers, credentials, or collaborator data as fixtures.

## Development setup

Requirements: Node.js 20 or later and Git.

```bash
npm ci
npm run check
npm test
npm run test:startup
```

Tests must run without an Overleaf account or network access. Use temporary Git
repositories and synthetic LaTeX fixtures.

## Pull requests

- Keep changes focused and explain the user-visible behavior.
- Preserve existing MCP tool names and schemas unless a reviewed design and
  migration plan explicitly permits a breaking change.
- Add regression tests for bug and security fixes.
- Update README and CHANGELOG entries when behavior changes.
- Never log or embed Git tokens, prompts, or manuscript content.
- Separate broad refactoring from feature implementation.

PRs are expected to pass CI on every supported Node.js version. Reviews pay
particular attention to command execution, path containment, authentication,
Git conflict behavior, and backwards compatibility.

## Commit and release style

Use concise imperative commit subjects. Releases follow semantic versioning and
the checklist in `docs/RELEASING.md`.
