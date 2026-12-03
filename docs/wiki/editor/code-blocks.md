# Code blocks

## Summary

Fenced code gets syntax highlighting, a toolbar (language, copy, run, format, open in IDE), code-friendly Tab, Enter and bracket handling, and Ctrl+F search inside the block. `src/main.cpp:58` in text is a link that opens the file at that line in your editor.

## Where

- [CodeBlockEditor.ts](../../../src/editor/extensions/CodeBlockEditor.ts), [CodeBlockToolbar.ts](../../../src/editor/extensions/CodeBlockToolbar.ts), [CodeBlockSearch.ts](../../../src/editor/extensions/CodeBlockSearch.ts), [CodeBlockOpenInIde.ts](../../../src/editor/extensions/CodeBlockOpenInIde.ts), [pseudocodeLanguage.ts](../../../src/editor/extensions/pseudocodeLanguage.ts).
- [CodeBlockRun.ts](../../../src/editor/extensions/CodeBlockRun.ts) and [code_run.rs](../../../src-tauri/src/commands/code_run.rs); [code_format.rs](../../../src-tauri/src/commands/code_format.rs), [codeFormat.ts](../../../src/lib/codeFormat.ts).
- [CodeLink.ts](../../../src/editor/extensions/CodeLink.ts), [codeLinks.ts](../../../src/lib/codeLinks.ts), [editor_launch.rs](../../../src-tauri/src/commands/editor_launch.rs).

## How it works

Highlighting is `lowlight` with a registered `pseudocode` language. **Run** sends the block to the backend: each run gets a client-generated run ID and its own temp dir (the first run in a note asks for confirmation, remembered per note), streams output chunks as events, accepts stdin and can be stopped. **Format** shells out with note text on stdin only: `clang-format` for C/C++/Java, `black` for Python; JSON is formatted in the frontend. A result is applied in one transaction only if the block is unchanged since the click.

Code links need two forms (`path:line`, `path#Lstart-Lend`); a path needs a separator and an extension. Existence is checked by the backend, batched and cached; a link to a missing file is inert, one whose line text has drifted since indexing shows an amber dashed underline.

## Invariants and gotchas

- Process rules are structural: no shell, argv tokenised before substituting `{file}`/`{line}`, paths only plain forward-relative inside the workspace. Read [commands/CLAUDE.md](../../../src-tauri/src/commands/CLAUDE.md) before touching launch or run code.
- The formatter program is a fixed table by language, never from the note or frontend.
- Run and Format are hidden on mobile and web. Run is gated by confirm-per-note.
- Prefer a missed code link to a false positive (`Analysis 2:`, `10:30`).

## Why

Run has no sandbox: the terminal already executes anything, so a sandbox would only appear to protect. Containers and WASM were rejected as heavy dependencies; a global toggle was rejected for confirm-per-note. Format uses PATH tools over bundled binaries (tens of MB per platform). Code links make notes about code reach the code; the editor command is configurable, not hardcoded.

## Tests

[codeLink.test.ts](../../../src/editor/extensions/codeLink.test.ts), [CodeBlockRun.test.ts](../../../src/editor/extensions/CodeBlockRun.test.ts), [codeBlockFormat.test.ts](../../../src/editor/extensions/codeBlockFormat.test.ts), [codeBlockToolbar.test.ts](../../../src/editor/extensions/codeBlockToolbar.test.ts), [codeBlockSearch.test.ts](../../../src/editor/extensions/codeBlockSearch.test.ts). Run: `npm test`; `cargo test` for the backend.

Absorbed: `code-execution`, `code-formatter`, `code-deep-links` specs and the `code-execution` plan.
