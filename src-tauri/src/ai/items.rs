//! Review of generated study items (ADR 0003: AI output is a draft). Items live
//! in the course's `Study/` folder; a `status: draft` item is invisible to
//! practice until approved. A note with no `status` is the user's own and counts
//! as approved; any other status is not practicable.

use super::draft;
use crate::commands::notes::write_atomic;
use crate::properties::set_property;
use crate::study_item::{parse_item, Item, STUDY_DIR};
use serde::Serialize;
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub path: String,
    pub name: String,
    pub kind: String,
    pub concepts: Vec<String>,
    pub source: String,
    /// A generated solution the model could not check.
    pub unverified: bool,
    /// The whole note, for the reviewer to edit.
    pub text: String,
}

pub(super) async fn notes(course_dir: &Path) -> anyhow::Result<Vec<(PathBuf, String)>> {
    let mut found = Vec::new();
    if let Ok(mut entries) = tokio::fs::read_dir(course_dir.join(STUDY_DIR)).await {
        while let Some(entry) = entries.next_entry().await? {
            let path = entry.path();
            if path.extension().is_some_and(|e| e == "md") {
                if let Ok(text) = tokio::fs::read_to_string(&path).await {
                    found.push((path, text));
                }
            }
        }
    }
    found.sort();
    Ok(found)
}

/// The items still waiting for review.
pub async fn drafts(course_dir: &Path) -> anyhow::Result<Vec<View>> {
    let mut views = Vec::new();
    for (path, text) in notes(course_dir).await? {
        if draft::status_of(&text).as_deref() != Some("draft") {
            continue;
        }
        if let Ok(item) = parse_item(&text) {
            views.push(View {
                name: path
                    .file_stem()
                    .map(|s| s.to_string_lossy().into_owned())
                    .unwrap_or_default(),
                path: path.to_string_lossy().into_owned(),
                kind: item.kind.name().into(),
                concepts: item.concepts,
                source: item.source,
                unverified: item.verified == Some(false),
                text,
            });
        }
    }
    Ok(views)
}

/// The items practice may use: the user's own and the approved ones, never a draft.
pub async fn practicable(course_dir: &Path) -> anyhow::Result<Vec<Item>> {
    Ok(practicable_paths(course_dir)
        .await?
        .into_iter()
        .map(|(_, item)| item)
        .collect())
}

/// `practicable` with each item's note path, for callers that must name the item.
pub async fn practicable_paths(course_dir: &Path) -> anyhow::Result<Vec<(PathBuf, Item)>> {
    let mut items = Vec::new();
    for (path, text) in notes(course_dir).await? {
        if matches!(draft::status_of(&text).as_deref(), None | Some("approved")) {
            if let Ok(item) = parse_item(&text) {
                items.push((path, item));
            }
        }
    }
    Ok(items)
}

async fn draft_text(course_dir: &Path, path: &Path) -> anyhow::Result<String> {
    let direct = path.parent() == Some(&course_dir.join(STUDY_DIR))
        && path.components().all(|c| c != Component::ParentDir);
    anyhow::ensure!(direct, "not a study item of this course");
    let text = tokio::fs::read_to_string(path).await?;
    anyhow::ensure!(
        draft::status_of(&text).as_deref() == Some("draft"),
        "only a draft can be reviewed"
    );
    Ok(text)
}

pub async fn approve(course_dir: &Path, path: &Path) -> anyhow::Result<()> {
    let text = draft_text(course_dir, path).await?;
    parse_item(&text).map_err(anyhow::Error::msg)?;
    draft::approve(path, &[]).await
}

/// Deletes the draft at `path`; an approved item is never deleted here.
pub async fn reject(course_dir: &Path, path: &Path) -> anyhow::Result<()> {
    draft_text(course_dir, path).await?;
    Ok(tokio::fs::remove_file(path).await?)
}

/// Replaces a draft's text with the reviewer's edit; it stays a draft.
pub async fn edit(course_dir: &Path, path: &Path, text: &str) -> anyhow::Result<()> {
    draft_text(course_dir, path).await?;
    parse_item(text).map_err(anyhow::Error::msg)?;
    let text = set_property(text, "status", &"draft".into()).map_err(anyhow::Error::msg)?;
    write_atomic(path, &text).await
}

#[cfg(test)]
mod tests {
    use super::*;

    const ITEM: &str = "type: recall\nconcepts:\n  - \"[[Halting]]\"\n";

    async fn course() -> tempfile::TempDir {
        let tmp = tempfile::tempdir().unwrap();
        tokio::fs::create_dir(tmp.path().join(STUDY_DIR))
            .await
            .unwrap();
        tmp
    }

    async fn put(dir: &Path, file: &str, status: Option<&str>, question: &str) -> PathBuf {
        let status = status.map(|s| format!("status: {s}\n")).unwrap_or_default();
        let path = dir.join(STUDY_DIR).join(file);
        let text = format!("---\n{ITEM}{status}---\n## q1\n\n{question}\n\n> [!answer]\n> A\n");
        tokio::fs::write(&path, text).await.unwrap();
        path
    }

    #[tokio::test]
    async fn practice_never_sees_a_draft_until_it_is_approved() {
        let tmp = course().await;
        let dir = tmp.path();
        let draft = put(dir, "a.md", Some("draft"), "Draft?").await;
        put(dir, "b.md", Some("approved"), "Approved?").await;
        put(dir, "c.md", None, "Mine?").await;
        put(dir, "d.md", Some("rejected"), "Other?").await;
        assert_eq!(practicable(dir).await.unwrap().len(), 2);
        assert_eq!(drafts(dir).await.unwrap().len(), 1);

        approve(dir, &draft).await.unwrap();
        assert_eq!(practicable(dir).await.unwrap().len(), 3);
        assert!(drafts(dir).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn an_edit_stays_a_draft_and_a_broken_edit_is_refused() {
        let tmp = course().await;
        let dir = tmp.path();
        let path = put(dir, "a.md", Some("draft"), "Old?").await;
        let new = "---\ntype: recall\nstatus: approved\n---\n## q1\n\nNew?\n\n> [!answer]\n> B\n";
        edit(dir, &path, new).await.unwrap();
        let view = drafts(dir).await.unwrap().remove(0);
        assert!(view.text.contains("New?"));
        assert_eq!(draft::status_of(&view.text).as_deref(), Some("draft"));
        assert!(practicable(dir).await.unwrap().is_empty());

        assert!(edit(dir, &path, "---\ntype: exam\n---\n").await.is_err());
        assert!(drafts(dir).await.unwrap()[0].text.contains("New?"));
    }

    #[tokio::test]
    async fn only_a_draft_inside_study_can_be_rejected() {
        let tmp = course().await;
        let dir = tmp.path();
        let approved = put(dir, "b.md", Some("approved"), "Keep?").await;
        let draft = put(dir, "a.md", Some("draft"), "Drop?").await;
        assert!(reject(dir, &approved).await.is_err());
        assert!(approved.exists());

        let outside = dir.join("Outside.md");
        tokio::fs::copy(&draft, &outside).await.unwrap();
        assert!(reject(dir, &outside).await.is_err());
        let sneaky = dir.join(STUDY_DIR).join("..").join("Outside.md");
        assert!(reject(dir, &sneaky).await.is_err());

        reject(dir, &draft).await.unwrap();
        assert!(!draft.exists());
    }
}
