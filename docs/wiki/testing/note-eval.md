# Note generation eval

## Summary

A regression gate for AI lecture-note generation. A prompt or model change must not silently lower quality, so a golden set of lectures is generated and scored by the fidelity layers, and the scores are compared with a recorded baseline. It calls the real model and costs money, so it is never part of CI.

## Where

- [eval.rs](../../../src-tauri/src/ai/eval.rs): the scores, the baseline comparison and saving a candidate case.
- [note_eval.rs](../../../src-tauri/tests/note_eval.rs): the ignored runner.
- `src-tauri/tests/note_eval/cases/<name>/slides.md`: one golden case, the slides to generate from.
- `src-tauri/tests/note_eval/baseline.json`: the recorded scores and the judge tolerance.

## How it works

`npm run eval:notes` generates a note for every case with the Claude CLI, prints each case's scores and the cost, and fails on a regression.

- **Deterministic score** is the number of findings from the [deterministic fidelity check](../study/index.md). It is the gate: any rise above the baseline fails.
- **Judge score** is the AI judge's findings weighted by severity (low 1, medium 2, high 3). Model output varies run to run, so it fails only when it rises more than the baseline's `tolerance` (2 by default).
- A case without a baseline fails until one is recorded.

`NULL_NOTES_EVAL_RECORD=1 npm run eval:notes` writes the current run as the new baseline. Do that on purpose, after reading the scores.

### Adding a case

In Review draft, a section's **Save as test case** keeps the slides it cites and the section itself (for reference) under `eval-candidates/` in the app data dir. Use it on a rejected or heavily edited section. To promote one, move its folder into `tests/note_eval/cases/` (only `slides.md` is read) and record a baseline.

## Invariants and gotchas

- Candidates are lecture content from the user's courses. Check a case is fine to commit before promoting it.
- Never run it in CI: every run is paid model calls.
- Judge scores are text-only; slide images are not rendered yet.
