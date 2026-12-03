# Feature cuts on phones

Covers the three desktop features hidden on iOS and Android: the code-block Run button and output panel, "Open in IDE", and the terminal.

## Summary

Some desktop features need a mechanism a phone does not have. A code block on a phone shows its code, any output already pinned to the note, and nothing that would run. There is no Run button, no output panel and no "Open in IDE" button. The terminal cannot be opened from the toolbar, the menus or the keyboard shortcut. Nothing shows an error: the controls are simply not there.

## Where

- [`CodeBlockRun.ts`](../../../src/editor/extensions/CodeBlockRun.ts): returns an empty decoration set when `isMobile() || isWeb()`, so no Run button or output panel is drawn.
- [`CodeBlockOpenInIde.ts`](../../../src/editor/extensions/CodeBlockOpenInIde.ts): the same gate for "Open in IDE".
- [`CodeBlockToolbar.ts`](../../../src/editor/extensions/CodeBlockToolbar.ts): the per-block toolbar, which already shows Run only for runnable languages.
- [`Layout.tsx`](../../../src/components/Layout.tsx): the `toggle-terminal` command returns early when `mobile` or `isWeb()` is true.
- [`MobileShell.tsx`](../../../src/components/MobileShell.tsx): the command palette button in the top bar is the only path to commands on phones.
- Desktop-side subprocess code: [`code_run.rs`](../../../src-tauri/src/commands/code_run.rs), [`editor_launch.rs`](../../../src-tauri/src/commands/editor_launch.rs), `terminal.rs` under `src-tauri/src/commands/`.

## How it works

The cuts are decorations or render gates at the exact point where each affordance is built, not a new mechanism. Each one adds a second condition to a check that already exists for the code-block toolbar. The Rust commands are not changed. They already compile for the mobile targets, so the gap was frontend only.

The terminal is cut at the command itself, not just at its entry points. A physical keyboard can send the toggle shortcut without going through a menu, so the guard in `Layout.tsx` is what actually stops it.

## Invariants and gotchas

- Hide, do not show-and-fail. A disabled control that errors on tap is a bug.
- Pinned output is note content, so it still renders on a phone. Only the act of running is cut.
- Guard the command handler too. The toolbar and menu guards alone do not stop the keyboard shortcut.
- `isWeb()` is also checked in the code-block gates. The browser build has no subprocess either, so these cuts apply there too.
- Code-run history and pinned-output viewing stay in scope on phones.

## Why

iOS's App Sandbox does not allow spawning arbitrary child processes, and no Python or C++ toolchain is on the device. Android has the same practical limit for this app. A showing-but-failing control would be worse than none, so the cut is structural and visible only as the absence of the controls. The spec records these as structural, not stylistic, cuts.

Sources: [mobile-app-design.md](../../specs/mobile-app-design.md) (Feature cuts), [mobile-feature-cuts.md](../../plans/mobile-feature-cuts.md), [code-execution-design.md](../../specs/code-execution-design.md).

## Tests

- `npx vitest run src/editor/extensions/CodeBlockRun.test.ts src/editor/extensions/codeBlockOpenInIde.test.ts src/editor/extensions/codeBlockToolbar.test.ts` covers the gating.
- The terminal guard is covered by the `Layout` command path. Check by hand that the keyboard shortcut does nothing on a phone build.
