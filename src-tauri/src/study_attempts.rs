//! The attempt log (ADR 0001): append-only JSONL under `.study/attempts/`, one
//! file per device, so two machines never write the same file and a merge
//! cannot lose a line. Nothing here edits or deletes a line.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use tokio::io::AsyncWriteExt;

pub const ATTEMPTS_DIR: &str = ".study/attempts";
pub const SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Attempt {
    pub v: u32,
    pub id: String,
    pub t: String,
    pub kind: String,
    pub item: String,
    /// The item's `version` when answered; lines from before versioning have none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub item_version: Option<u32>,
    pub concepts: Vec<String>,
    pub answer: String,
    pub result: AttemptResult,
    /// How many of the exercise's hints the student opened before answering.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub hints_used: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub supersedes: Option<String>,
}

fn is_zero(n: &u32) -> bool {
    *n == 0
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AttemptResult {
    pub score: f64,
    pub by: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

/// Whether an attempt may raise mastery: only the student's own grade or a
/// deterministic check. An AI critique is advice, so `by: "ai"` (and anything
/// unknown) is not evidence.
pub fn is_evidence(attempt: &Attempt) -> bool {
    matches!(attempt.result.by.as_str(), "self" | "check")
}

pub fn device_file(course_dir: &Path, device_id: &str) -> PathBuf {
    course_dir
        .join(ATTEMPTS_DIR)
        .join(format!("{device_id}.jsonl"))
}

/// Appends one line to `path`. A torn last line (no trailing newline) is
/// terminated in the same write, so the new line never fuses with it.
pub async fn append(path: &Path, attempt: &Attempt) -> anyhow::Result<()> {
    let mut line = serde_json::to_string(attempt)?;
    line.push('\n');
    if let Some(dir) = path.parent() {
        tokio::fs::create_dir_all(dir).await?;
    }
    let existing = match tokio::fs::read(path).await {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Vec::new(),
        Err(e) => return Err(e.into()),
    };
    let mut bytes = Vec::with_capacity(line.len() + 1);
    if existing.last().is_some_and(|b| *b != b'\n') {
        bytes.push(b'\n');
    }
    bytes.extend_from_slice(line.as_bytes());
    let mut file = tokio::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .await?;
    file.write_all(&bytes).await?;
    file.sync_all().await?;
    Ok(())
}

/// Parses attempt lines, skipping a torn or malformed line and any line whose
/// `v` this reader does not know (it stays on disk untouched).
pub fn parse(text: &str) -> Vec<Attempt> {
    text.lines()
        .filter_map(|line| {
            let value: Value = serde_json::from_str(line).ok()?;
            if value.get("v")?.as_u64()? != u64::from(SCHEMA_VERSION) {
                return None;
            }
            serde_json::from_value(value).ok()
        })
        .collect()
}

/// Every device file of a course, folded together; a line whose `id` was
/// already seen is a duplicate (a file copied or merged twice) and is dropped.
pub async fn read_all(course_dir: &Path) -> anyhow::Result<Vec<Attempt>> {
    let mut files = Vec::new();
    if let Ok(mut entries) = tokio::fs::read_dir(course_dir.join(ATTEMPTS_DIR)).await {
        while let Some(entry) = entries.next_entry().await? {
            let path = entry.path();
            if path.extension().is_some_and(|e| e == "jsonl") {
                files.push(path);
            }
        }
    }
    files.sort();
    let mut seen = HashSet::new();
    let mut all = Vec::new();
    for path in files {
        let bytes = tokio::fs::read(&path).await?;
        for attempt in parse(&String::from_utf8_lossy(&bytes)) {
            if seen.insert(attempt.id.clone()) {
                all.push(attempt);
            }
        }
    }
    Ok(all)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn attempt(id: &str) -> Attempt {
        Attempt {
            v: SCHEMA_VERSION,
            id: id.into(),
            t: "2026-12-04T10:12:03Z".into(),
            kind: "recall".into(),
            item: "Study/Halting Problem Recall.md#q3".into(),
            item_version: Some(1),
            concepts: vec!["Concepts/Halting Problem.md".into()],
            answer: "It cannot be decided.".into(),
            result: AttemptResult {
                score: 0.5,
                by: "ai".into(),
                note: None,
            },
            hints_used: 0,
            supersedes: None,
        }
    }

    #[test]
    fn an_ai_critique_alone_is_never_evidence() {
        let mut a = attempt("1");
        assert!(!is_evidence(&a));
        for by in ["self", "check"] {
            a.result.by = by.into();
            assert!(is_evidence(&a), "{by}");
        }
        a.result.by = "model".into();
        assert!(!is_evidence(&a));
    }

    #[test]
    fn a_line_from_before_versioning_still_reads_and_the_version_round_trips() {
        let old = r#"{"v":1,"id":"1","t":"t","kind":"recall","item":"a.md#q1","concepts":[],"answer":"x","result":{"score":1.0,"by":"ai"}}"#;
        let parsed = parse(old);
        assert_eq!(parsed[0].item_version, None);
        let line = serde_json::to_string(&attempt("2")).unwrap();
        assert_eq!(parse(&line)[0].item_version, Some(1));
    }

    #[tokio::test]
    async fn append_never_rewrites_earlier_lines() {
        let dir = tempfile::tempdir().unwrap();
        let path = device_file(dir.path(), "A");
        append(&path, &attempt("1")).await.unwrap();
        let first = std::fs::read(&path).unwrap();
        append(&path, &attempt("2")).await.unwrap();
        let both = std::fs::read(&path).unwrap();
        assert!(both.starts_with(&first));
        assert_eq!(parse(&String::from_utf8(both).unwrap()).len(), 2);
    }

    #[tokio::test]
    async fn diverged_copies_merge_by_concatenation_without_loss() {
        let base = tempfile::tempdir().unwrap();
        let a = device_file(base.path(), "A");
        append(&a, &attempt("1")).await.unwrap();
        let b = device_file(base.path(), "B");
        std::fs::copy(&a, &b).unwrap();
        append(&a, &attempt("2")).await.unwrap();
        append(&b, &attempt("3")).await.unwrap();

        let concatenated =
            std::fs::read_to_string(&a).unwrap() + &std::fs::read_to_string(&b).unwrap();
        let mut ids: Vec<_> = parse(&concatenated).into_iter().map(|x| x.id).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids, ["1", "2", "3"]);

        let mut folded: Vec<_> = read_all(base.path())
            .await
            .unwrap()
            .into_iter()
            .map(|x| x.id)
            .collect();
        folded.sort();
        assert_eq!(folded, ["1", "2", "3"]);
    }

    #[tokio::test]
    async fn tolerates_a_truncated_last_line() {
        let dir = tempfile::tempdir().unwrap();
        let path = device_file(dir.path(), "A");
        append(&path, &attempt("1")).await.unwrap();
        let mut torn = std::fs::read(&path).unwrap();
        torn.extend_from_slice(br#"{"v":1,"id":"2","t":"20"#);
        std::fs::write(&path, &torn).unwrap();

        assert_eq!(read_all(dir.path()).await.unwrap().len(), 1);
        append(&path, &attempt("3")).await.unwrap();
        let ids: Vec<_> = read_all(dir.path())
            .await
            .unwrap()
            .into_iter()
            .map(|x| x.id)
            .collect();
        assert_eq!(ids, ["1", "3"]);
    }

    #[test]
    fn skips_unknown_versions_and_keeps_known_ones() {
        let known = serde_json::to_string(&attempt("1")).unwrap();
        let text = format!("{known}\n{{\"v\":2,\"id\":\"x\"}}\n");
        assert_eq!(parse(&text).len(), 1);
    }
}
