# Rust tests, fuzzing and benchmarks

## Summary

The backend's own checks: unit tests for file I/O, search and PDF code; fuzzers that throw random input at the search query parser and the properties editor; and a timing benchmark on a 2,000-note workspace. The fuzzers and the benchmark are run by hand before releases, not on every change.

## Where

- `src-tauri/src/`: Rust unit tests sit in each module under `#[cfg(test)]`.
- [src-tauri/fuzz/fuzz_targets/fts_query.rs](../../../src-tauri/fuzz/fuzz_targets/fts_query.rs): fuzzes the full-text query builder.
- [src-tauri/fuzz/fuzz_targets/properties.rs](../../../src-tauri/fuzz/fuzz_targets/properties.rs): fuzzes the frontmatter property editor.
- [perf_bench.rs](../../../src-tauri/src/commands/perf_bench.rs): the 2,000-note timing test, ignored by default.

## How it works

`cargo test` in `src-tauri/` runs the unit tests. The benchmark is marked `#[ignore]`, so it runs only when named, and prints timings with no pass or fail threshold. The fuzzers use cargo-fuzz and need a nightly toolchain; they keep their corpus and crash artifacts under `src-tauri/fuzz/`. Coverage comes from `cargo llvm-cov --summary-only`.

## Invariants and gotchas

- The property editor refuses frontmatter it cannot re-parse. The fuzzer checks that this refusal holds for odd input, so a fuzz crash there is a real save-path bug.
- Benchmark numbers are for comparison between runs on the same machine. They are not a gate.
- Fuzzing is local only. CI does not run it, and it needs `cargo +nightly fuzz`.
- CI runs clippy and fmt only on pull requests. Run `cargo clippy -- -D warnings` and `cargo fmt --check` locally before pushing to `main`.

## Why

Search queries and frontmatter are text typed or edited by the user, so they are the inputs most likely to panic the backend or corrupt a note. Random input finds the cases a human would not write down. The benchmark exists so a slowdown from indexing changes is visible before a release, without a fixed number that would flake on different hardware. The project's commands for these are listed in [CLAUDE.md](../../../CLAUDE.md).

## Tests

From `src-tauri/`: `cargo test`, `cargo test --release perf_bench -- --ignored --nocapture`, `cargo +nightly fuzz run fts_query -- -max_total_time=60` (or `properties`), and `cargo llvm-cov --summary-only`.
