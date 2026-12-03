# Import modes: Markdown and Pages

## Summary

Importing a PDF makes a new note in one of two modes. **Markdown** converts the PDF's text into an editable note, with equations as LaTeX and figures as images. **Pages** keeps each page as a picture you can draw over. A scan has no text to convert, so the app offers Pages instead. You can pick the mode per import, and the app remembers the last choice.

## Where

- [commands/pdf.rs](../../../src-tauri/src/commands/pdf.rs): `pdf_has_text_layer`, `import_pdf_markdown`, `import_pdf_pages`, `find_pdf_page`, `ensure_pdf_dir`.
- [ImportButton.tsx](../../../src/components/ImportButton.tsx), [ImportModeDialog.tsx](../../../src/components/ImportModeDialog.tsx): picker, mode choice, note creation.
- [usePdfImport.ts](../../../src/pdf/usePdfImport.ts), [types.ts](../../../src/pdf/types.ts): file picker, progress events.
- [renderer.rs](../../../src-tauri/src/pdf/renderer.rs): `render_pages`, page PNGs.

## How it works

1. The picker returns one or more PDFs; the dialog chooses a mode (`pdfImportMode` setting is the default).
2. **Markdown:** `pdf_has_text_layer` runs first. No text layer means the scan prompt, and no note is created. Otherwise `import_pdf_markdown` returns Markdown plus the raw image bytes ([figures](images.md)). The note is created, then images are written and the placeholders replaced.
3. **Pages:** `import_pdf_pages` renders every page to PNG in `NoteName.pdf/` and emits `pdf://progress`. The note holds one `pdf-page` fence per page ([page block](../editor/ink-and-pdf-blocks.md), [drawing on it](../ink/pdf-page-drawing.md)).
4. Pages also writes `text.txt` beside the images, pages separated by form feed. Reindex reads it, so a Pages note is searchable; `find_pdf_page` returns the first page containing a term.

## Invariants and gotchas

- Convert before creating the note. A PDF that fails must leave nothing behind.
- `import_pdf_markdown` writes no files and takes no note path, for that reason.
- Text extraction for `text.txt` is best effort. A real scan still gets its pages, just not searchable.
- The `NoteName.pdf/` sidecar sits inside the workspace, so pages travel with the note ([storage boundary](../storage/index.md)).
- pdfium is synchronous; all of it runs in `spawn_blocking`.

## Why

The first plan was an OCR pipeline (Tesseract for text, a bundled Python model for equations, about 500 MB). It was dropped: a typeset PDF already carries its text, so reading it is exact, where recognising pixels is a guess and ships a huge model. Scans are the case it cannot serve, hence Pages mode as the fallback rather than OCR.

## Tests

[usePdfImport.test.ts](../../../src/pdf/usePdfImport.test.ts), [ImportButton.test.tsx](../../../src/components/ImportButton.test.tsx), unit tests in [commands/pdf.rs](../../../src-tauri/src/commands/pdf.rs). Run: `npm test`, `cargo test` (from `src-tauri/`).
