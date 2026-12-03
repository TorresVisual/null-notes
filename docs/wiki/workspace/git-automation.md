# Git automation (desktop)

## Summary

If a workspace is a Git repository, your notes commit themselves in batches after you stop typing. The app can push those commits to a notes repository, and it pulls new commits when the workspace opens. A plain notes folder can become a private GitHub repository in one action. When history has diverged, the app stops and tells you how many commits each side has, and you fix it in your own Git tool.

## Where

- [git.rs](../../../src-tauri/src/commands/git.rs): unsafe-state check, `auto_commit`, `push_notes`, `fetch_and_compare`, `init_notes_repo`.
- [useGitAutoCommit.ts](../../../src/hooks/useGitAutoCommit.ts), [useGitAutoPull.ts](../../../src/hooks/useGitAutoPull.ts): idle batching and pull on open.
- [GitCommitStatus.tsx](../../../src/components/GitCommitStatus.tsx), [GitDivergedBar.tsx](../../../src/components/GitDivergedBar.tsx), [GitAheadBar.tsx](../../../src/components/GitAheadBar.tsx), [GitPullBlockedBar.tsx](../../../src/components/GitPullBlockedBar.tsx), [GitAutoCommitPrompt.tsx](../../../src/components/GitAutoCommitPrompt.tsx).
- Phone variant: [git-only-storage.md](../mobile/git-only-storage.md).

## How it works

After each save, the note's path goes into a pending set in the workspace store. An idle timer (`idleMinutes`) commits that set in one commit, and closing the window flushes it. Push runs only where allowed. On workspace open, the app fetches and compares: a fast-forward is merged, diverged history raises the bar. The resulting file changes are ordinary external edits, handled by the watcher and the dirty-buffer rules in [watcher-and-conflicts.md](../storage/watcher-and-conflicts.md).

## Invariants and gotchas

- Every mutating command is scoped to explicit paths (`-- <paths>`). Never `git add -A`, never a bare `git commit`, so anything else staged in the repo is untouched.
- Back off, never repair. A repo mid-rebase, mid-merge, on a detached HEAD or with conflicts is skipped quietly.
- Hooks run and a failing hook aborts the commit. Skipping hooks is an explicit per-workspace setting.
- A code repository never auto-pushes at any setting. The Rust layer enforces it, not only the UI.
- Pull is fast-forward only. Never `reset --hard`, never a three-way merge, never a rebase, so a conflict marker is never written into a note.
- The desktop path shells out to the `git` CLI. The phone cannot, so it uses `gix` in `git_mobile.rs`.

## Why

Per-save commits would drown history, so commits are coarse and batched. Shelling out to `git` inherits the user's credential helpers, SSH agent, signing and `.gitconfig` for free, where linking `git2` or `gix` would not. Fast-forward-only and back-off-never-repair come from one rule: the app must never touch Git state it did not create. Reusing the existing watcher meant no new reload code.

Sources: [git-automation.md](../../plans/git-automation.md) (its cited spec, the roadmap's Phase 5, no longer exists).

## Tests

- `cargo test git` from `src-tauri/` covers unsafe-state detection, the pathspec scoping, hook failure and fast-forward behaviour. The hook-bypass test is Unix-only because it needs an executable hook file.
- `npx vitest run src/hooks/useGitAutoCommit.test.ts src/hooks/useGitAutoPull.test.ts src/hooks/useGitConfig.test.ts`.
