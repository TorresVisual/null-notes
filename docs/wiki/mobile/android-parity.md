# Android parity pass

## Summary

Android is the cheap, local way to prove everything on the phone that is not iOS-specific. It ran on an emulator: build and launch, Git clone, edit and sync with the desktop, the phone shell, feature cuts, ink input, flashcards and PDF text and rendering. What it could not prove is a short list the one iOS CI run has to cover. No physical Android device was used.

## Where

- Shared gates in [git.rs](../../../src-tauri/src/commands/git.rs), [git_mobile.rs](../../../src-tauri/src/commands/git_mobile.rs), [git_credentials.rs](../../../src-tauri/src/commands/git_credentials.rs), `pdf/renderer.rs`.
- The generated project in `src-tauri/gen/android/`.
- Related pages: [git-only-storage.md](git-only-storage.md), [onboarding-and-credentials.md](onboarding-and-credentials.md), [pdf-on-ios.md](pdf-on-ios.md), [builds-and-sideload.md](builds-and-sideload.md).

## How it works

Gates that meant "mobile" changed from `target_os = "ios"` to `any(ios, android)`, so Android runs through `git_mobile` and iOS inherits every fix. Gates that mean "Apple only" stay iOS-only. Live sync used a throwaway smart-HTTP remote on the host, reached from the emulator at `10.0.2.2`, with cleartext allowed in debug builds only. The app was driven with `adb` and the WebView's DevTools socket.

Proved on Android, so not to re-verify on iOS: the shared cfg routing, clone, edit, sync and offline-then-push round trips, shell reflow and feature cuts in a real WebView, touch and pen ink input, flashcard review, and pdfium on x86_64.

## Invariants and gotchas

- Not provable on Android: Keychain behaviour, App Transport Security, the signed-device arm64 pdfium dylib, signing and AltStore, WKWebView quirks (safe area, soft keyboard, Back gesture), and real stylus pressure. The emulator reports a constant pressure of 1.
- Android forced two dependency changes iOS inherits: `pdfium-render` 0.9.2 to 0.9.4, and the binding set pinned to `pdfium_7763`. The iOS workflows download the latest pdfium, so confirm the iOS dylib still binds under the 7763 set or pin the workflow.
- The first concurrent `bind_pdfium()` crashed on 0.9.2 and is guarded by a lock. The host regression test passes even without the lock, so it does not discriminate. Only the emulator ever reproduced it.
- A false conflict bar after an in-app edit (#114) was a shared bug fixed before the iOS run.
- Credentials landed in the Android Keystore, which holds the token as ciphertext. That is evidence for the keyring path, not for Keychain.

## Why

iOS CI minutes bill at ten times the rate, so exploratory runs there are expensive. Finishing and verifying the shared work on a free emulator turns the iOS pass into one run against a known list. Work was cut into vertical slices in dependency order, each ending in something verified, so a wrong assumption surfaces in one plan. The least-known piece, credential storage, was spiked before anything depended on it.

Sources: [android-parity-design.md](../../specs/android-parity-design.md), [android-parity-close-out.md](../../plans/android-parity-close-out.md), [android-parity-live-sync.md](../../plans/android-parity-live-sync.md).

## Tests

- `git_mobile` tests run on the host: `cargo test git_mobile` from `src-tauri/`.
- The emulator steps are manual and recorded as Results in the plans. There is no emulator CI.
