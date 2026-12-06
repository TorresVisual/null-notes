# 0003. AI provider as an opt-in exception to offline

Status: accepted (2026-12-04). Closes #290. Architecture: #283, decision 1. Builds on [0002](0002-course-layout.md).

## Context

`PRODUCT.md` says null-notes is local-first and offline, with no network dependency for core use. Generating lecture notes, concepts and evaluations with a language model sends lecture content to a third party. Spike #284 showed that a headless `claude -p` call with Haiku gives schema-valid output at about $0.001 per slide, using the user's own Claude CLI login.

## Decision

AI is an exception, off by default, enabled per course, and never needed for core use.

### The setting

`ai` in the course's `.course.json` (0002), default `false`.

- **Enforced in Rust.** Every AI command checks the course's `ai` flag and refuses when it is `false`. The UI hiding a button is not the guard, in the same way a code repository never auto-pushes.
- **It syncs with the course.** A second machine sees `ai: true` but still needs the Claude CLI installed and logged in. Without it the AI features are disabled with a message, and everything else works.
- **Turning it on** shows one dialog listing what leaves the machine (below). No per-batch confirmation after that.
- **Turning it off** stops future calls. Generated content stays, and approved notes are unaffected.

### What leaves the machine

Per call, to Anthropic through the user's Claude CLI:

| Call | Sent |
|---|---|
| Lecture notes, concepts, diagrams | slide page images and slide text of the one lecture |
| Study items | the whole of one approved lecture note and its approved concept names |
| Past-exam import | the text and page images of the exam |
| Trace draft | the pseudocode of one block |
| Fidelity check | the generated draft and the same slide content |
| Evaluation | the study item and the user's answer |

Never sent: other notes, other courses, file paths, the workspace or course name. Concept names are sent, and each is also its file's name. The app holds no API key and has no backend.

### How the CLI is invoked

The recipe from spike #284, fixed in Rust:

- `claude -p --model <fixed alias> --output-format json --json-schema <our schema> --tools "" --disable-slash-commands --setting-sources project --no-session-persistence`, prompt on stdin, cwd an empty scratch directory.
- No shell, one `.arg()` per argument. No note-derived string reaches argv; note content goes in on stdin only, as base64 image blocks or text.
- `--tools ""` is the structural defence against instructions hidden in a slide: with no tool there is nothing to inject into. The output is still validated, never trusted.
- Success means `structured_output` is present and valid. Exit code 0 alone is not success.
- A timeout kills the child. Concurrency is bounded (4).
- The program path is the user's `claude` on `PATH`, or a configurable path. Not a note-supplied value.

The rule is added to `src-tauri/src/commands/CLAUDE.md` as a third place that spawns a process. AI commands are not added to the `nullnotes` CLI pipe allowlist.

### Transparency

Each call appends one line to the daily log in `logs/` (machine-local): kind (no course or note names), bytes in and out, duration, cost. The content of a call is never logged.

### `PRODUCT.md`

The Operating Context line becomes: "Local-first and offline. No accounts, no backend. Core use needs no network. AI features are opt-in per course and send that course's lecture content to Anthropic (ADR 0003)."

## Consequences

- With `ai: false` the app makes no network call that it did not make before.
- The provider stays behind a `Provider` trait. A local llama-server provider (spike #289) can be added later, and would not need this opt-in because nothing leaves the machine.
- Model output is untrusted input. Generated notes are `status: draft` until the user approves.

## Rejected

- **A global on/off switch:** a course the user keeps private could be exposed by enabling another one.
- **A setting in `settings.json`:** it stays on one machine, but the opt-in belongs to the course it covers.
- **Confirmation before every batch:** the flag is already explicit, and a prompt on every lecture would be dismissed by habit.
- **Calling the API directly with a stored key:** a secret to store and protect, and it bypasses the CLI login the user already has.
