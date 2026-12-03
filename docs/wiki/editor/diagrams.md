# Diagrams and plots

## Summary

Three ways to draw in a note. **Mermaid** blocks render a diagram from text. **Plot** blocks draw function graphs from a short spec. **Diagram** blocks open a full Excalidraw editor for boxes and connectors that stay attached, and show a static preview in the note. Freehand sketching is [ink](../ink/index.md).

## Where

- [MermaidBlock.tsx](../../../src/editor/extensions/MermaidBlock.tsx), [mermaidTemplates.ts](../../../src/lib/mermaidTemplates.ts).
- [PlotBlock.tsx](../../../src/editor/extensions/PlotBlock.tsx), [plot.ts](../../../src/lib/plot.ts).
- [DiagramBlock.tsx](../../../src/editor/extensions/DiagramBlock.tsx), [DiagramEditorOverlay.tsx](../../../src/editor/extensions/DiagramEditorOverlay.tsx), [diagramAppState.ts](../../../src/editor/extensions/diagramAppState.ts), [diagram.ts](../../../src/lib/diagram.ts), [diagrams.rs](../../../src-tauri/src/commands/diagrams.rs).

## How it works

Mermaid loads lazily on the first block that renders (about 700 KB). Plot parses its source and samples it into SVG, no library. A diagram is stored beside the note as `Note.diagrams/diagram-<id>.excalidraw` (the editable scene) and `.svg` (the cached render the note shows), mirroring how ink sidecars work. The SVG is regenerated only when the editor closes. Editing is click-to-open, so a long note never mounts many interactive canvases.

## Invariants and gotchas

- Two files per diagram because an Excalidraw scene holds editing-only state (selection, groups, bound ids) that an SVG cannot; the scene is the source of truth.
- Sidecars live inside the workspace, so they sync with the note ([storage boundary](../storage/index.md)).
- Must work fully offline: no CDN for fonts or the editor.
- Mermaid blocks have no image file, so they cannot be [occlusion](images.md) sources.
- Diagram blocks are excluded from spellcheck.

## Why

Ink shapes were thought enough for box-and-arrow figures, but they are independent strokes: moving a box leaves its arrows behind. Excalidraw was added as a third option, not a replacement; Mermaid stays for diagrams typed as code, ink for sketching. draw.io import, live collaboration and always-on inline canvases were left out.

## Tests

[MermaidBlock.test.tsx](../../../src/editor/extensions/MermaidBlock.test.tsx), [PlotBlock.test.tsx](../../../src/editor/extensions/PlotBlock.test.tsx), [diagramBlockMount.test.tsx](../../../src/editor/extensions/diagramBlockMount.test.tsx), [diagramAppState.test.ts](../../../src/editor/extensions/diagramAppState.test.ts). Run: `npm test`.

Absorbed: `interactive-diagram-editor` spec and plan.
