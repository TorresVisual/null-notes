# Read mode, edit mode and quick notes

Covers how a note opens on a phone (read-only by default), the pencil and Done controls, and the + button that starts a quick note.

## Summary

Opening a note on a phone never raises the keyboard. The note is read-only: scrolling and tapping do not start an edit. A pencil button in the lower right enters edit mode, which brings up the keyboard and a phone-sized toolbar above it. Done leaves edit mode. The + button makes a new note named `Quick note YYYY-MM-DD HH-MM` and opens it already in edit mode. If you leave it with nothing typed beyond the generated heading, the file is deleted.

## Where

- [`mobileEdit.ts`](../../../src/store/mobileEdit.ts): the Zustand store holding the one path currently in edit mode.
- [`useMobileEditMode.ts`](../../../src/editor/useMobileEditMode.ts): calls `editor.setEditable()` on the existing editor instance.
- [`useQuickNote.ts`](../../../src/hooks/useQuickNote.ts): creates the quick note and `discardIfUntouched`.
- [`NoteEditor.tsx`](../../../src/editor/NoteEditor.tsx): wires the mode into the editor.
- [`EditorToolbar.tsx`](../../../src/editor/toolbar/EditorToolbar.tsx): reads `isMobile()` to show the phone toolbar.
- [`MobileShell.tsx`](../../../src/components/MobileShell.tsx): the + button on Home and Notes.

## How it works

Read and edit are UI state only. `useMobileEditMode` flips TipTap's editability on the one editor instance, so the note buffer, the save path and the watcher do not change. Every route into a note (Notes, Search, Home cards, wiki-links, app resume) opens it in read mode. Only + opens in edit mode.

The + button creates the file in the folder being browsed, or the workspace root. The name keeps the time in the title, with a hyphen, because the backend turns `:` into `-` in filenames. The title is not renamed from the first line, since a note's title is its filename and a rename would break the one-buffer-per-path rule, wiki-links, sidecars and the index.

Interactive content still works in read mode: task checkboxes write through the normal save path, links and wiki-links navigate, and an ink block opens. Each is checked separately.

## Invariants and gotchas

- Reading must never place a caret or raise the keyboard.
- A mode switch must never lose or overwrite text. Read/edit does not create a second copy of the content, so it does not race the save path.
- The quick note is deleted only when it is untouched. Do not delete a note that has any user text.
- There is no per-note memory of the last mode. Each open starts in read mode.
- The phone toolbar is a subset of the desktop strip. Which actions it keeps is decided in code, not in the spec.
- Keyboard handling for the toolbar is open: the spec left "how the toolbar rides the keyboard" to the builder, and iOS keyboard behaviour is unverified.

## Why

The rejected alternatives were focus-driven editing (every tap while reading places a caret and raises the keyboard) and tap-to-edit (a scroll misread as a tap starts an accidental edit). The explicit toggle keeps reading safe and costs one check per interactive element. The quick note is named by time rather than by first line so that a note's name never changes under the editor.

Sources: [mobile-jot-and-review-design.md](../../specs/mobile-jot-and-review-design.md), [mobile-jot-and-review.md](../../plans/mobile-jot-and-review.md).

## Tests

- `npx vitest run src/store/mobileEdit.test.ts src/hooks/useQuickNote.test.tsx` covers the store and the discard rule.
- `npx vitest run src/editor` covers the editor-side behaviour. Mount tests that depend on the editor use `useEditor`, so ReactNodeView content renders.
- Device check: each step names what to look at on a phone or emulator. Touch cannot be driven by `e2e-verify` or `ui-preview`.
