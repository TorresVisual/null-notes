# Null IDE extension check

## Summary

A check that the editor still builds and passes its tests inside the Null IDE, the host app that embeds it. This repo pushes straight to `main`, so a change here can break the IDE without anyone noticing. The check catches that before the push.

## Where

- [check-extension.mjs](../../../scripts/check-extension.mjs): fetches the extension, builds it against this checkout and runs its tests.
- [check-extension.test.ts](../../../scripts/check-extension.test.ts): tests for the script itself.
- [extension-disabled-commands.txt](../../../scripts/extension-disabled-commands.txt): backend commands the IDE deliberately does not handle, with a reason for each.

## How it works

`npm run check:extension` clones null-ide `main` into a temp folder, or uses a checkout given with `--ide <path>`. It points the extension's `app/` at this repo, builds and tests it, and writes nothing to either repo. It also compares the backend commands the frontend's `tauri.ts` invokes with the commands the extension handles. A command in neither list fails the check, and a command in the disabled list fails visibly in the IDE with "Not available in this editor".

## Invariants and gotchas

- Run it before pushing any change under `src/` that touches the editor, `src/embed/`, `src/lib/tauri.ts`, or a backend command the editor calls.
- It needs network access and is slow.
- To disable a command in the IDE, add it to the disabled list with a reason. Do not add it just to make the check pass.
- CI runs this only on pull requests. Pushes to `main` are not checked automatically.

## Why

The editor is embedded from a pinned commit of this repo, so the IDE is a second consumer that the local tests do not see. Checking the backend command list in the same step means a new command cannot reach the IDE unhandled. The embed design is in [embed](../cli-agents/embed.md) and [IDE extension](../cli-agents/ide-extension.md).

## Tests

Run `npm run check:extension` for the full check, optionally with `-- --ide <path to a null-ide checkout>`. Run `npx vitest run scripts/check-extension.test.ts` to test the script itself.
