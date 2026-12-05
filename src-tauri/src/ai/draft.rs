//! Draft status and versions for generated notes (ADR 0003: AI output is a
//! draft until approved). `status` lives in frontmatter; every generation is
//! kept as `<Note>.versions/vNNNN.md` inside the workspace, so it travels.

use crate::commands::notes::write_atomic;
use crate::commands::sidecar_dir_for;
use crate::properties::{parse_properties, set_property};
use crate::study_item::{render_item, Item};
use std::path::{Path, PathBuf};

pub const VERSIONS: &str = "versions";

#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    /// The note now holds the new draft.
    Written,
    /// The note was left as it is; the draft is only in `<Note>.versions/`.
    Kept,
}

pub fn status_of(content: &str) -> Option<String> {
    let props = parse_properties(crate::commands::notes::split_frontmatter(content).0).ok()?;
    props.get("status")?.as_str().map(str::to_string)
}

pub async fn versions(note: &Path) -> Vec<PathBuf> {
    let dir = sidecar_dir_for(&note.to_string_lossy(), VERSIONS);
    let mut found = Vec::new();
    if let Ok(mut entries) = tokio::fs::read_dir(dir).await {
        while let Ok(Some(entry)) = entries.next_entry().await {
            found.push(entry.path());
        }
    }
    found.sort();
    found
}

/// Records `generated` as a new version and puts it in the note only where
/// that destroys nothing: the note is missing, or still the untouched draft
/// the last generation left. Approved, hand-edited and plain notes are kept.
pub async fn submit(note: &Path, generated: &str) -> anyhow::Result<Outcome> {
    let draft = set_property(generated, "status", &"draft".into()).map_err(anyhow::Error::msg)?;
    let previous = versions(note).await;
    record(note, &draft).await?;

    let replaceable = match tokio::fs::read_to_string(note).await {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => true,
        Err(e) => return Err(e.into()),
        Ok(current) => match previous.last() {
            Some(last) => {
                status_of(&current).as_deref() == Some("draft")
                    && tokio::fs::read_to_string(last).await? == current
            }
            None => false,
        },
    };
    // ponytail: the note can change between this read and the write; a lock if generation runs beside editing.
    if !replaceable {
        return Ok(Outcome::Kept);
    }
    write_atomic(note, &draft).await?;
    Ok(Outcome::Written)
}

/// Like [`submit`] for a study item: the item's `version` is its place in the
/// note's history (`v0003.md` is version 3), so an attempt can cite the exact
/// text it answered.
pub async fn submit_item(note: &Path, mut item: Item) -> anyhow::Result<Outcome> {
    item.version = versions(note).await.len() as u32 + 1;
    submit(note, &render_item(&item)).await
}

/// The text of history version `n` (1-based), if it exists.
pub async fn version_text(note: &Path, n: u32) -> Option<String> {
    let path =
        Path::new(&sidecar_dir_for(&note.to_string_lossy(), VERSIONS)).join(format!("v{n:04}.md"));
    tokio::fs::read_to_string(path).await.ok()
}

/// Appends `text` to the note's history without touching the note.
pub async fn record(note: &Path, text: &str) -> anyhow::Result<()> {
    let dir = sidecar_dir_for(&note.to_string_lossy(), VERSIONS);
    tokio::fs::create_dir_all(&dir).await?;
    let next = versions(note).await.len() + 1;
    write_atomic(&Path::new(&dir).join(format!("v{next:04}.md")), text).await
}

/// Every version's text, oldest first.
pub async fn version_texts(note: &Path) -> anyhow::Result<Vec<String>> {
    let mut texts = Vec::new();
    for path in versions(note).await {
        texts.push(tokio::fs::read_to_string(path).await?);
    }
    Ok(texts)
}

/// Turns a draft into approved text. Only a note marked `draft` can be approved.
/// `overrides` are the fidelity flags the reviewer accepted; they stay in the
/// note as `fidelity_overrides`.
pub async fn approve(note: &Path, overrides: &[String]) -> anyhow::Result<()> {
    let current = tokio::fs::read_to_string(note).await?;
    anyhow::ensure!(
        status_of(&current).as_deref() == Some("draft"),
        "only a draft can be approved"
    );
    let mut approved =
        set_property(&current, "status", &"approved".into()).map_err(anyhow::Error::msg)?;
    if !overrides.is_empty() {
        approved = set_property(&approved, "fidelity_overrides", &overrides.into())
            .map_err(anyhow::Error::msg)?;
    }
    write_atomic(note, &approved).await
}

#[cfg(test)]
mod tests {
    use super::*;

    const GEN1: &str = "# Halting\n\nFirst draft.\n";
    const GEN2: &str = "# Halting\n\nSecond draft.\n";

    async fn read(p: &Path) -> String {
        tokio::fs::read_to_string(p).await.unwrap()
    }

    #[tokio::test]
    async fn first_generation_is_a_draft_with_a_version() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("Halting.md");
        assert_eq!(submit(&note, GEN1).await.unwrap(), Outcome::Written);
        let text = read(&note).await;
        assert_eq!(status_of(&text).as_deref(), Some("draft"));
        assert!(text.contains("First draft."));
        let v = versions(&note).await;
        assert_eq!(v.len(), 1);
        assert_eq!(read(&v[0]).await, text);
    }

    #[tokio::test]
    async fn regenerating_a_draft_adds_a_version_and_keeps_the_old_one() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("Halting.md");
        submit(&note, GEN1).await.unwrap();
        assert_eq!(submit(&note, GEN2).await.unwrap(), Outcome::Written);
        assert!(read(&note).await.contains("Second draft."));
        let v = versions(&note).await;
        assert_eq!(v.len(), 2);
        assert!(read(&v[0]).await.contains("First draft."));
        assert!(read(&v[1]).await.contains("Second draft."));
    }

    #[tokio::test]
    async fn regenerating_an_item_bumps_its_version_and_keeps_the_old_text() {
        use crate::study_item::{parse_item, Content, Kind};
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("Item.md");
        let item = |card: &str| Item {
            kind: Kind::Flashcard,
            concepts: Vec::new(),
            source: "ai".into(),
            version: 1,
            source_hash: None,
            difficulty: None,
            verified: None,
            content: Content::Cards(card.into()),
        };
        submit_item(
            &note,
            item(
                "A :: one
",
            ),
        )
        .await
        .unwrap();
        submit_item(
            &note,
            item(
                "A :: two
",
            ),
        )
        .await
        .unwrap();
        assert_eq!(parse_item(&read(&note).await).unwrap().version, 2);
        let first = version_text(&note, 1).await.unwrap();
        assert_eq!(parse_item(&first).unwrap().version, 1);
        assert!(first.contains("A :: one"));
        assert!(version_text(&note, 3).await.is_none());
    }

    #[tokio::test]
    async fn approved_text_is_never_replaced() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("Halting.md");
        submit(&note, GEN1).await.unwrap();
        approve(&note, &[]).await.unwrap();
        let approved = read(&note).await;
        assert_eq!(status_of(&approved).as_deref(), Some("approved"));
        assert_eq!(submit(&note, GEN2).await.unwrap(), Outcome::Kept);
        assert_eq!(read(&note).await, approved);
        let v = versions(&note).await;
        assert_eq!(v.len(), 2);
        assert!(read(&v[1]).await.contains("Second draft."));
    }

    #[tokio::test]
    async fn an_edit_made_outside_the_app_is_not_overwritten() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("Halting.md");
        submit(&note, GEN1).await.unwrap();
        let edited = read(&note).await.replace("First", "My own");
        tokio::fs::write(&note, &edited).await.unwrap();
        assert_eq!(submit(&note, GEN2).await.unwrap(), Outcome::Kept);
        assert_eq!(read(&note).await, edited);
        assert_eq!(versions(&note).await.len(), 2);
    }

    #[tokio::test]
    async fn a_plain_note_is_never_replaced() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("Mine.md");
        tokio::fs::write(&note, "my words\n").await.unwrap();
        assert_eq!(submit(&note, GEN1).await.unwrap(), Outcome::Kept);
        assert_eq!(read(&note).await, "my words\n");
    }

    #[tokio::test]
    async fn a_recorded_text_joins_the_history_and_leaves_the_note_alone() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("Halting.md");
        submit(&note, GEN1).await.unwrap();
        let before = read(&note).await;
        record(
            &note,
            "rejected
",
        )
        .await
        .unwrap();
        assert_eq!(read(&note).await, before);
        let texts = version_texts(&note).await.unwrap();
        assert_eq!(texts.len(), 2);
        assert_eq!(
            texts[1],
            "rejected
"
        );
    }

    #[tokio::test]
    async fn only_a_draft_can_be_approved() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("Mine.md");
        tokio::fs::write(&note, "my words\n").await.unwrap();
        assert!(approve(&note, &[]).await.is_err());
    }

    #[tokio::test]
    async fn an_existing_frontmatter_survives_the_draft_mark() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("Halting.md");
        submit(&note, "---\nlecture: 3\n---\nBody\n").await.unwrap();
        let text = read(&note).await;
        assert!(text.contains("lecture: 3"));
        assert_eq!(status_of(&text).as_deref(), Some("draft"));
    }
}
