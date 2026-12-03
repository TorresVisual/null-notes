# Toolbar and slash menu

## Summary

One toolbar sits above the editor. It shows text formatting, Insert (ink, equation, table, code, callout) and the exercise-sheet commands. While an ink canvas is active the toolbar becomes the ink toolbar instead. Typing `/` opens a menu to insert any block.

## Where

- `src/editor/toolbar/`: `EditorToolbar.tsx`, `TextFormatGroup.tsx`, `InsertGroup.tsx`, `SheetGroup.tsx`, `InkToolGroup.tsx`, `MobileToolbarItems.tsx`.
- [SlashCommands.tsx](../../../src/editor/extensions/SlashCommands.tsx): the `COMMANDS` list.
- [SymbolPalette.tsx](../../../src/editor/extensions/SymbolPalette.tsx), [SmartSymbols.ts](../../../src/editor/extensions/SmartSymbols.ts).
- [ToolbarSettings.tsx](../../../src/components/ToolbarSettings.tsx).

## How it works

Groups show by context: Ink when a canvas is active (alone, it is too wide to share), otherwise Text, Insert and Sheet; in a code block the language select replaces Text. Ink tool, pens and eraser state live in the global ink store (`src/store/ink.ts`); strokes, selection, ruler and zoom stay per canvas. Colour and size are not state: they come from the active pen.

Every block type must be reachable from the slash menu. `SmartSymbols` turns `->` and similar into symbols in prose only, never inside code or maths.

## Invariants and gotchas

- A slash command that needs input and is cancelled must leave the typed `/text` untouched.
- Each new block type needs a `COMMANDS` entry, or it is unreachable from the UI.
- Smart symbols must not fire in code or maths: `!=`, `<=` are literal there and the LaTeX pipeline reads them.
- "Am I the active canvas" cannot be a sticky ref: with several canvases mounted each would stay active. The active canvas is cleared when the text selection moves into prose (`selectionUpdate`).
- Zoom is per canvas and deliberately not persisted.

## Why

A six-exercise sheet carried six identical ink toolbars, though the state was already global. One bar removed the duplication and gave the app its first place for editor controls (formatting, insertion, sheet commands) that were previously keyboard-only. The slash pass added entries for block maths, table, Info and Important callouts, which the editor loaded but could not create.

## Tests

[editorToolbar.test.tsx](../../../src/editor/toolbar/editorToolbar.test.tsx), [textFormatGroup.test.tsx](../../../src/editor/toolbar/textFormatGroup.test.tsx), [insertGroup.test.tsx](../../../src/editor/toolbar/insertGroup.test.tsx), [sheetGroup.test.tsx](../../../src/editor/toolbar/sheetGroup.test.tsx), [mobileToolbar.test.tsx](../../../src/editor/toolbar/mobileToolbar.test.tsx), [smartSymbols.test.ts](../../../src/editor/extensions/smartSymbols.test.ts).

Absorbed: `universal-editor-toolbar` and `editor-feel` specs and plans. Ink tools: [ink area](../ink/index.md).
