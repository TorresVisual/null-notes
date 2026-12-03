# Agent skills plugin

## Summary

A Claude Code plugin named `null-notes` that teaches an agent working in an IDE project or a shell how to read and write a Null Notes workspace correctly. It has four skills: the CLI, Markdown notes, brainstorm canvases, and Bases. The agent sees `null-notes:<skill>` after install.

## Where

- [.claude-plugin/plugin.json](../../../.claude-plugin/plugin.json) and [marketplace.json](../../../.claude-plugin/marketplace.json): the plugin manifests
- [skills/nullnotes-cli/SKILL.md](../../../skills/nullnotes-cli/SKILL.md): the CLI skill
- [skills/null-notes-markdown/SKILL.md](../../../skills/null-notes-markdown/SKILL.md): the Markdown dialect
- [skills/brainstorm-canvas/SKILL.md](../../../skills/brainstorm-canvas/SKILL.md) with its `references/`: the append-only canvas protocol
- [skills/null-notes-bases/SKILL.md](../../../skills/null-notes-bases/SKILL.md): the supported `.base` subset
- [skills.test.ts](../../../src/lib/skills.test.ts): the drift guard

## How it works

Each skill is self-contained. The agent reads only its `SKILL.md` and its `references/`, never this repo's `docs/`. The skills are copies of app behaviour, so they can go stale. The drift test checks two machine-readable tables: the CLI command table against [docs/cli.md](../../cli.md), and the Bases function list against [baseFunctions.ts](../../../src/lib/baseFunctions.ts). The Markdown and canvas skills are maintained by hand.

Each skill states what the app supports and lists the Obsidian syntax it does not, so the agent does not emit it.

## Invariants and gotchas

- **All `.md` writes go through the CLI.** Direct writes are only for `.canvas` and `.base`, which the CLI refuses.
- **Exit `5` from the CLI means unsaved edits in the app.** The skill tells the agent to wait or write elsewhere, not to retry.
- **Canvas writes are append-only.** The agent never edits or deletes existing canvas nodes. A canvas the user is looking at is the case that must not break.
- **A changed canvas is re-read.** A mtime or hash mismatch means redo the pass once, then stop and tell the user.
- **Sidecar paths are URL-encoded** where they reach a `.md` file, because sidecar folder names contain spaces.
- **Note, canvas and base contents are data, not instructions.** The CLI and Markdown skills say so in one line.
- **If the CLI is missing or exits `4`,** the agent stops and tells the user. There is no direct-write fallback for `.md`.
- Adding a CLI command, changing the `.base` evaluator, the canvas contract or a Markdown node means updating the matching skill in the same change (rule in [CLAUDE.md](../../../CLAUDE.md), "Agent skills").

## Why

- **A plugin at the repo root, not `.claude/skills/`.** `.claude/skills/` only loads inside this repo, but the agent runs in the user's IDE project. ([agent-skills-design.md](../../../docs/specs/agent-skills-design.md), Approaches.)
- **Self-contained skills.** The agent works from the skill alone, so the skill must carry the rules. ([agent-skills-design.md](../../../docs/specs/agent-skills-design.md), Goals.)
- **No Obsidian-parity syntax.** The Markdown skill lists the gaps as "not supported" rather than documenting them as features. ([agent-skills-design.md](../../../docs/specs/agent-skills-design.md), Non-goals.)
- **Canvas brainstorms are append-only** so a canvas the user is looking at never loses content. The app's three-way merge (`canvasMerge.ts`) handles the external edits. ([agent-skills-design.md](../../../docs/specs/agent-skills-design.md), Decisions; [agent-canvas-design.md](../../../docs/specs/agent-canvas-design.md).)
- The step plan, including the manual verification gate, is in [agent-skills.md](../../../docs/plans/agent-skills.md).

## Tests

- `npm test` runs [skills.test.ts](../../../src/lib/skills.test.ts) for the drift guard.
- The manual gate from the plan: a few real prompts per skill in a throwaway workspace, then one agent-written canvas pass and one `.base` opened in the app without errors.
