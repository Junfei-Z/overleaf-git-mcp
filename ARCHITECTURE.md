# Architecture

## Status and baseline

This document describes the remote v1.1.0 baseline reviewed on 2026-08-01 and
the intended incremental architecture. At that baseline, the implementation is
a single Node.js ES module, `overleaf-mcp-server.js`, using the MCP SDK over
STDIO and Git-backed temporary worktrees.

## Current architecture

```text
MCP client
    |
    | STDIO tools
    v
overleaf-mcp-server.js
    |-- tool schemas and dispatch
    |-- project configuration loading
    |-- LaTeX section parsing
    |-- file reads, writes, and patches
    `-- Git commands
             |
             v
     temporary sparse worktree
             |
             v
       Overleaf Git bridge
```

The server exposes these v1.1.0 tools:

| Area | Tools |
| --- | --- |
| Discovery | `list_projects`, `list_files`, `status_summary` |
| Reading | `read_file`, `get_sections`, `get_section_content` |
| Editing | `write_file`, `patch_file` |
| Publication | `push_changes` |

### Current strengths

- A small deployment surface: Node.js, Git, and STDIO MCP.
- Explicit push rather than hidden remote writes.
- Targeted patch editing that avoids regenerating entire manuscripts.
- Sparse checkout suitable for figure-heavy projects.
- Model-agnostic MCP interfaces.

### Current limitations

#### Correctness and security

- Project clients are recreated per tool call, so in-memory read hashes do not
  provide reliable cross-call smart-diff state.
- Git failures are handled too broadly; a failed pull can be confused with a
  missing clone.
- Shell-built Git commands create injection and credential-exposure risks.
- File paths need a worktree boundary check to prevent traversal.
- Pulling over uncommitted local edits does not provide a safe, explicit
  collaboration-conflict workflow.

#### Maintainability

- Protocol, application policy, Git operations, parsing, and storage are
  coupled in one file.
- There is no stable internal service API reusable by a CLI or dashboard.
- Automated tests and CI are absent from the reviewed baseline.
- Configuration and package metadata need validation and consistent naming.

#### Product capability

- The system reports the current filesystem state, not historical activity.
- It does not attribute commits, map diffs to LaTeX sections, aggregate time
  windows, or distinguish Git history from uncommitted MCP activity.
- There is no provenance-bearing summary model or privacy boundary for LLM use.

## Target architecture

```text
                    MCP / future CLI / future dashboard
                                  |
                                  v
                       Application service layer
                    /             |              \
             file service   activity/digest    summary service
                  |              service              |
                  v                 |                 v
          repository adapter       v            LLM provider
                  |          unified activity       (optional)
                  |               store
                  |                 ^
          +-------+-------+         |
          |               |         |
     Git history    Overleaf native history    MCP events
     adapter        adapter (conditional)      (supplemental)
          \               |                    /
           +--------------+-------------------+
                          |
                          v
                  LaTeX section mapper
```

Git remains the canonical source for committed changes that are visible through
the Overleaf Git bridge. The native-history adapter is a conditional supplement
for web-editor activity that the Git bridge does not expose with sufficient
history or collaborator provenance. MCP events are never the primary history:
collaborators must remain visible even when they never use MCP.

The first native-history task is a capability study, not an assumed integration.
It must establish which history, snapshot, identity, and timestamp data Overleaf
exposes through supported interfaces. If reliable native history is unavailable,
the product must report that coverage limitation rather than scrape unstable
interfaces or invent collaborator attribution.

### Layer responsibilities

#### MCP transport

Owns tool names, JSON schemas, input validation, MCP error mapping, and response
serialization. It contains no Git command construction or analytics policy.

#### Application services

Implements use cases such as read a section, apply a patch, query today's
activity, produce a daily change digest, or summarize a selected diff. These
services are reusable by non-MCP clients.

#### Repository adapter

Owns worktree lifecycle, authentication, fetch/pull/push, commit inspection,
diff extraction, conflict states, and path containment. Git is invoked without
a shell. Operations return typed results rather than parsing errors in handlers.

#### History source adapters

Translate source-specific observations into a shared ingestion contract:

- the Git adapter reads commits, authors, parents, paths, and diffs;
- the conditional Overleaf adapter imports native snapshots/events when a
  supported and sufficiently reliable source exists; and
- the MCP event adapter contributes session-local context only.

Each observation retains its original source ID and confidence. Ingestion
deduplicates observations using source references, commit links, timestamps,
and content/diff digests. A native-history event that corresponds to a Git
commit must enrich one activity record rather than create a second edit.

#### LaTeX analysis

Maps line ranges and hunks to document structure. The first implementation may
use a conservative parser for `section`, `subsection`, and `subsubsection` while
preserving an `unknown` bucket. A later parser can support included files,
starred headings, comments, and custom macros.

#### Activity collector and store

Builds normalized, provenance-bearing events from Git commits, supported
Overleaf-native history, and selected MCP operations. The store contains
metadata and deterministic metrics by default, not full manuscript snapshots.

#### Summary provider

Accepts an explicitly selected, bounded diff and returns a structured summary.
It is optional, provider-neutral, auditable, and never required for metrics.

#### Digest service

Composes daily or weekly collaboration-awareness reports from deterministic
activity queries and optional summaries. It groups changes by collaborator and
paper section, highlights cross-section consistency checks as suggestions, and
links every item back to source evidence. It does not rank contributors.

#### Presentation clients

The MCP tools are the first client. A dashboard is deferred until the activity
queries and schemas have real users and stable semantics.

## State and source-of-truth rules

| Data | Source of truth | Derived cache allowed? |
| --- | --- | --- |
| Manuscript content | Git worktree / Overleaf remote | Yes, temporary |
| Git-visible committed activity | Git commits and diffs | Yes, rebuildable |
| Web-only activity | Supported Overleaf native history, when available | Yes, rebuildable when source permits |
| Uncommitted activity | Current worktree and MCP events | Yes, session-scoped |
| Collaborator identity | Source identity plus optional aliases | Yes |
| Section mapping | Commit diff + LaTeX structure | Yes, rebuildable |
| AI summary | Selected diff + model metadata | Yes, with provenance |

Activity indexing must be idempotent. Re-indexing the same repository and commit
range should not duplicate events. Rewritten history should be detected and
handled as a re-index operation rather than silently corrupting metrics.
Cross-source ingestion must also be idempotent and record coverage: every query
should be able to state whether it includes Git history only or Git plus native
Overleaf history.

## Incremental migration

The target architecture does not require a rewrite. Recommended extraction
order:

1. Add tests around current observable MCP behavior.
2. Extract safe path and process execution utilities.
3. Extract a persistent project-client registry and repository adapter.
4. Extract LaTeX section analysis.
5. Add a read-only Git history service and native-history feasibility study.
6. Add unified activity indexing, queries, and daily/weekly digests.
7. Add bounded, optional change summaries.
8. Evaluate a dashboard only after the MCP query surface stabilizes.

Existing MCP schemas should remain compatible throughout these steps.
