# PDF pipeline on iOS (pdfium)

Covers how the PDF pipeline reaches iOS: the bundled `libpdfium.dylib`, the binding path, and the smoke-test hook that proved text extraction and rendering on a Simulator.

## Summary

PDF import works on iOS. The PDF engine (pdfium) is bundled with the app, and the same import pipeline that runs on desktop reads the text layer and renders page images on an iPhone Simulator. The open question left is a signed build for a physical device. The pipeline itself is not mobile-specific; the iOS work is the bundled library and how the app finds it at runtime.

## Where

- [`renderer.rs`](../../../src-tauri/src/pdf/renderer.rs): `bind_pdfium()` and `render_pages()`. Contains the iOS fallback path for the bundled library.
- [`pdf.rs`](../../../src-tauri/src/commands/pdf.rs): the PDF commands the frontend calls.
- [`tauri.ios.conf.json`](../../../src-tauri/tauri.ios.conf.json): bundles `libpdfium.dylib` and the smoke-test fixture as resources.
- [`lib.rs`](../../../src-tauri/src/lib.rs): the CI-only smoke-test hook, gated by `NULLNOTES_PDFIUM_SMOKE_TEST` and `debug_assertions` on iOS.
- The pipeline itself: [PDF import in the wiki](../pdf-import/index.md).

## How it works

`pdfium-render` loads the pdfium library at runtime, not at compile time, so the Rust code builds for the iOS target without it. At startup `bind_pdfium()` looks for the dylib. On iOS Tauri places bundled resources in an `assets/` directory beside the executable, not at the bundle root, so the binding has a fallback path for that.

The dylib is fetched in CI from the `bblanchon/pdfium-binaries` iOS releases and is not committed to git. `tauri.ios.conf.json` maps it into the bundle, the same way `tauri.windows.conf.json` does for Windows.

## Invariants and gotchas

- Do not commit the pdfium binary. Fetch it at build time.
- Two threads binding pdfium for the first time at once crash the app (signal 11). `bind_pdfium()` only handles a second bind after the first has finished. Serialise the first binds.
- Desktop pdfium binding is unchanged. The iOS fallback path must not change what desktop searches.
- The smoke-test hook is CI-only and debug-only. Do not ship it in release builds.
- Physical-device pdfium and code signing are not verified. A device build needs signing, see [builds and sideloading](builds-and-sideload.md).

## Why

Rendering on iOS was the riskiest unknown, so it was tested with spikes before PDF import was planned in detail. Text extraction was proved first and rendering second. The bundled-binary route was chosen over cross-compiling pdfium because a prebuilt iOS distribution already existed, and binaries stay out of git by the repo's rule.

Sources: [mobile-app-design.md](../../specs/mobile-app-design.md) (Engineering risk, both "Resolved" notes), [mobile-pdfium-ios-spike.md](../../plans/mobile-pdfium-ios-spike.md), [mobile-pdfium-render-spike.md](../../plans/mobile-pdfium-render-spike.md).

## Tests

- The smoke-test hook runs on an iPhone Simulator in CI. It writes `PASS pages=... chars=...` (extraction) and `PASS pages=... width=... height=...` (rendering) to a result file.
- Desktop PDF tests are in the PDF pipeline's own suites. See [PDF import tests](../pdf-import/regression-policy.md).
