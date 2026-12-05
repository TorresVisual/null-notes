# Algorithm block

## Summary

A fenced block with language `algorithm` holds pseudocode and, below a `--- trace` line, a recorded run of it. The note shows the code with a player: step, play, scrub, speed. The current line is highlighted and the variables of that step are listed beside it. Built-in traces draw bars (sorting), a graph (traversal, shortest path), a tree (BST) or a table (LCS, knapsack).

## Where

- [AlgorithmBlock.tsx](../../../src/editor/extensions/AlgorithmBlock.tsx): the node, the `--- trace` split, the per-family controls.
- [TracePlayer.tsx](../../../src/components/TracePlayer.tsx), [tracePlayer.ts](../../../src/lib/tracePlayer.ts): player and reducer.
- [traceInvariants.ts](../../../src/lib/traceInvariants.ts): the checks run on every trace.
- [sortTraces.ts](../../../src/lib/sortTraces.ts), [graphTraces.ts](../../../src/lib/graphTraces.ts), [treeTraces.ts](../../../src/lib/treeTraces.ts), [dpTraces.ts](../../../src/lib/dpTraces.ts): built-in traces.
- [traceDraft.ts](../../../src/lib/traceDraft.ts), [step-language.md](../study/step-language.md): the AI-drafted trace.
- [runTrace.ts](../../../src/lib/runTrace.ts), [CodeBlockRun.ts](../../../src/editor/extensions/CodeBlockRun.ts): the trace recorded from a real Python code block.

## How it works

The block stores one string, `source`. Everything above the `--- trace` line is pseudocode; below it, each line is one JSON record:

```algorithm
bubbleSort(a)
  ...
--- trace
{"map":{"start":1,"compare":4,"swap":5,"done":6}}
{"check":[{"kind":"permutation","var":"a"},{"kind":"sorted","var":"a"}]}
{"at":"start","vars":{"a":[3,1,2]}}
{"at":"compare","vars":{"a":[3,1,2],"compare":[0,1]}}
```

- A **frame** is `{"line":n,"vars":{…}}` or `{"at":"label","vars":{…}}`; `map` turns a label into a code line, so the code can be edited without rewriting the trace.
- A **check** (`permutation`, `sorted`, …) is verified by `checkTrace` before the trace is shown; a failing trace is shown with its problems.
- Variable names the player draws: `a` (numbers → bars, with `compare`/`swap` indices), `tree`/`cur`, `table`/`cell`/`deps`; a graph or DP block is recognised from its trace header and gets editable edges, keys or strings that regenerate the trace.
- Click a block with no trace to edit its source; Edit on a block with one. Inside a course, a block with pseudocode and no trace offers Draft trace with AI; Approve writes the trace into the block.

## Invariants and gotchas

- The trace is plain data in the note, so it syncs and merges like any text; nothing is stored outside the `.md`.
- Serialisation writes `source` back unchanged. It is a source-only-style atom: edit it as text, never rebuild it from the rendered view.
- Excluded from spellcheck (`spellcheck="false"`).
- **Trace** on a Python code block (next to Run, same confirm-per-note) runs it once under a `sys.settrace` harness that writes one `@@trace` JSON line per executed line to stderr; Insert trace turns those into an `algorithm` block after the code block. Line numbers are the code block's own. Recording stops at 2000 steps. Other runnable languages (C, C++, Java) get an explanation in the panel instead: they have no built-in tracer.
- Model output never runs outside the sandboxed [step-language](../study/step-language.md) interpreter, and a draft that fails a check has no Approve button.

## Tests

[AlgorithmBlock.test.tsx](../../../src/editor/extensions/AlgorithmBlock.test.tsx), [sortTraces.test.ts](../../../src/lib/sortTraces.test.ts), [graphTraces.test.ts](../../../src/lib/graphTraces.test.ts), [treeTraces.test.ts](../../../src/lib/treeTraces.test.ts), [dpTraces.test.ts](../../../src/lib/dpTraces.test.ts), [runTrace.test.ts](../../../src/lib/runTrace.test.ts) (runs the harness under real Python); end to end: [algorithm-block.e2e.ts](../../../e2e/specs/algorithm-block.e2e.ts) plays a sort. Run: `npm test`, `npm run test:e2e`.
