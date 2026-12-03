# Embedded editor

## Summary

The note editor without the app shell, so another program can host it on a page. The Null IDE is the one host today: it shows the same editor inside the IDE, with the IDE supplying the file access and the dialogs.

## Where

- [src/embed/index.tsx](../../../src/embed/index.tsx): `mountEditor(element, host, options)`, the public entry
- [src/embed/host.ts](../../../src/embed/host.ts): the `EditorHost` contract (backend commands, change callback, dialogs)
- `src/embed/stubs/`: stand-ins for app modules that the embed does not ship
- `src/embed/tauri/`: the Tauri package replacements
- [vite.embed.config.ts](../../../vite.embed.config.ts): the build config, the `CUT` table and `embedPlugins()`
- [src/embed/graph.test.ts](../../../src/embed/graph.test.ts): the bundle guard
- [src/embed/mountEditor.test.tsx](../../../src/embed/mountEditor.test.tsx): mount test

## How it works

`npm run build:embed` builds `src/embed/` with `vite.embed.config.ts`. A host page builds from its own folder and adds `embedPlugins()` to its Vite config. The config aliases each `@tauri-apps/*` import to a file in `src/embed/tauri/`, and it swaps the app modules listed in `CUT` for the files in `src/embed/stubs/`.

The host passes a `backend` object of named commands, an `onChange(content)` callback that receives the whole file after each edit, and `openNote`, `openUrl`, `confirm`, `message` and `showError`. A command the host does not provide fails visibly in the host.

## Invariants and gotchas

- **A command the editor newly needs must be added in two places:** the host's backend, and the stand-ins in `src/embed/tauri/` if it is a Tauri export. Otherwise the host fails at the call.
- **`graph.test.ts` fails if a removed module or a real Tauri package gets back in.** Read its failure before weakening the `CUT` table.
- **`onChange` receives the whole file, frontmatter included.** The host saves it as-is.
- **One editor per page.** `host.ts` keeps a single module-level host. Two editors sharing one page would need it keyed by mount.
- **The embed is not the app.** Anything the stubs replace (the quick note, the code runner, the spellcheck client) behaves differently there. Check the stub before assuming parity.
- **The IDE builds this from a pinned commit.** A change here can break the IDE without a local failure; see [ide-extension.md](ide-extension.md).

## Why

- **One editor, two hosts.** The IDE needs the editing experience, not the app shell. A separate build keeps the app's dependencies (Tauri, pdfium, the watcher) out of the IDE bundle. The config comment records the decision as TorresVisual/null-ide#163. There is no separate spec for the embed; the rationale is that comment and `CLAUDE.md`.
- **Host supplies the backend.** The editor stays unaware of where files live, so the IDE can decide its own storage and dialogs. ([host.ts](../../../src/embed/host.ts) documents the contract.)
- **Stubs rather than feature flags.** Removing modules at build time keeps the embed from carrying dead code paths into the IDE bundle, and the guard test makes that a checked property.

## Tests

- `npm test` runs `src/embed/graph.test.ts` (bundle contents) and `src/embed/mountEditor.test.tsx` (mount through the public entry).
- `npm run build:embed` must succeed; it runs `tsc` first.
- For a change that reaches the IDE, run `npm run check:extension` as described in [ide-extension.md](ide-extension.md).
