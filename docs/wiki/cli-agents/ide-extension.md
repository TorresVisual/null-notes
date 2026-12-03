# Null IDE extension and its check

## Summary

The Null IDE extension runs this editor inside the Null IDE, so a note can be edited in the IDE. The extension lives in the null-ide repository, not here. This repo runs a check that builds the extension against the current editor, so a change here cannot break it unseen.

## Where

- [scripts/check-extension.mjs](../../../scripts/check-extension.mjs): fetches null-ide, builds and tests the extension against this tree
- [scripts/check-extension.test.ts](../../../scripts/check-extension.test.ts): tests for the check's own logic
- [scripts/extension-disabled-commands.txt](../../../scripts/extension-disabled-commands.txt): backend commands the IDE deliberately does not handle
- `src/embed/`: the editor the extension mounts (see [embed.md](embed.md))
- `npm run check:extension` in [package.json](../../../package.json)

## How it works

`node scripts/check-extension.mjs` takes `--ide <checkout>`, or the `NULL_IDE_DIR` variable, or else fetches the null-ide `main` branch. It copies the extension to a temporary folder and points that copy's `app/` at this repository. Nothing is written to either repository.

It reads the editor's backend calls from [tauri.ts](../../../src/lib/tauri.ts) and fails when a call is neither handled by the extension nor listed in the disabled-commands file. A listed command fails visibly in the IDE with "Not available in this editor".

The disabled list today holds: `format_code`, `get_git_token`, `set_git_token`, `list_diagrams`, `save_settings`, `split_into_tasks` and `write_ink`. Each one is a choice that the IDE goes without it.

## Invariants and gotchas

- **Run it before pushing.** Run `npm run check:extension` before pushing any change under `src/` that touches the editor, `src/embed/`, `src/lib/tauri.ts`, or a backend command the editor calls. It is slow and needs the network.
- **CI runs it only on pull requests.** This repo pushes straight to `main`, so nothing runs it automatically on a push.
- **The IDE pins a commit.** Until the IDE moves its pin, it builds the old editor; the check uses `main`, so a break can appear there first.
- **Add to the disabled list only after deciding the IDE should go without.** Otherwise handle the command in the extension's `webview/main.ts` in null-ide.
- **Ink and PDF pages are display only in the IDE.** That is why `write_ink` is disabled.

## Why

- **The check exists because the IDE pins a commit.** The editor can change without the IDE noticing, so a local check against `main` is the only early signal. ([CLAUDE.md](../../../CLAUDE.md), "The Null IDE extension".)
- **A named disabled list, not a silent fallback.** A missing command that quietly returns nothing would hide data loss. The list makes each gap a decision that is written down. ([extension-disabled-commands.txt](../../../scripts/extension-disabled-commands.txt), header.)
- **Built from the checkout, not published.** The extension is copied, not installed, so the check never writes to either repo. ([check-extension.mjs](../../../scripts/check-extension.mjs), header.)
- There is no separate spec or plan for the IDE extension; the decisions above are recorded in the script headers and `CLAUDE.md`.

## Tests

- `npm run check:extension` is the check itself. It fails on an unhandled backend call.
- [check-extension.test.ts](../../../scripts/check-extension.test.ts) tests the parsing of `tauri.ts` and the disabled-list logic. It runs under `npm test`.
