# Error log

## Summary

When something breaks in daily use, the app keeps a record you can read afterwards: Settings, Tools, View error log. A toast tells you in the moment; the log is for filing the bug later. Nothing leaves your computer.

## Where

- [error_log.rs](../../../src-tauri/src/commands/error_log.rs): `record_error`, `list_errors`, `clear_errors`, `append_entry_sync`.
- [errorLog.ts](../../../src/lib/errorLog.ts): `logError`.
- [ErrorBoundary.tsx](../../../src/components/ErrorBoundary.tsx), [ErrorLogDialog.tsx](../../../src/components/ErrorLogDialog.tsx).
- [logging.rs](../../../src-tauri/src/logging.rs): the separate `tracing` logs in `logs/`.

## How it works

Three sources feed one entry shape (timestamp, source, message, optional context): Rust panics (a panic hook), frontend crashes (`window.onerror`, unhandled rejections, the React error boundary) and every `console.error` (wrapped once at startup, then called through). The frontend sends them to `record_error`, which appends one JSON line to `errors.log` in the app-data dir. The dialog shows the newest entries first with a Clear button. A failed [version snapshot](note-history.md) is also written here.

## Invariants and gotchas

- Machine-local, rebuildable-by-nature state ([storage boundary](storage-boundary.md)).
- The panic hook cannot use the async runtime or an `AppHandle`: it writes with `std::fs` to a path captured at startup, and swallows its own I/O errors so logging never causes a double panic.
- `logError` never calls `console.error` (it would recurse through the wrap) and never throws.
- A backend command's `Err` is not logged on the Rust side: it becomes a rejected promise, which the frontend sources already catch. Logging both would record each error twice.
- Appending one line is the atomicity guarantee; a half-written last line is dropped by the reader.
- At 1 MiB the file rotates to `errors.log.1`. This replaced the original "no size cap" decision.
- `ErrorBoundary` is the one class component in the repo, because `componentDidCatch` needs it.

## Why

Toasts vanish and a panic left no trace, so bugs that only reproduce on one machine were forgotten. Remote reporting and deduplication were left out: everything stays local, and collapsing repeats is a viewer concern if one error ever dominates.

## Tests

Rust round-trip, cap and rotation tests in [error_log.rs](../../../src-tauri/src/commands/error_log.rs); [ErrorLogDialog.test.tsx](../../../src/components/ErrorLogDialog.test.tsx). Run: `cargo test`, `npm test`.
