# Auto-update

## Summary

When you start the app, it quietly checks for a newer release. If one exists, a dialog shows its version and "Install and restart" or "Later". Settings → About has a "Check for updates" button for a manual check. Offline or unreachable, the check fails silently and the next launch tries again.

## Where

- [update.ts](../../../src/store/update.ts): the check, its result states and the dialog state.
- [useUpdateCheck.ts](../../../src/hooks/useUpdateCheck.ts): the one startup check, run from the dialog's mount.
- [UpdateDialog.tsx](../../../src/components/UpdateDialog.tsx): the prompt and the install action.
- [AboutSettings.tsx](../../../src/components/AboutSettings.tsx): the manual check button and the "available" state.
- [tauri.conf.json](../../../src-tauri/tauri.conf.json): the `plugins.updater` block (public key and endpoint).
- [tauri.release.conf.json](../../../src-tauri/tauri.release.conf.json): turns on `createUpdaterArtifacts` for release builds only.
- [lib.rs](../../../src-tauri/src/lib.rs): registers `tauri-plugin-updater`.

## How it works

The release pipeline produces, per installer, a signature file and one `latest.json` describing the newest release. The app's updater fetches `latest.json` from `https://github.com/TorresVisual/null-notes/releases/latest/download/latest.json`, which GitHub resolves to the newest published release (drafts are never returned). It checks the signature against the public key in `tauri.conf.json` before offering anything.

In `update.ts`, `checkForUpdate` returns one of four results: `available`, `current`, `unsupported` (web build, mobile, or a debug build) or `error`. When it finds an update it stores it and opens the dialog; the startup check and the About button both do this. On Windows the installer quits the app itself, so no process plugin is needed.

## Invariants and gotchas

- Checks run in release builds only. The e2e suite runs a debug build, so it makes no network call and sees no dialog.
- The CSP is unchanged: the updater runs in Rust, not in the webview.
- The updater public key is committed in `tauri.conf.json`. The Windows release job refuses to build while that value still reads `REPLACE_WITH`.
- Losing the private signing key (`TAURI_SIGNING_PRIVATE_KEY`) strands every installed copy: they can no longer verify a new release. Back it up outside the repo.
- Copies older than v1.0.12 poll a retired mirror repository. It holds v1.0.12, so they update to it once and then follow this endpoint. Copies v1.0.4 and older have no updater and need a manual install ([installing](installing.md)).

## Why

- **Same repo as the source.** The first design ([release-auto-update-design](../../../docs/specs/release-auto-update-design.md)) served updates from a separate public mirror because the source repo was private and GitHub returns 404 for private release assets to anonymous clients. The endpoint now points at this repo, which is public, so the mirror is only kept for older installs. That design's other choices still hold: drafts are invisible, and the check runs once at startup.
- **Startup check, plus a button.** The spec ruled out a manual button; About has one now, so a user can check without restarting.
- **Silent failure.** A missing network should never show an error on launch; the next launch is the retry.
- **Own dialog.** It reuses the settings-panel classes so it looks like the rest of the app; see [design system](../design-system/index.md).

## Tests

`src/components/UpdateDialog.test.tsx` covers the dialog. Run `npm test`. Real update installs need a published release and an installed older copy, so they are checked by hand.
