# Installing

## Summary

Download the installer for your platform from the latest GitHub Release and run it. On Windows that is an installer that replaces an older version in place. Linux, Android and iOS have their own files, described below. Each release carries checksums and build provenance so you can check what you downloaded.

## Where

- [installing.md](../../../docs/installing.md): the user-facing install and verify steps, and the maintainer's release steps (the source of truth for installing).
- [release-windows.yml](../../../.github/workflows/release-windows.yml): builds the installer, writes `SHA256SUMS` and SBOMs, attests provenance.
- [altstore-source.yml](../../../.github/workflows/altstore-source.yml): keeps the iOS AltStore source current.
- [trust-cert.ps1](../../../scripts/windows/trust-cert.ps1): the trust script the installer runs for the Explorer entry; [package-identity.ps1](../../../scripts/windows/package-identity.ps1) builds the identity package.

## How it works

Each published release attaches:

- Windows: an NSIS `.exe` and an `.msi`, plus `SHA256SUMS` (installers and SBOMs) and CycloneDX SBOMs for the npm and Rust dependencies.
- Linux: `.AppImage`, `.deb` and `.rpm`. Only the AppImage self-updates ([auto-update](auto-update.md)).
- Android: a signed arm64 `.apk` to sideload.
- iOS: an unsigned `.ipa`. AltStore signs it on the phone with your own Apple ID, using `altstore.json` on the `altstore` pre-release, which `altstore-source.yml` updates after each publish.

The NSIS installer runs a script that trusts the pinned Explorer signing certificate for the current user, without admin rights, so the "Open in null-notes" entry works. Uninstalling removes that trust. The MSI has no such hook, so the script must be run by hand there.

## Invariants and gotchas

- Verify a download with `sha256sum -c --ignore-missing SHA256SUMS`.
- The Windows job attests build provenance only when the repo is not private (`actions/attest-build-provenance` is conditional on `github.event.repository.private`). Verify with `gh attestation verify <installer> --repo TorresVisual/null-notes`.
- The release job refuses to run without the `NULL_NOTES_SIGNING_PFX_BASE64` secret, or if its certificate differs from the committed `scripts/windows/null-notes-dev.cer`. A release therefore never ships under a certificate machines do not trust.
- The Explorer certificate expires in 2027. The rotation steps are in [installing.md](../../../docs/installing.md), not here.
- iOS free-tier AltStore signatures expire after seven days; AltStore refreshes them over Wi-Fi.
- The first updater-enabled release (v1.0.4 and earlier have no updater) must be installed by hand.

## Why

- **GitHub Releases as the one download page.** Every platform's file sits in one place, and the updater reads the same release assets ([auto-update](auto-update.md)).
- **Checksums and SBOMs on every release.** They let a user check a download against the build output without trusting the host.
- **Pinned certificate.** The Explorer entry needs a certificate that the machine already trusts. Pinning one, and refusing to build with another, keeps a release from silently changing that trust ([installing.md](../../../docs/installing.md)).
- **Android and iOS outside the stores.** Android is a sideloaded `.apk`; iOS goes through AltStore. See the [mobile](../mobile/index.md) area for the phone shell itself.

## Tests

No automated test covers installing. Check it by hand on a clean machine for each release.
