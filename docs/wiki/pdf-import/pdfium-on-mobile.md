# pdfium on iOS and Android

## Summary

PDF import works on the phone shells: the same text conversion and page rendering as desktop, using a pdfium library bundled with the app.

## Where

- [renderer.rs](../../../src-tauri/src/pdf/renderer.rs): `bind_pdfium`.
- [tauri.windows.conf.json](../../../src-tauri/tauri.windows.conf.json) and the mobile platform configs under `src-tauri/`: bundle the library.
- [lib.rs](../../../src-tauri/src/lib.rs): iOS smoke-test hooks (`NULLNOTES_PDFIUM_SMOKE_TEST`).
- Mobile shell itself: [mobile](../mobile/index.md).

## How it works

`bind_pdfium` tries `./`, then the executable's directory, then the system library, and on iOS first `assets/` beside the executable. The binaries come from bblanchon/pdfium-binaries and are fetched by script or CI, never committed. The Tauri commands are platform-agnostic, so mobile adds no import code ([import modes](import-modes.md)).

## Invariants and gotchas

- iOS puts `bundle.resources` in `assets/`, not the executable's directory; this was found empirically.
- Android needs no lookup change: a library in `jniLibs/<abi>/` is on the linker path and loads by bare name. The planned fallback was only to be added on evidence.
- The `.so` is gitignored under `gen/android`; keep it out of commits.
- Proven: iOS Simulator text extraction and rendering (CI), Android emulator import. Not proven: a signed physical iOS device (needs an Apple developer account), Android arm64 only built and packaged.
- Smoke hooks use their own runtime. They run before Tauri's, so `block_on` cannot assume it, and render has its own result file so extract passing cannot mask it.
- Binding is serialised and once per process ([structure](pipeline-structure.md)).

## Why

Mobile had to be a spike with a recorded go or no-go before any UI work, since dynamic loading from a sandboxed, signed app was the real unknown. Extraction and rendering were proven separately because rendering touches more of pdfium (fonts, bitmaps). Android results fed an "iOS delta" so the single iOS run covered only what Android could not.

## Tests

CI runs the iOS Simulator smoke tests; Android was checked by hand on an emulator. Desktop: `cargo test` from `src-tauri/`.
