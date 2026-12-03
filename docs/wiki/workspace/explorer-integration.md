# Open in null-notes (Explorer menu)

## Summary

On Windows 11, right-clicking a folder in Explorer shows "Open in null-notes" in the top-level menu, which opens the folder as a workspace. Right-clicking a single file copies it into a fresh temporary workspace and opens that. The entry works on a developer machine and for testers who trust the certificate once. It does not yet work for anonymous public downloads.

## Where

- [context-menu-handler/src/command.rs](../../../src-tauri/context-menu-handler/src/command.rs): the separate COM-server DLL that implements the Explorer command.
- [identity.rs](../../../src-tauri/src/commands/identity.rs): startup check for package identity and one-time registration.
- [windows/hooks.nsh](../../../src-tauri/windows/hooks.nsh): installer hooks.
- The `--workspace=` and `--open-file=` flags handled in [lib.rs](../../../src-tauri/src/lib.rs).
- Installer and signing: [installing.md](../build-release/installing.md).

## How it works

The DLL implements `IExplorerCommand` and, when invoked, launches `null-notes.exe` with `--workspace=<folder>` or `--open-file=<file>`. A sparse package (a manifest with no payload) gives the app a package identity that points at its normal install directory and declares the Explorer-menu and COM-server extensions. On startup the app checks for that identity and, if missing, registers the package once and relaunches.

## Invariants and gotchas

- Windows 11 permanently moves registry-verb menu entries under "Show more options". Only an `IExplorerCommand` with package identity reaches the top level.
- The main exe cannot be the COM server. A shell extension loads in a COM surrogate, so the handler is its own DLL.
- The `windows-rs` glue for being a COM server is thinly documented, which is why the first step was a throwaway spike against a trivial class.
- The certificate is self-signed and trusted locally. There is no public signing pipeline behind this.
- Temp workspaces for single files are never cleaned up.
- Bundling the DLL and package into the installer was a follow-up, not part of the original plan.

## Why

The original plan was a plain registry verb, which was simple but landed in the demoted menu, defeating the point. The package-identity route is more machinery, but it is the only way to the top-level menu. Paid public signing was left out on purpose, so this works for the author and for informed testers first.

Sources: [issue-25-explorer-shell-integration.md](../../plans/issue-25-explorer-shell-integration.md).

## Tests

- The handler crate has integration tests: `cargo test` in `src-tauri/context-menu-handler/`. Its `rlib` target lets them call the code directly instead of loading the DLL.
- The real menu entry needs a Windows 11 machine with the certificate trusted. Check it by hand.
