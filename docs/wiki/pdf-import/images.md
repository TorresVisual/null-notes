# Figures and images

## Summary

Pictures embedded in the PDF appear in the converted note, in the right place between the surrounding paragraphs. They are stored in the note's assets folder.

## Where

- [extract.rs](../../../src-tauri/src/pdf/extract.rs): page-object pass, `PdfPageObject::Image`.
- [layout.rs](../../../src-tauri/src/pdf/layout.rs): `Inline::ImageRef`, `Block::Image`.
- [models.rs](../../../src-tauri/src/pdf/models.rs): `PdfMarkdownImport` (Markdown plus image list).
- [ImportButton.tsx](../../../src/components/ImportButton.tsx): writes assets and swaps placeholders.
- [NoteImage.tsx](../../../src/editor/extensions/NoteImage.tsx), [images.md](../editor/images.md): the editor node.

## How it works

`extract` reads each embedded raster image's processed bitmap and page bounds. Each becomes a synthetic one-image `Line` at the image's vertical centre, appended to the page's lines and sorted by `y` before `group_blocks`. Markdown carries placeholders (`![](pdf-image://0)`). The frontend creates the note, writes each image through `write_note_asset` into `NoteName.assets/`, and replaces each placeholder with the URL-encoded real path ([import flow](import-modes.md)).

## Invariants and gotchas

- Placeholders must each appear exactly once in the Markdown.
- An image pdfium cannot decode is skipped, not fatal.
- On a multi-column page an image goes to the region containing its horizontal centre.
- Every raster image is kept, including small repeated logos. No size filter, by choice.
- Alt text is empty; PDFs of this kind carry none.
- Vector figures (matplotlib, TikZ) are not extracted. They have no raster to take; capturing one means rendering and cropping a page region.

## Why

The importer converts before creating the note, so a failed PDF leaves nothing behind. Writing assets from Rust would need the note first and regress that. Returning bytes plus placeholders keeps the Rust command file-free and reuses the existing asset writer and the plain image Markdown round-trip, so the editor needed no change.

## Tests

Pure line and block logic is covered in [layout_tests.rs](../../../src-tauri/src/pdf/layout_tests.rs): an image line between two text lines lands between them. Extraction itself needs pdfium and was checked against a real PDF with an image between two paragraphs. Run: `cargo test` from `src-tauri/`.
