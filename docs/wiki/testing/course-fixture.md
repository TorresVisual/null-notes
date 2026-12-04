# Course fixture

## Summary

A sample course workspace for the study-system tests: one course folder, two lectures and one plain note. Later milestones test against it instead of building a workspace by hand.

## Where

- [course-workspace/](../../../src-tauri/tests/fixtures/course-workspace/Logic%20and%20Computability/.course.json): the workspace root. It holds `Logic and Computability/` with `.course.json`, `01 Propositional Logic.md` (`lecture: 1`), `02 Equivalence Checking.md` (`lecture: 2`) and `Introduction.md` (not a lecture).
- [course_fixture.rs](../../../src-tauri/tests/course_fixture.rs): copies it to a temp dir, scans and reindexes, and expects one course with lectures 1 and 2.
- [courseFixture.test.ts](../../../src/lib/courseFixture.test.ts): reads it from Vitest and checks the marker and lecture numbers.

## How it works

Open the `course-workspace/` folder as a workspace, or copy it first. The course folder name has spaces on purpose, since that is the normal case ([ADR 0002](../../adr/0002-course-layout.md)). Add a file here when a new milestone needs one, rather than a second fixture.

## Invariants and gotchas

- Copy before writing. A test that saves into the fixture changes the committed files.
- Adding a lecture changes the expectations in both tests.

## Why

One fixture under `src-tauri/tests/fixtures/` is reachable from `cargo test` through `CARGO_MANIFEST_DIR` and from Vitest through the repo root, so both runners see the same files.

## Tests

`cargo test --test course_fixture` and `npm test -- courseFixture`. For e2e, point `--workspace` at a copy.
