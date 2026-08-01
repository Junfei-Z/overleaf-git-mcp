# Roadmap

This roadmap turns Overleaf Git MCP into a reliable research collaboration
layer while producing visible evidence of active open-source maintenance. Dates
should be assigned through milestones after maintainer capacity is known.

## Guiding sequence

```text
Trustworthy core -> Observable history -> Collaboration queries
                 -> Optional understanding -> Validated presentation
```

## v1.2.0: Security & Maintainer Foundation

**Outcome:** v1.1 behavior is testable, secure enough to extend, and documented.

- Add automated tests around all existing MCP tools.
- Add fixture Overleaf-like Git repositories for offline tests.
- Persist one project client per configured project so smart-read state works.
- Replace shell-built commands with argument-based process execution.
- Enforce worktree path containment for every file operation.
- Remove credentials from command strings, remote configuration, and errors.
- Return distinct errors for missing repositories, authentication, networks,
  dirty worktrees, and merge conflicts.
- Correct package name, repository URL, description, and client-neutral wording.
- Add CI across supported Node.js versions.
- Add `SECURITY.md`, `CONTRIBUTING.md`, issue templates, and PR templates.
- Add a changelog policy and automated, reviewable release workflow.
- Document supported versions, maintainer triage expectations, and a release
  checklist.

**Evidence:** green CI, security regression tests, documented disclosure path,
reviewable issues, reproducible release automation, and a v1.2.0 release with
migration notes.

## v1.3.0: Activity Intelligence Core

**Outcome:** users can ask what changed across Git and supported Overleaf web
history without requiring collaborators to use MCP.

- Extract repository and LaTeX analysis services from MCP handlers.
- Define versioned activity records and storage interfaces.
- Index commit metadata and file diffs incrementally and idempotently.
- Keep the core Git Activity Intelligence path independent of Overleaf-native
  history. Run a connector feasibility study before choosing an access
  mechanism; document supported data, gaps, privacy, and terms constraints.
- If feasible through supported interfaces, deliver native history as an
  optional connector with cross-source deduplication. Otherwise ship explicit
  Git-only coverage reports without delaying the core release.
- Normalize collaborator aliases while preserving original Git authors.
- Map diff hunks to LaTeX sections with confidence indicators.
- Implement `get_activity_summary`, `get_recent_changes`,
  `get_collaborator_activity`, and `get_change_details` behind additive schemas.
- Add `get_section_activity` as a first-class section-oriented query.
- Support time-zone-aware day and week ranges.
- Add deterministic daily/weekly digests, then the bounded `summarize_diff`
  primitive with explicit consent, provenance, and provider-neutral interfaces.
- Add `get_change_digest` without making an LLM mandatory.

**Evidence:** fixture-backed correctness tests, benchmark dataset, architecture
decision records, source-coverage fixtures, digest examples, summary privacy
tests, and a release containing structured activity tools.

## v1.3.x: Collaboration Awareness Refinement

**Outcome:** individuals and teams can answer what changed and where activity is
concentrated without treating activity as academic credit.

- Implement `get_paper_progress` and `get_active_sections`.
- Add LaTeX-aware word metrics and generated-file filters.
- Separate committed activity from working-tree/MCP activity.
- Reconcile operation events to commits to prevent double-counting.
- Add daily and weekly machine-readable reports.
- Document metric caveats and anti-ranking policy.
- Evaluate review suggestions that flag potentially related section changes
  without presenting them as proven inconsistencies.

**Evidence:** real-world anonymized examples, performance measurements, user
feedback issues, and stable structured response schemas.

## v1.3.x: Opt-in Change Understanding

**Outcome:** users can request grounded, provenance-bearing summaries of bounded
diffs through a provider-neutral interface.

- Define the summary provider interface and explicit consent flow.
- Implement diff scoping, size limits, redaction, caching, and deletion.
- Extend `summarize_diff` and digest summaries with commit, native snapshot, and
  section provenance.
- Distinguish observed changes from inferred intent in responses.
- Support at least a disabled mode and one documented provider integration;
  evaluate a local provider path.
- Publish evaluation fixtures for factuality, scope adherence, and privacy.

**Evidence:** summary eval results, privacy tests, usage/cost measurements, and
documented examples of maintainer and researcher workflows.

## v1.4.0: Research Collaboration Dashboard

**Outcome:** validated activity services become accessible beyond raw MCP calls.

- Evaluate a lightweight local report or dashboard using the same service API.
- Avoid duplicating analytics logic in the presentation layer.
- Lead with narrative activity and affected sections, not contributor scores or
  comparative line-count charts.
- Add export formats suitable for lab updates and weekly progress reports.
- Document integrations for Codex and other MCP clients.
- Explore issue, review, and release automation for this repository itself.

**Evidence:** adopters, integration documentation, external contributions, and
tracked feedback that connects presentation work to actual user needs.

## Open-source maintenance workstream

This work runs across every phase:

- Maintain a public issue roadmap with scoped, labeled tasks.
- Publish changelogs and signed or otherwise reproducible release artifacts.
- Triage issues and document response expectations.
- Keep dependency updates reviewable and tested.
- Record security decisions and threat-model changes.
- Invite external fixtures and workflows without requesting private papers.
- Track releases, contributors, resolved issues, and downstream adoption as
  evidence—without optimizing for vanity metrics.

## Codex for Open Source evidence map

| Program-relevant signal | Repository evidence to build |
| --- | --- |
| Active maintenance | Regular scoped releases, issue triage, CI, changelog |
| Maintainer workflow | Codex-assisted test generation, PR review, release notes, regression triage |
| Ecosystem value | User workflows, integrations, downstream references, anonymized benchmarks |
| Responsible automation | Explicit push boundaries, provenance, privacy controls, threat model |
| API credit use | Opt-in diff summaries, maintenance automation, evals and regression analysis |

## Immediate issue backlog

The first milestone should create separate, reviewable issues for:

1. Test harness and fixture repositories.
2. Persistent project-client registry.
3. Shell-free Git execution and credential handling.
4. Worktree path containment.
5. Typed Git errors and conflict workflow.
6. Package metadata and installation cleanup.
7. CI and supported Node.js matrix.
8. Security and contribution documentation.
9. Changelog and release automation.
10. Activity data-model proof of concept.
11. Git-bridge behavior and Overleaf native-history feasibility study.
12. Section-level and cross-source diff-mapping fixtures.

No dashboard implementation should begin until Phase 1 query tools have been
used against representative repositories and their semantics are stable.
