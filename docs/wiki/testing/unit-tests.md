# Unit tests

## Summary

The fast checks that run on every change: the logic of the editor, the store, the PDF and Markdown helpers and the dialogs, each tested with its own small test file. They run in a few seconds on a developer machine and need no app window. A failing unit test names the function that broke.

## Where

- [vite.config.ts](../../../vite.config.ts): the Vitest `test` block (jsdom, setup file, coverage include).
- [test-setup.ts](../../../src/test-setup.ts): shared setup for every test (jest-dom, Testing Library timeouts, a desktop platform mock, jsdom gaps such as `elementFromPoint`).
- Test files sit beside the code they test, for example [markdownRoundTrip.test.ts](../../../src/editor/extensions/markdownRoundTrip.test.ts) and [ErrorLogDialog.test.tsx](../../../src/components/ErrorLogDialog.test.tsx).

## How it works

`npm test` runs `vitest run` once and exits. The config defines three projects:

- `app`: everything under `src/` except the embed bundle.
- `embed`: `src/embed/**`, which resolves Tauri and the cut modules the way the embed bundle does.
- `embed-graph`: [graph.test.ts](../../../src/embed/graph.test.ts), which runs a real bundle in Node and so skips the DOM setup.

Tests use `jsdom`, so they see a DOM but no WebView. Anything that needs real Tauri commands, real file I/O or real layout is out of reach here; see [end-to-end tests](e2e-tests.md).

## Invariants and gotchas

- Mock Tauri at the boundary. Calls to `@tauri-apps/*` are not real in jsdom, and the shared setup only mocks the OS plugin.
- `jsdom` has no `elementFromPoint`, so ProseMirror click handling needs the stub in the setup file. Do not remove it to make a test "more realistic".
- Testing Library waits 4 s, not 1 s, because the suite runs in parallel on a loaded CI runner.
- Some suites flake under a loaded runner (the config notes the ReviewSession tests). A flake is reported, not silenced by retries.
- Run vitest from an uppercase drive-letter path on Windows, or every suite fails at `describe`.

## Why

One Vitest config with the setup file in `src/` keeps each test file to its own behaviour. Running the embed bundle in a separate project means a change that breaks the host integration fails here, not later in the Null IDE. The reasoning for choosing Vitest and jsdom is in [tech-stack-design.md](../../../docs/specs/tech-stack-design.md).

## Tests

Run `npm test`. For coverage run `npm run test:coverage`; there is no enforced threshold. The corpus idempotence check is an opt-in part of this run, described in [Markdown round-trip corpus](markdown-round-trip-corpus.md).
