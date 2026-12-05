# Step-language interpreter

Route (b) of spike #287 (decision #293): the AI translates a lecture's pseudocode into a restricted step-language, and `src/lib/stepLang.ts` runs it and returns the trace (`TraceFrame[]`, the shape `tracePlayer.ts` plays). The model never runs code; only this interpreter does.

## Language

Python-like blocks, 1-based lists, `proc name(a, b):`, `if/elif/else`, `while`, `for i = a to b:`, `for x in list:`, `return`, `global x`. Every statement ends with `# <pseudocode line>`; a statement without one runs but records nothing.

Builtins: `len floor min max argmin argmax copy newlist swap append enqueue dequeue`. `argmin(a, skip)` / `argmax` return the 1-based index of the smallest / largest entry (first wins, entries where `skip[i]` is true are ignored, 0 if none), so "vertex not done with minimum dist" is one step.

## Conventions

- A step is recorded **after** its line completes. A call line records once, after the callee returned, so the callee's lines come first.
- A `for` header runs once per iteration, with the loop variable already set, and records each time. An empty range records nothing.
- After a `for` loop the variable holds the **last value iterated**, not one past the end.
- A `while` header records on every check, including the one that fails.
- Consecutive steps on the same line collapse into one holding the last vars.
- `return` adds a `return` var to its step.
- Lists have value semantics when stored (`a[i] = x`, `append`, list literals copy a list), so a list can never contain itself; plain names alias (`b = a`).

## Sandbox

No I/O, imports or host access exist in the language; names resolve only in `Map`s, never on objects, so `constructor`/`__proto__` are ordinary names. Limits (`StepLangLimits`, overridable per run): 20,000 recorded steps, 1,000,000 evaluation ops (catches loops that record nothing), 1,000,000 allocated cells, 2,000,000 cells in the trace, call depth 200, strings of 10,000 characters, 50,000 characters of source. Every failure is a `StepLangError` whose message is shown to the user.
