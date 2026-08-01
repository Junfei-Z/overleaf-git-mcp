# Release Checklist

## Prepare

- [ ] Confirm the milestone contains only intended changes.
- [ ] Review open security reports and dependency alerts.
- [ ] Run `npm ci`, `npm run check`, `npm test`, and `npm run test:startup`.
- [ ] Run `npm pack --dry-run` and inspect the included files.
- [ ] Test against a disposable Overleaf project without real manuscript data.
- [ ] Update the version in `package.json` and lockfile.
- [ ] Move relevant `CHANGELOG.md` entries from Unreleased to the release version
      and date; restore an empty Unreleased section.
- [ ] Verify README installation and migration instructions.

## Publish

- [ ] Merge the release PR after required CI passes.
- [ ] Create a signed or annotated `vX.Y.Z` tag on the release commit.
- [ ] Push the tag and wait for the Release validation workflow.
- [ ] Confirm the workflow created the GitHub release and generated notes.
- [ ] Edit generated notes to link the changelog and highlight security or
      migration requirements.

## Verify and communicate

- [ ] Install from a clean checkout and repeat the startup check.
- [ ] Confirm no credentials or private fixture data appear in artifacts/logs.
- [ ] Announce relevant breaking, security, and migration information.
- [ ] Open follow-up issues for deferred work and close the milestone.

The workflow intentionally validates before creating a GitHub release. Package
registry publication is not automated until package ownership and provenance
requirements are documented.
