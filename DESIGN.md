# Overleaf Activity Intelligence Design

## Problem

Git records exact manuscript changes but does not present them in the language
research collaborators use. A coauthor wants to know which arguments, sections,
experiments, and figures changed—not only which files and lines changed.

Overleaf Activity Intelligence adds a reproducible interpretation layer above
the histories available from Overleaf and Git while preserving the distinction
between facts, metrics, and AI-generated summaries. Its primary product is
collaboration awareness: “what happened to the paper?”, not “who worked most?”.

## Goals

- Explain personal and team activity over daily and weekly time windows.
- Map file-level Git changes to LaTeX sections where possible.
- Preserve commit, file, and diff provenance for every result.
- Support deterministic progress metrics without an LLM.
- Offer opt-in, bounded diff summarization through pluggable providers.
- Produce useful daily and weekly change digests before building a dashboard.
- Cover collaborators who edit through Git or the Overleaf web editor whenever
  supported history data makes that possible.
- Reuse the same services from MCP tools and future presentation clients.

## Non-goals

- Ranking collaborators or assigning academic authorship.
- Measuring intellectual value from lines, words, or commits.
- Sending an entire private paper to a hosted model by default.
- Replacing Overleaf review, Git history, or human-written progress reports.
- Building a frontend before query semantics have been validated.
- Depending on every collaborator installing or using this MCP server.

## Inputs

### Git history

Authoritative for committed activity:

- commit hash, parents, author, committer, and timestamps;
- changed paths and rename information;
- additions and deletions;
- unified diff hunks; and
- repository and branch identity.

Git is canonical for committed activity represented by the Git bridge. Before
adding another source, fixtures must establish how Overleaf web-editor changes
appear in that history, including author identity and snapshot granularity.

### Overleaf native history

A conditional importer may supplement Git when supported Overleaf history data
contains web-editor snapshots or collaborator attribution not preserved by the
Git bridge. The integration must begin with a feasibility study covering:

- supported access mechanism and authentication;
- snapshot/event identifiers and retention;
- collaborator identity and timestamp fidelity;
- ability to obtain or reconstruct bounded diffs;
- rate limits, privacy, and terms constraints; and
- mapping between native snapshots and Git commits.

The architecture must not assume a stable public native-history API. Unsupported
or incomplete coverage is a first-class result. An implementation must not rely
on brittle scraping, and unknown identities remain unknown.

### MCP operation events

Useful for local, not-yet-committed activity:

- tool name and timestamp;
- project and normalized path;
- success or failure classification;
- character/line counts; and
- resulting commit hash when a push completes.

Operation events must not store credentials, raw prompts, full manuscript
content, or patch bodies by default. Events reconciled to a commit must be
marked so daily metrics do not double-count them.

### Collaborator metadata

Optional aliases map multiple Git emails to one display identity. Metadata may
also specify the current user. It must not override the original author fields;
both normalized and source identities remain available.

## Unified activity timeline

All sources produce immutable `SourceObservation` records before normalization:

```text
SourceObservation {
  id, repositoryId, source: git|overleaf_native|mcp,
  sourceRef, observedAt, actorSource?, snapshotRef?,
  commitHash?, diffDigest?, confidence, coverage, rawMetadataVersion
}
```

`source`, `sourceRef`, and `confidence` are required event provenance. Confidence
describes the reliability of the observation or attribution, not the importance
of the edit. Git commits normally have deterministic change provenance; native
snapshot identity and MCP intent may have lower or field-specific confidence.
Consumers must not discard these fields when grouping timeline events.

The normalizer groups observations into one `ChangeSet`. Matching is
deterministic when a shared commit or source reference exists and conservative
when it relies on timestamps and diff digests. Ambiguous observations remain
separate and carry a warning; they must not be silently merged.

Every timeline query returns a `coverage` object describing enabled sources,
indexed ranges, gaps, and identity limitations. This prevents a Git-only view
from being presented as complete Overleaf collaboration history.

## Data model

The examples below describe logical records, independent of the first storage
implementation.

### Repository

```text
Repository {
  id, projectKey, remoteFingerprint, defaultBranch, indexedHead, indexedAt
}
```

### Collaborator

```text
Collaborator {
  id, displayName, aliases[{name, email}], isCurrentUser
}
```

### ChangeSet

One committed Git change or an explicitly labeled working-tree snapshot.

```text
ChangeSet {
  id, repositoryId, kind: commit|native_snapshot|working_tree,
  commitHash?, parentHashes[], authorSource, collaboratorId?,
  authoredAt, committedAt?, subject, provenance[], attributionConfidence
}
```

### FileChange

```text
FileChange {
  id, changeSetId, oldPath?, newPath?, status,
  additions, deletions, binary, patchDigest
}
```

### SectionChange

```text
SectionChange {
  id, fileChangeId, sectionPath[], heading?, level?,
  additions, deletions, hunkRanges[], mappingConfidence
}
```

`sectionPath` represents nesting such as `Introduction > Motivation`. Unmapped
hunks use an explicit document-preamble or unknown value.

### OperationEvent

```text
OperationEvent {
  id, repositoryId, sessionId?, occurredAt, tool, path?,
  outcome, magnitude?, reconciledChangeSetId?
}
```

### ChangeSummary

```text
ChangeSummary {
  id, scopeType, scopeId, summary, themes[], claims[],
  inputCommitHashes[], inputPatchDigests[], provider, model,
  promptVersion, createdAt
}
```

Summaries are interpretations. Responses must label them as generated and return
their input provenance.

### ActivityDigest

```text
ActivityDigest {
  id, repositoryId, period, coverage, asOf,
  collaboratorGroups[], sectionGroups[], importantChanges[],
  consistencyChecks[], generatedParts[], provenance[]
}
```

A digest can mix deterministic statements (“Section 3.2 changed in commit X”)
with generated explanations. Each generated field is labeled separately.

## Section mapping algorithm

The first version should remain deterministic and conservative:

1. Read the parent and commit versions of each changed text file.
2. Parse heading positions in both versions.
3. Map every diff hunk's old range to the parent structure and new range to the
   resulting structure.
4. Attribute counts to the deepest containing section.
5. Mark heading edits and cross-section hunks explicitly.
6. Return a confidence indicator instead of inventing a section association.

Important edge cases include included files, renamed files, starred headings,
commented headings, deleted sections, custom section macros, and changes before
the first heading.

## Metrics

### Daily activity

- committed change sets;
- words added and deleted, where meaningful;
- sections and files touched;
- active collaborators; and
- working-tree activity, shown separately from committed activity.

### Weekly activity

- activity trend by day;
- sections with repeated modification;
- collaborator participation distribution; and
- movement between drafting, revision, and low-activity states.

“Writing velocity” must be presented as a descriptive activity signal, not a
productivity score. The default human-facing view should describe changed
topics and sections instead of leading with per-person line totals. Generated
files such as `.bbl`, formatting-only changes, and bulk renames should be
filterable to avoid distorted results.

## AI Change Digest

The flagship output is a daily or weekly answer to “what happened to the paper?”
It should contain:

- important changes grouped by collaborator and section;
- concise explanations of argument, method, experiment, figure, or limitation
  changes when supported by the diff;
- links or IDs for the underlying commits, snapshots, files, and sections;
- source-coverage caveats; and
- potential consistency checks, such as a method change whose corresponding
  experiment description did not change.

Consistency items are prompts for human review, not detected errors. Initially
they should come from transparent rules—for example, simultaneously changed
method and result sections—then optionally receive an LLM explanation. The
system must not claim that two sections are inconsistent without evidence.

Example:

```text
Yesterday's paper activity

Junfei
- Method > Routing: expanded the routing explanation. [commit abc123]

Alice
- Experiments: added VideoMME results and revised the Table 4 discussion.
  [Overleaf snapshot ovl-42; identity confidence: source-provided]

Review suggestion
- Method and Experiments both changed; consider checking terminology and
  reported settings for consistency.
```

## Proposed MCP tools

Names are provisional and must be validated through implementation issues.

| Tool | Purpose |
| --- | --- |
| `get_activity_summary` | Return deterministic daily/weekly collaboration activity and source coverage. |
| `get_recent_changes` | List provenance-bearing change sets by time, file, or section. |
| `get_collaborator_activity` | Group descriptive activity for one or more collaborators without ranking them. |
| `get_section_activity` | Explain activity for a named section over a time range, independent of its physical file layout. |
| `get_change_details` | Return provenance and section-level details for one change set. |
| `get_active_sections` | Identify recently or repeatedly changed sections. |
| `get_change_digest` | Compose a daily/weekly awareness report from activity and optional generated summaries. |
| `summarize_diff` | Explicitly send a bounded diff scope to a configured summary provider. |
| `reindex_activity` | Rebuild or incrementally update the local activity index. |

All query tools should support structured results, stable IDs, time-zone-aware
boundaries, pagination, source `coverage`, and an `asOf` reference.
`summarize_diff` should be the only initial primitive that requires an LLM;
`get_change_digest` must still return deterministic content when it is disabled.

## Example activity response

```json
{
  "period": {
    "from": "2026-08-01T00:00:00+08:00",
    "to": "2026-08-02T00:00:00+08:00"
  },
  "asOf": {"gitCommit": "abc123", "overleafSnapshot": "ovl-42"},
  "coverage": {
    "sources": ["git", "overleaf_native"],
    "limitations": []
  },
  "collaborators": [
    {
      "name": "Junfei",
      "sectionsTouched": ["Introduction > Motivation", "Experiments"],
      "changeSets": 2
    },
    {
      "name": "Alice",
      "sectionsTouched": ["Related Work"],
      "changeSets": 1
    }
  ],
  "caveats": [
    "Activity metrics describe edits and do not measure intellectual contribution."
  ]
}
```

## LLM summarization boundary

The caller must select a commit, commit range, file, or section. Before any
network request, the system should report the selected scope and provider. The
provider receives only the necessary bounded diff plus limited structural
context. Results must distinguish directly observed edits from inferred intent.

The summary service should support:

- disabled/local/provider modes;
- maximum diff and context sizes;
- secret redaction hooks;
- explicit model configuration;
- prompt versioning;
- cached results keyed by diff digest and configuration; and
- deletion of cached summaries.

## Storage decision

Start with an interface and a simple local implementation. A small embedded
database is appropriate once query and migration needs justify it; JSON logs
alone become fragile for idempotency, ranges, aliases, and history rewrites.

The storage location must be configurable, ignored by Git, and safe for
concurrent reads. Schema versioning and rebuild-from-Git should be designed
before stored data is considered durable.

## Validation strategy

- Unit tests for identity normalization, diff parsing, section mapping, metrics,
  redaction, and time boundaries.
- Fixture repositories covering multiple authors, renames, merges, conflicts,
  generated files, included TeX files, and rewritten history.
- Cross-source fixtures covering a web edit later represented by a Git commit,
  ambiguous duplicates, missing identity, and partial native-history coverage.
- MCP contract tests verifying existing tools remain compatible.
- Privacy tests asserting that logs and deterministic tools contain no token,
  prompt, or manuscript body.
- Golden tests for summaries that evaluate scope and provenance without pinning
  exact prose.
- Benchmarks for indexing latency, query latency, diff size, and context savings.

## Open design questions

1. Should operation events survive process restarts before their first commit?
2. Which edits count as words for LaTeX-aware metrics?
3. How should merge commits attribute section changes without double-counting?
4. Should collaborator aliases live in `projects.json` or a separate local file?
5. Which local summary providers should be supported before hosted providers?
6. What minimum evidence should trigger labels such as drafting or revision?
7. Which supported Overleaf interface, if any, provides native history with
   sufficient snapshot and identity fidelity?
8. How should retention gaps in native history be represented to users?
