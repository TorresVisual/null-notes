# The rich editor

## Summary

Notes open in a WYSIWYG editor: headings, lists, maths, tables, code and drawings render in place while you type. A Source button swaps it for a plain Markdown text box; both edit the same file. On a phone the editor starts read-only and an Edit button turns editing on.

## Where

- [NoteEditor.tsx](../../../src/editor/NoteEditor.tsx): mounts TipTap, the toolbar, the block handle and the spell menu.
- [extensions/index.ts](../../../src/editor/extensions/index.ts): the one list of extensions the editor loads (`coreExtensions`, `extensionsFor(path)`).
- [RawEditor.tsx](../../../src/editor/RawEditor.tsx): the Source view, a `<textarea>` with native spellcheck.
- [EditorStatusBar.tsx](../../../src/editor/EditorStatusBar.tsx), [useMobileEditMode.ts](../../../src/editor/useMobileEditMode.ts), [MobileEditToggle.tsx](../../../src/editor/MobileEditToggle.tsx).
- [embed/index.tsx](../../../src/embed/index.tsx): the same editor without the app shell, mounted by a host page (Null IDE).

## How it works

`NoteEditor` builds a TipTap editor from `extensionsFor(notePath)`. Content comes from the note's shared buffer ([editor groups](editor-groups.md)); an edit goes through [block saving](block-saving.md) to become new text, never through `getMarkdown()`. Markdown parse and serialise are per node ([round trip](markdown-roundtrip.md)).

Key handling that must beat `ListKeymap` lives in `editorProps` (`buildEditorProps`), not in an extension, because ProseMirror consults direct props first.

The embed build swaps app modules for stand-ins; see `CLAUDE.md` for `npm run check:extension`.

## Invariants and gotchas

- `@tiptap/core` and `@tiptap/pm` are pinned via `overrides`; a second copy makes every `Editor` type nominally distinct.
- A key-behaviour test must mount with the same `editorProps`, or it tests an editor the app never builds.
- A `ReactNodeViewRenderer` node only shows its React content under `useEditor`/`EditorContent`; a bare `new Editor()` shows the `renderHTML` fallback.
- A new node that renders non-prose text goes into `NON_PROSE_NODES` ([spellcheck](spellcheck.md)).
- A programmatic `setContent` is not a user edit: it is flagged so it is not saved back.
- `editorProps` attributes are re-applied on every state update; change them with `setOptions`, never by hand on the DOM.
- The options `NoteEditor` passes to `useEditor` keep their identity across renders: a changed one redraws the whole view, which on every keystroke makes a large note lag.

## Why

Plain `.md` files are the storage, so the editor is a view onto text, not a document format of its own. The Source view stays because some Markdown has no faithful rich form ([source-only blocks](source-only-blocks.md)).

## Tests

[NoteEditor.test.tsx](../../../src/editor/NoteEditor.test.tsx), [RawEditor.test.tsx](../../../src/editor/RawEditor.test.tsx), [mobileEditMode.test.tsx](../../../src/editor/mobileEditMode.test.tsx), [mountEditor.test.tsx](../../../src/embed/mountEditor.test.tsx). Run: `npm test`.
