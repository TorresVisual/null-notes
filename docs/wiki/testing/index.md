# Testing

Covers unit, end-to-end and extension checks, and how to run them.

- [Unit tests](unit-tests.md): Vitest and jsdom, the `npm test` projects and the shared setup.
- [End-to-end tests](e2e-tests.md): the real `null-notes.exe` driven with WebdriverIO, and the fixture workspace.
- [Accessibility and visual baselines](accessibility-and-visual-baselines.md): axe-core rules and the settings-dialog pixel diff.
- [Markdown round-trip corpus](markdown-round-trip-corpus.md): the regression cases for Markdown that changed on save, and the optional corpus check.
- [Course fixture](course-fixture.md): the sample course workspace shared by Rust and Vitest tests.
- [Rust tests, fuzzing and benchmarks](rust-tests-fuzz-and-bench.md): `cargo test`, the two fuzz targets, the 2,000-note timing test and coverage.
- [PDF corpus check](pdf-corpus-check.md): converting the maintainer's sheets and reading the output against hand-made notes.
- [Note generation eval](note-eval.md): scoring generated notes against a recorded baseline; costs money, never in CI.
- [Image to diagram eval](diagram-eval.md): scoring Mermaid redraws of figures against expected nodes and edges; costs money, never in CI.
- [Null IDE extension check](extension-check.md): building the editor inside the IDE before a push to `main`.
- [Wiki link check](wiki-link-check.md): dead links and over-long pages in `docs/wiki/`.
