# Spike #287: algorithm traces from pseudocode

**Recommendation: route (b).** The model translates the lecture pseudocode into a restricted step-language, and our own interpreter runs it and produces the trace. Route (a) stays an optional hand-tuned fast path. Route (c) is rejected.

Harness and raw model output: `scripts/spikes/287/` (`node run.mjs` re-checks the cached outputs; `--ai` calls `claude -p` once per missing output). Sonnet via headless `claude -p`, one call per algorithm and route, 16 calls, no retries.

## Setup

Eight algorithms written in English lecture style (BinarySearch, BubbleSort, InsertionSort, MergeSort, QuickSort, BFS, DFS, Dijkstra). They cover recursion, short-circuit conditions, `swap`, queues, graphs, and prose steps ("vertex not done with minimum dist"). A step is `{line, vars}`, recorded after the pseudocode line completes. Each run uses one small fixed input.

Correctness is checked by invariants on the final state (sorted result, found index, BFS distances, DFS order, Dijkstra distances) plus valid line numbers. I also compared the line sequence against route (a).

## Results

| Algorithm | (a) built-in | (b) step-language | (c) declarative trace |
|---|---|---|---|
| BinarySearch | ok | ok, same lines | ok, same lines |
| BubbleSort | ok | ok, same lines | ok, same lines |
| InsertionSort | ok | ok, same lines | ok, same lines |
| MergeSort | ok | ok, same lines | final ok, **wrong line at step 66 of 167** |
| QuickSort | ok | ok, same lines | ok, same lines |
| BFS | ok | ok, 1 extra init step | ok, same lines |
| DFS | ok | ok, same lines | ok, same lines |
| Dijkstra | ok | ok, **213 steps vs 81** | ok, same lines |

| | (a) built-in | (b) step-language | (c) declarative |
|---|---|---|---|
| Effort | ~190 lines for 8 algorithms, line map by hand, no reuse for new slides | interpreter ~300 lines once, then 5-20 lines per algorithm from the model | none, but output is large: 1.3-15 KB per trace against 0.15-0.5 KB for (b) |
| Trace correctness | by construction, as good as my code | by construction, as good as the translation | **not guaranteed**: it is a hand simulation |
| Runs model-written code | no | no, only our interpreter | no |
| Works on arbitrary lecture algorithms | no, only ones we ship | yes, within the language | yes |

## Failure modes

- **(c) can pass the final-state invariant with a wrong trace.** MergeSort ended sorted, but one step reported the wrong call line. Invariants on the end result do not protect a trace. Checking every step needs an interpreter, which is route (b). Cost also grows with trace length.
- **(b) mistranslation shows up as a wrong result or an interpreter error** (index out of range, undefined variable), not as a quietly wrong trace. This run produced no such failures.
- **(b) prose steps balloon the trace.** Dijkstra's "vertex not done with minimum dist" became an inner loop with every statement marked line 7, giving 213 steps instead of 81. Fix: collapse consecutive steps on the same line, or offer an `argmin` builtin.
- **(b) extra initialisation lines.** The model added `dist = newlist(...)` marked line 2. Fix: drop steps whose line has no statement of its own, or allow `newlist` in the pseudocode.
- **Conventions must be fixed up front.** Where the step is recorded for a call line, whether a `for` header runs once per iteration, and what a loop variable holds after the loop (BubbleSort `j` differed by one between (a) and (c)) all change the trace without changing correctness.
- **(a)** has no model failure mode, but each new algorithm costs hand-written code and a hand-written line map, so it cannot cover "the lecture's own pseudocode".

## Limits of this spike

One run per cell, one model (Sonnet), English only (the German lecture variant is untested), small fixed inputs, algorithms written by me in a typical lecture style rather than taken from real slides. The (b) result needs confirming on the real German slides before M5 locks in.

## What this decides for M5

- Trace producer = model translates to StepLang, `steplang.mjs` becomes the runtime (port to Rust if traces must be produced in the backend).
- The translation is reviewed like other AI drafts (`status: draft`), and the interpreter's errors are shown to the user, not hidden.
- Add collapse-same-line and a small set of prose-step builtins before shipping.
- Verification: run the interpreter on a few generated inputs and check invariants where the algorithm has a known one (sorted, permutation).
