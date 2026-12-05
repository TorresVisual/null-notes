# Image to diagram eval

## Summary

An accuracy gate for [image to Mermaid](../study/courses.md). A prompt or model change must not silently make redraws worse, so a set of figures with their expected nodes and edges is redrawn and scored, and the scores are compared with a recorded baseline. It calls the real model and costs money, so it is never part of CI.

## Where

- [diagram_eval.rs](../../../src-tauri/src/ai/diagram_eval.rs): reading nodes and edges out of Mermaid, the score and the baseline comparison.
- [diagram_eval.rs](../../../src-tauri/tests/diagram_eval.rs): the ignored runner.
- `src-tauri/tests/diagram_eval/cases/<name>/figure.png` and `expected.json` (`nodes`, and `edges` as `[from, to]` label pairs): one figure.
- `src-tauri/tests/diagram_eval/baseline.json`: the recorded accuracies and the tolerance.

## How it works

`npm run eval:diagrams` redraws every figure with the Claude CLI through the same `convert` the app uses, prints the Mermaid, each case's accuracy and the cost, and fails on a regression.

- **Accuracy** is the F1 (0 to 100) of the redraw's nodes and edges against the expected ones, compared by label, so ids, shapes and spacing do not matter. A missing item and an invented one cost the same. Edge labels are not scored.
- A redraw `convert` rejects (invalid Mermaid, or a figure the model says does not fit) scores 0.
- A case fails when its accuracy falls more than the baseline's `tolerance` (15) below its baseline. Model output varies run to run. A case without a baseline fails until one is recorded.

`NULL_NOTES_EVAL_RECORD=1 npm run eval:diagrams` writes the current run as the new baseline. Do that on purpose, after reading the scores.

### Adding a case

Put a `figure.png` and an `expected.json` in a new folder under `cases/`, then record a baseline. Take figures that Mermaid can express; SVG redraws are not scored.

## Invariants and gotchas

- Figures from a user's course are lecture content. Check one is fine to commit before adding it.
- Never run it in CI: every run is paid model calls.
- The scorer reads the arrow and node forms a redraw uses; it is not a Mermaid parser. A form it misreads shows as a low score on an exact redraw, so read the printed Mermaid before trusting a drop.
- Only flowcharts have a seed case; other diagram types are unscored until a case is added.
