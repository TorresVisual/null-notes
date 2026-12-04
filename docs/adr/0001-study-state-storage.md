# 0001. Study state storage

Status: accepted (2026-12-04). Closes #291. Architecture: #283, decisions 2 and 3.

## Context

The study system records what the user attempted and how it went. That history cannot be rebuilt from note content, so `CLAUDE.md`'s storage boundary requires it to live inside the workspace, in a format that merges across machines, with the decision recorded here. Workspaces sync through Git, which this app commits and pulls automatically ([git-automation](../wiki/workspace/git-automation.md)): pull is fast-forward only, and diverged history is merged by the user in their own Git tool.

## Decision

- **Attempts** are append-only JSONL files inside the workspace. **Items and concepts** are Markdown files. **`index.db`** holds nothing authoritative: it is a fold over both and is rebuilt by reindex.
- **Mastery is computed from the attempts that are present.** It is never stored.

### Layout

```text
Logic and Computability/            (a course folder)
  .study/attempts/
    01JF3K9X….jsonl                 one file per device
    01JF4A2M….jsonl
  Concepts/Halting Problem.md
  Study/Halting Problem Recall.md
```

One file per device and course, named by device id. A device appends only to its own file, so two machines never write the same file and a Git merge of attempts cannot conflict. A single shared file would collide at the end on every concurrent append. The files are not gitignored.

The device id is a ULID generated once per machine and kept in `settings.json` in the OS app-data dir. It never goes into the workspace.

### Line format

One JSON object per line, UTF-8, `\n` terminated:

```json
{"v":1,"id":"01JF3KA0W7Q5ZB8N2C4D6E8G0H","t":"2026-12-04T10:12:03Z","kind":"recall","item":"Study/Halting Problem Recall.md#q3","concepts":["Concepts/Halting Problem.md"],"answer":"It cannot be decided in general.","result":{"score":0.5,"by":"ai","note":"Misses the diagonal argument."}}
```

| Field | Meaning |
|---|---|
| `v` | Schema version of this line, an integer. |
| `id` | ULID, unique per line. The index dedupes on it. |
| `t` | UTC timestamp, second precision. |
| `kind` | `flashcard`, `recall`, `exercise`, `coding`, `exam`. |
| `item` | Path of the study item, plus an anchor for one question inside it. |
| `concepts` | Concept note paths the attempt is evidence for. |
| `answer` | What the user gave. |
| `result` | `score` (0 to 1), `by` (`rule`, `ai`, `self`), optional `note`. |
| `supersedes` | Optional. The `id` of a line this one corrects. |

Paths are workspace-relative and raw. They are URL-encoded only where they enter Markdown text, per the storage boundary.

### Rules

- **Never edit or delete a line.** A correction is a new line with `supersedes`. The fold ignores superseded lines.
- **Versioning is per line.** A reader skips a line whose `v` it does not know, keeps it on disk and never rewrites it. Adding an optional field does not bump `v`; changing the meaning of a field does.
- **A torn last line is ignored** when reading and is terminated by a newline before the next append.
- **Appends use one write call per line** on a file opened in append mode, then fsync, the same discipline as `write_atomic`.
- **A renamed or deleted item or concept leaves its lines intact.** The index marks them orphaned. Attempts are preserved when materials change.
- **Attempt files enter the auto-commit pending set.** Auto-commit stages only paths that went through a save, always as `-- <paths>`. An append must register its file there, or it is never committed or pushed.
- **A line is a duplicate if its `id` is already known.** Copying or merging a file twice changes nothing.

### Merge behaviour on two machines

Machine A and B each append to their own file. Both commit. B pushes. A fetches: history has diverged, the app stops and the user merges in their own Git tool. The two commits touch different attempt files, so the merge has no conflict there. After the merge, a reindex folds all device files and both machines show the same mastery.

Until a machine pulls, it computes mastery from fewer lines. Evidence can arrive late but cannot be wrong. No code may depend on remote attempts being present.

## Consequences

- Deleting `index.db` loses no study history.
- Adding a device adds a file. A workspace with many devices over years has many small files; combining them is not needed for correctness and is deferred.
- Because lines are never rewritten, a wrong attempt stays in history. Privacy removal means editing the file by hand, which a reader tolerates.
- A new `kind` or field is added without a migration. A meaning change needs a new `v` and a reader that handles both.

## Rejected

- **`index.db` for attempts.** A binary SQLite file cannot be merged across machines.
- **Frontmatter on the item.** Every attempt would rewrite a note, and two machines would conflict on the same file.
- **One shared JSONL per course.** Concurrent appends collide at the end of the file.
- **`.gitattributes` `merge=union`.** Not needed with per-device files, and it would not help a sync tool that does not use Git.
