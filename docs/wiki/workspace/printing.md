# Export to PDF and printing

## Summary

File > Export to PDF and File > Print are separate commands. Each opens a small dialog with a live preview of the paginated A4 pages and independent switches for page number, title and date. Export asks where to save and writes the PDF directly. Print asks for a printer and prints silently. Neither shows the browser's own print window.

## Where

- [printing.rs](../../../src-tauri/src/commands/printing.rs): `export_pdf`, `print_document`, `list_printers`, and the fixed print settings.
- [usePrintPreview.ts](../../../src/hooks/usePrintPreview.ts): Paged.js wiring for the preview.
- [printMount.ts](../../../src/lib/printMount.ts), [printPreviewCss.ts](../../../src/lib/printPreviewCss.ts): the print mount and the `@page` CSS.
- [ExportPdfDialog.tsx](../../../src/components/ExportPdfDialog.tsx), [PrintDialog.tsx](../../../src/components/PrintDialog.tsx).

## How it works

The note's rendered DOM is cloned and paginated by Paged.js with an `@page` stylesheet built from the three switches. The dialog shows that result as the preview. On Export, after the save dialog returns a path, the note is paginated again into a bare `#print-root` appended to `body`. A `body.printing` class hides `#root` and the dialog, WebView2's `PrintToPdf` runs, and the mount is removed in a `finally`. Print shares the same mount step.

## Invariants and gotchas

- WebView2's own header and footer stay off. They are one switch for date, title, URL and page number together, so they cannot be controlled per field.
- Paged size is A4 with 20 mm margins in the CSS, and A4 with zero margins on the WebView2 side. They must match or the printer rescales or splits pages.
- Pass the `@page` CSS to `Previewer.preview()` as an argument. A `<style>` left in `<head>` is never parsed by Paged.js and can shrink the printable area.
- Tear the previous `Previewer` down before a new one (stop the chunker, remove pages, destroy the polisher), or its resize observers throw on emptied pages.
- Paged.js does not read `break-after: avoid` from CSS. Keep-with-next is set as data attributes on the clone. It drops whitespace-only text nodes in a split block, so each gets a zero-width space.
- The preview container and the print mount pin the same `font` and `color`, or the two paginate differently. The mount is measured at the origin, never parked off-screen.
- `usePrintPreview` returns a callback ref, because Radix portals mount after the hook's first effect.
- The COM and spooler calls need a live webview and printers, so those Rust tests are `#[ignore]`d.

## Why

The first version used `window.print()`, which only became a PDF if the user picked the right printer, carried Chromium's header and footer, and had no key binding. Paged.js gives page numbers, a real preview and proper fragmentation. Printing from the dialog itself was dropped because undoing its fixed positioning, centring, `translate` and overlay in `@media print` was patched repeatedly and still misplaced pages (content shifted about 300 px left). A hidden second webview was rejected as disproportionate. Letter size was removed rather than made optional. Print margin and paper pickers and saved preferences were left out.

Sources: [better-printing-design.md](../../specs/better-printing-design.md), [export-pdf-print-mount-design.md](../../specs/export-pdf-print-mount-design.md), [better-printing.md](../../plans/better-printing.md), [print-preview-paged-js.md](../../plans/print-preview-paged-js.md).

## Tests

- `npx vitest run src/lib/printMount.test.ts src/lib/printPreviewCss.test.ts src/hooks/usePrintPreview.test.tsx src/components/PrintDialog.test.tsx`. Paged.js is mocked, because jsdom cannot lay out pages.
- Real pagination is checked by [print-export-pdf.e2e.ts](../../../e2e/specs/print-export-pdf.e2e.ts) and [print-preview-fix.e2e.ts](../../../e2e/specs/print-preview-fix.e2e.ts). Check the result with `pdfinfo` (595x842 pt) and rendered pages.
