# Changelog

All notable changes are documented here. This project follows Semantic
Versioning and uses ISO dates.

## [Unreleased]

### Added

- Repository governance documents and a roadmap for collaboration intelligence.
- Offline security and compatibility tests.
- CI across supported Node.js 20 and 22 releases.
- Tag-triggered release validation and GitHub release automation.
- Security policy, contribution guide, issue templates, and release checklist.

### Changed

- Git commands now use argument-based process execution without a shell.
- Project clients persist across MCP calls, restoring smart-read state.
- `list_files` with no extension now returns every supported text file as
  documented.
- Package metadata and model-neutral wording now match Overleaf Git MCP.
- The minimum supported runtime is now Node.js 20 so production dependencies
  can receive currently available security fixes.
- Remote changes are detected before committing local edits and returned as an
  explicit, recoverable error.

### Security

- Overleaf tokens are no longer embedded in Git URLs or command strings.
- Reads and writes reject traversal and symlink paths outside the worktree.
- Git errors redact configured credentials and distinguish common failure types.

## [1.1.0] - 2026-07-31

### Added

- Sparse checkout for supported LaTeX text files.
- Targeted patch editing and explicit write/push separation.
- Smart repeated-read behavior.

[Unreleased]: https://github.com/Junfei-Z/overleaf-git-mcp/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/Junfei-Z/overleaf-git-mcp/releases/tag/v1.1.0
