//! Which study items may be stale. An item records the hash of its source note
//! when it was made (`source_hash` in its frontmatter); the index compares it
//! with the source note's hash now. The flag is derived and never written back:
//! items, and the attempts citing them, are left exactly as they are.

use crate::link_resolve;
use crate::study_item::{parse_item, source_hash, STUDY_DIR};
use anyhow::Result;
use sqlx::SqlitePool;
use std::path::Path;

pub async fn set_item(
    pool: &SqlitePool,
    workspace: &str,
    note_path: &str,
    text: &str,
) -> Result<()> {
    remove_item(pool, note_path).await?;
    let in_study = Path::new(note_path)
        .parent()
        .and_then(|p| p.file_name())
        .is_some_and(|n| n == STUDY_DIR);
    let Some(item) = in_study.then(|| parse_item(text).ok()).flatten() else {
        return Ok(());
    };
    let (Some(target), Some(recorded)) = (item.source_note(), item.source_hash) else {
        return Ok(());
    };
    let notes: Vec<(String, String)> =
        sqlx::query_as("SELECT path, title FROM notes WHERE workspace = ?")
            .bind(workspace)
            .fetch_all(pool)
            .await?;
    let Some(source_path) = link_resolve::resolve(&target, &notes) else {
        return Ok(());
    };
    let outdated = match tokio::fs::read_to_string(&source_path).await {
        Ok(source) => source_hash(&source) != recorded,
        Err(_) => false,
    };
    sqlx::query(
        "INSERT INTO study_items (note_path, source_note, source_hash, outdated) VALUES (?, ?, ?, ?)",
    )
    .bind(note_path)
    .bind(source_path)
    .bind(recorded)
    .bind(outdated)
    .execute(pool)
    .await?;
    Ok(())
}

/// Called when `source_path` is reindexed: re-judges every item citing it.
pub async fn source_changed(pool: &SqlitePool, source_path: &str, text: &str) -> Result<()> {
    sqlx::query("UPDATE study_items SET outdated = (source_hash != ?) WHERE source_note = ?")
        .bind(source_hash(text))
        .bind(source_path)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn remove_item(pool: &SqlitePool, note_path: &str) -> Result<()> {
    sqlx::query("DELETE FROM study_items WHERE note_path = ?")
        .bind(note_path)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn outdated_items(pool: &SqlitePool) -> Result<Vec<String>> {
    Ok(sqlx::query_scalar(
        "SELECT note_path FROM study_items WHERE outdated = 1 ORDER BY note_path",
    )
    .fetch_all(pool)
    .await?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::notes::index_note;
    use crate::db::schema::run_migrations;
    use crate::models::NoteMetadata;
    use crate::study_attempts::{append, Attempt, AttemptResult};

    async fn pool() -> SqlitePool {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        pool
    }

    async fn add(pool: &SqlitePool, path: &Path, title: &str) {
        let meta = NoteMetadata {
            id: title.into(),
            title: title.into(),
            path: path.to_string_lossy().into_owned(),
            workspace: "ws".into(),
            updated_at: 0,
        };
        index_note(pool, &meta).await.unwrap();
    }

    fn item_text(hash: &str) -> String {
        format!(
            "---\ntype: recall\nsource: \"[[Lecture 03#s12]]\"\nsource_hash: {hash}\n---\n## q1\n\nWhy?\n\n> [!answer]\n> Because.\n"
        )
    }

    #[tokio::test]
    async fn editing_the_source_note_marks_its_items_and_leaves_attempts_alone() {
        let dir = tempfile::tempdir().unwrap();
        let course = dir.path();
        std::fs::create_dir(course.join(STUDY_DIR)).unwrap();
        let lecture = course.join("Lecture 03.md");
        let original = "---\nlecture: 3\n---\nHalting is undecidable.\n";
        std::fs::write(&lecture, original).unwrap();
        let item = course.join(STUDY_DIR).join("Halting Recall.md");
        let text = item_text(&source_hash(original));
        std::fs::write(&item, &text).unwrap();
        let (lecture_path, item_path) = (
            lecture.to_string_lossy().into_owned(),
            item.to_string_lossy().into_owned(),
        );
        let attempts = course.join(".study/attempts/dev.jsonl");
        let attempt = Attempt {
            v: 1,
            id: "a1".into(),
            t: "2026-12-05T10:00:00Z".into(),
            kind: "recall".into(),
            item: "Study/Halting Recall.md#q1".into(),
            item_version: None,
            concepts: vec![],
            answer: "Because.".into(),
            result: AttemptResult {
                score: 1.0,
                by: "ai".into(),
                note: None,
            },
            hints_used: 0,
            supersedes: None,
        };
        append(&attempts, &attempt).await.unwrap();
        let attempts_before = std::fs::read(&attempts).unwrap();

        let pool = pool().await;
        add(&pool, &lecture, "Lecture 03").await;
        add(&pool, &item, "Halting Recall").await;
        set_item(&pool, "ws", &item_path, &text).await.unwrap();
        assert!(outdated_items(&pool).await.unwrap().is_empty());

        source_changed(&pool, &lecture_path, original)
            .await
            .unwrap();
        assert!(outdated_items(&pool).await.unwrap().is_empty());

        let edited = "---\nlecture: 3\n---\nHalting is undecidable, by diagonalisation.\n";
        std::fs::write(&lecture, edited).unwrap();
        source_changed(&pool, &lecture_path, edited).await.unwrap();
        assert_eq!(
            outdated_items(&pool).await.unwrap(),
            vec![item_path.clone()]
        );

        set_item(&pool, "ws", &item_path, &text).await.unwrap();
        assert_eq!(
            outdated_items(&pool).await.unwrap(),
            vec![item_path],
            "reindexing the item from scratch reaches the same verdict"
        );
        assert_eq!(std::fs::read_to_string(&item).unwrap(), text);
        assert_eq!(std::fs::read(&attempts).unwrap(), attempts_before);
    }

    #[tokio::test]
    async fn an_item_without_a_recorded_hash_or_outside_study_is_never_outdated() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join(STUDY_DIR)).unwrap();
        let lecture = dir.path().join("Lecture 03.md");
        std::fs::write(&lecture, "body\n").unwrap();
        let pool = pool().await;
        add(&pool, &lecture, "Lecture 03").await;
        let no_hash = dir.path().join(STUDY_DIR).join("A.md");
        let text = "---\ntype: recall\nsource: \"[[Lecture 03]]\"\n---\n";
        set_item(&pool, "ws", &no_hash.to_string_lossy(), text)
            .await
            .unwrap();
        let elsewhere = dir.path().join("B.md");
        set_item(&pool, "ws", &elsewhere.to_string_lossy(), &item_text("0"))
            .await
            .unwrap();
        source_changed(&pool, &lecture.to_string_lossy(), "new\n")
            .await
            .unwrap();
        assert!(outdated_items(&pool).await.unwrap().is_empty());
    }
}
