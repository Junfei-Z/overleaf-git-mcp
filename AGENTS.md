# Overleaf Git MCP Maintainer Guide

## Project context

Overleaf Git MCP is an open-source, model-agnostic MCP server that connects AI
coding agents—including Codex, Claude Code, and other MCP clients—to Overleaf
projects through Git.

The v1.1.0 baseline supports:

- reading Overleaf text files;
- section-aware LaTeX access;
- token-efficient targeted patches;
- local file writes;
- explicit Git commit and push operations;
- sparse checkout for large, figure-heavy projects; and
- multiple configured Overleaf projects.

The long-term goal is not merely file manipulation. The project is evolving
into an AI-assisted collaboration layer for research writing. It should help
researchers understand collaborative changes, summarize contributions, track
writing progress, and reduce coordination overhead without replacing Git as
the source of truth.

## Strategic goals

Work in this repository should advance both goals below.

1. Build a genuinely useful research collaboration product.
2. Demonstrate responsible, active open-source maintenance through tests,
   releases, issue triage, reviewable changes, security practices, and clear
   maintainer workflows.

The initial product direction is **Overleaf Activity Intelligence**:

```text
Git history + MCP operation events + optional collaborator metadata
                              |
                              v
              Research collaboration intelligence
                    /                       \
          Progress and activity         Change summaries
```

The system should eventually answer:

- What did I change today?
- What did my collaborators change?
- Which sections are actively evolving?
- What writing directions are emerging?
- What progress has the paper made this week?

## Product principles

- Preserve user authorship: report observable changes, not inferred academic
  credit or quality.
- Keep Git authoritative for committed changes visible through the Git bridge.
  A supported Overleaf-native history source may supplement web-editor activity
  that Git does not preserve; every derived record must retain reproducible
  source provenance and coverage limitations.
- Be local-first and privacy-conscious: raw manuscript content must not be sent
  to an LLM unless the user explicitly invokes a summarization feature.
- Make AI optional: deterministic tracking and metrics must work without an API
  key or model provider.
- Remain model-agnostic: core protocols and data models must not depend on one
  AI vendor.
- Prefer section- and semantic-level signals over misleading raw line counts.
- Optimize for collaboration awareness and change digests, not contributor
  rankings or individual productivity scores.
- Treat pushes, conflict resolution, and destructive writes as explicit,
  reviewable operations.

## Development rules

Before implementing a feature:

1. Inspect the current code and relevant tests.
2. Identify affected MCP tools and compatibility constraints.
3. Update or add a design note for material architectural changes.
4. Prefer an incremental extension over a rewrite.
5. Add tests for new behavior and regression tests for fixed bugs.
6. Run the repository's documented checks before handing off work.

Do not:

- create a dashboard frontend before the activity/query model is stable;
- break or silently change existing MCP tool schemas;
- add an LLM dependency to deterministic tracking features;
- persist Git tokens, manuscript content, or raw prompts in activity logs;
- equate commit counts, line counts, or generated summaries with authorship;
- add dependencies without explaining their operational and security cost; or
- mix broad refactors with product features in the same change.

## Architecture boundaries

New work should move toward these separable layers:

1. MCP transport and tool schemas
2. application services and use cases
3. Git/Overleaf repository adapter
4. LaTeX section analysis
5. activity event collection and storage
6. Git and conditional Overleaf-native history adapters
7. deterministic metrics, queries, and digest composition
8. optional LLM summarization provider
9. optional presentation clients

MCP handlers should validate input, call application services, and serialize
results. They should not contain shell construction, Git workflow policy, or
analytics logic.

## Compatibility policy

- Existing tools remain supported during the collaboration-intelligence work.
- New response fields should be additive.
- New behavior that changes synchronization or push semantics requires a
  release note and migration guidance.
- New activity tools should expose structured JSON-compatible results so CLI,
  MCP, and future dashboard clients can share the same service layer.

## Security baseline

- Invoke Git without a shell and pass arguments as an array.
- Resolve and validate every user-supplied path inside the project worktree.
- Never embed credentials in command strings, remote URLs, logs, or errors.
- Distinguish repository absence, authentication failure, network failure, and
  merge conflict instead of handling them through a broad fallback.
- Require an explicit action before transmitting manuscript diffs to an LLM.
- Redact secrets and minimize retained manuscript-derived data.

## Documentation map

- `ARCHITECTURE.md`: current system and target boundaries.
- `DESIGN.md`: collaboration-intelligence feature and data design.
- `ROADMAP.md`: incremental delivery and evidence milestones.
