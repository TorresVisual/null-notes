# Release pipeline

## Summary

The maintainer picks a version bump and the targets to build. The app is then built for each chosen platform and attached to one GitHub Release. The release is a draft until every chosen build has succeeded, then it is published and installed copies can see it. A failed release is retried at the same version, without a new number.

## Where

- [release.mjs](../../../scripts/release.mjs): bump, commit, tag and push; `retag`; target selection.
- [release-tui.mjs](../../../scripts/release-tui.mjs) and [release.ps1](../../../scripts/release.ps1): the interactive picker and its Windows launcher.
- [release.yml](../../../.github/workflows/release.yml): runs on a `v*` tag and orchestrates the rest.
- [ensure-draft](../../../.github/actions/ensure-draft/action.yml): creates the draft with notes from commit subjects.
- Per-target builds: [release-windows.yml](../../../.github/workflows/release-windows.yml), [release-linux.yml](../../../.github/workflows/release-linux.yml), [release-android.yml](../../../.github/workflows/release-android.yml), [release-ios.yml](../../../.github/workflows/release-ios.yml).
- [altstore-source.yml](../../../.github/workflows/altstore-source.yml): adds the iOS build to the AltStore source after publishing.

## How it works

`npm run release -- patch|minor|major` (or the picker):

1. `npm version --no-git-tag-version` bumps `package.json`. The script then writes the same version into `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, and runs `cargo update --workspace`.
2. It commits `chore: release vX.Y.Z` and creates an annotated tag. The tag's message carries a `targets:` line only when some targets are left out.
3. `git push --follow-tags` starts `release.yml`.

`release.yml` then runs, in order:

- `checks`: `ci.yml` as a gate (see [CI](ci.md)).
- `plan`: reads the `targets:` line from the tag annotation; no line means all four targets.
- `draft`: creates the draft release if it does not exist, with notes from the commit subjects since the previous `v*` tag (`chore: release` commits excluded).
- One build job per selected target. Each attaches its files to the draft.
- `publish`: runs only if nothing failed and the draft exists. It runs `gh release edit --draft=false --latest`.
- `altstore`: after a successful publish, when iOS was built.

`npm run release -- retag` reads the current version, refuses if that release is already published, deletes a leftover draft, moves the tag to `HEAD`, keeping the previous target selection unless `--only` or `--skip` is given, pushes `main`, and force-pushes the tag. That re-runs the whole pipeline at the same version.

## Invariants and gotchas

- The tag is what ships. Checks run against the tagged commit, because `main` has no required pull-request check.
- A draft is never "latest", so installed copies cannot see a release until `publish` has run.
- `publish` is skipped on any failure, so a partial release is never published. Its files stay on the draft.
- Once a version is published it cannot be retagged; bump instead.
- The version lives in three files that the script keeps in step. Edit them by hand and the next release disagrees with `package.json`.
- The script does not roll back a half-done bump (for example, a rejected push). Use `git status` and `git reset` by hand.
- `iOS` costs about ten times the minutes of Windows; `--skip ios` is the cheap choice for releases that do not touch mobile.

## Why

- **Drafts first, publish last.** The first design published straight from CI and had no review step. Publishing is now automatic once every selected build has passed, so a failure stops the release instead of leaving a half-built one live. The earlier plan for a manual review of the draft was superseded by this behaviour ([release-auto-update-design](../../../docs/specs/release-auto-update-design.md)).
- **Notes from commits.** The release body is the list of commit subjects since the previous tag, so no one writes a changelog by hand. The first design used the tag name as the body.
- **Retag instead of bump.** A transient failure should not burn a version number. `retag` is refused after publish so a published version never changes.
- **Target selection in the tag.** The choice is recorded in the annotated tag, so a retag and a manual re-run see the same list without extra inputs.
- **Scope.** The first design was Windows only. The pipeline now builds Windows, Linux, Android and iOS. See the [specs](../../../docs/specs/release-pipeline-design.md) for the original reasoning.

## Tests

`scripts/release.test.ts` covers the pure functions: the version rewrites, target resolution, the tag message and the retag guard. The workflows are not tested locally; a release is the test. Use `workflow_dispatch` on a single target workflow with an existing tag to check one platform without cutting a new version.
