# End-to-end tests

## Summary

Automated runs of the real compiled `null-notes.exe`, driven the way a user would click through it: open a workspace, create a note, type, check that the file on disk changed. They catch what unit tests cannot: a broken save path, a native dialog that never appears, a layout that clips. They are slow and run on demand, not on every change.

## Where

- [e2e/wdio.conf.ts](../../../e2e/wdio.conf.ts): WebdriverIO and the Tauri service, the app binary path and the startup arguments.
- `e2e/specs/`: one `*.e2e.ts` file per feature (about 38 specs).
- [fixtureWorkspace.ts](../../../e2e/fixtureWorkspace.ts), [promptDialog.ts](../../../e2e/promptDialog.ts), [sidebar.ts](../../../e2e/sidebar.ts): shared helpers for the workspace, the native prompt and the sidebar menus.
- [screenshot.ts](../../../e2e/screenshot.ts): saves screenshots to `e2e/.artifacts/`.
- The authoring guide is [e2e-verify SKILL.md](../../../.claude/skills/e2e-verify/SKILL.md).

## How it works

`npm run test:e2e` first rebuilds the app in debug mode (`tauri build --debug`), so the binary loads the bundled frontend rather than the Vite dev server. Then WebdriverIO starts `tauri-driver`, which wraps Edge's WebDriver, and launches the binary with `--workspace <fixture>`. The app opens that folder directly, skipping the picker. Specs drive the DOM and then read files from disk.

Every spec shares one fixture folder at a fixed path. A spec deletes the files it asserts on at the start of its own test.

## Invariants and gotchas

- Assert on the file on disk, not only on the DOM. A DOM check passes even when the save never reached the disk.
- The native folder picker and `window.prompt()` are outside the DOM. Use the helpers in `promptDialog.ts`, not ad hoc WebDriver alert calls.
- Save is debounced. Wait for the file to change, do not sleep for a fixed time.
- A test that fails once and passes on retry is driver timing noise (`mochaOpts.retries`). A test that fails every time is a real bug.
- Not run in CI. A smoke set once gated `v*` tags but was removed: the app never came up under the driver on `windows-latest`.

## Why

The app is a native WebView2 window, which Playwright's Electron driver cannot attach to. `tauri-driver` with WebdriverIO drives the real `.exe` through the standard WebDriver protocol. The `--workspace` argument was added for this purpose and is also a real command-line entry point. The full reasoning, and the rejected alternatives, are in [e2e-testing-design.md](../../../docs/specs/e2e-testing-design.md) and the build log in [e2e-testing.md](../../../docs/plans/e2e-testing.md).

## Tests

Run the whole suite with `npm run test:e2e`, or one spec with `npm run test:e2e -- --spec e2e/specs/<name>.e2e.ts`. The first run installs `tauri-driver` and the matching `msedgedriver`. Read [e2e/README.md](../../../e2e/README.md) for the setup notes. Accessibility and visual baselines are covered in [Accessibility and visual baselines](accessibility-and-visual-baselines.md).
