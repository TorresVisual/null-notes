# PDF import

Covers the PDF-to-Markdown pipeline, maths reconstruction, regression policy.

- [Import modes: Markdown and Pages](import-modes.md): the two import paths, scan detection, searchable pages.
- [Pipeline structure and pdfium rules](pipeline-structure.md): modules, the pdfium-free rule, synthetic characters, binding.
- [Reading order and page furniture](reading-order.md): columns and page numbers.
- [Equations as LaTeX](maths-glyphs.md): face classification and glyph identification.
- [Fractions](fractions.md): ruled fractions, fraction sums, bar-less pairs.
- [Matrices, vectors and cases](matrices-and-cases.md): bracket reconstruction and the maths guards.
- [Tables](tables.md): GFM tables from aligned text.
- [Lists and sub-parts](lists.md): markers, numbering, nesting.
- [Figures and images](images.md): raster images in reading order.
- [Exercise splitting](exercise-splitting.md): Split Into Tasks and the solution scaffold.
- [Frozen pipeline and regression policy](regression-policy.md): the corpus, golden files, diagnostics.
- [pdfium on iOS and Android](pdfium-on-mobile.md): bundling and binding on phones.

The editor side of imported pages is [here](../editor/ink-and-pdf-blocks.md); drawing on them is [here](../ink/pdf-page-drawing.md).
