//! A flashcard grade as evidence in the attempt log (ADR 0001). The schedule
//! comment stays the card's own state and is not touched here; this only
//! appends a line. A card whose note names no concept is logged with an empty
//! `concepts`, so it counts toward no concept's mastery.

use crate::course;
use crate::db::{self, DbPool};
use crate::sm2::Grade;
use crate::study_attempts::{self, Attempt, AttemptResult, SCHEMA_VERSION};
use crate::study_item::parse_item;
use std::path::Path;

fn score(grade: Grade) -> f64 {
    match grade {
        Grade::Again => 0.0,
        Grade::Hard => 0.5,
        Grade::Good => 0.8,
        Grade::Easy => 1.0,
    }
}

/// Logs the grade into the attempt file of the course holding `note_path`;
/// a note outside every course has no log, so nothing is written. The
/// concepts come from the note's own `concepts` frontmatter (a generated
/// flashcard item); an ordinary note has none.
pub async fn log(
    db: &DbPool,
    workspace: &str,
    note_path: &str,
    note_text: &str,
    front: &str,
    grade: Grade,
    device_id: &str,
) -> anyhow::Result<()> {
    let courses = db::courses::course_paths(db, workspace).await?;
    let Some(course_dir) = course::course_of(note_path, &courses) else {
        return Ok(());
    };
    let course_dir = Path::new(course_dir);
    let relative = Path::new(note_path)
        .strip_prefix(course_dir)?
        .to_string_lossy()
        .replace('\\', "/");
    let concepts = parse_item(note_text)
        .map(|item| item.concepts)
        .unwrap_or_default()
        .iter()
        .map(|c| format!("Concepts/{c}.md"))
        .collect();
    let attempt = Attempt {
        v: SCHEMA_VERSION,
        id: uuid::Uuid::new_v4().to_string(),
        t: chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string(),
        kind: "flashcard".into(),
        item: format!("{relative}#{front}"),
        item_version: None,
        concepts,
        answer: String::new(),
        result: AttemptResult {
            score: score(grade),
            by: "self".into(),
            note: None,
        },
        hints_used: 0,
        supersedes: None,
    };
    study_attempts::append(
        &study_attempts::device_file(course_dir, device_id),
        &attempt,
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::course::Course;
    use crate::db::schema::run_migrations;

    const ITEM: &str = "---\ntype: flashcard\nconcepts:\n  - \"[[Halting Problem]]\"\nsource: user\n---\nWhat is a decider :: A total Turing machine\n";

    async fn setup() -> (tempfile::TempDir, DbPool, String) {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let tmp = tempfile::tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let course = Course {
            path: tmp.path().join("Logic").to_string_lossy().into_owned(),
            name: "Logic".into(),
            language: "en".into(),
            code_language: "pseudocode".into(),
            ai: false,
        };
        db::courses::upsert_course(&pool, &ws, &course)
            .await
            .unwrap();
        (tmp, pool, ws)
    }

    async fn logged(tmp: &tempfile::TempDir) -> Vec<Attempt> {
        study_attempts::read_all(&tmp.path().join("Logic"))
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn a_graded_card_of_a_concept_becomes_evidence() {
        let (tmp, pool, ws) = setup().await;
        let note = tmp.path().join("Logic/Study/L3 card 1.md");
        log(
            &pool,
            &ws,
            &note.to_string_lossy(),
            ITEM,
            "What is a decider",
            Grade::Good,
            "A",
        )
        .await
        .unwrap();
        let all = logged(&tmp).await;
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].kind, "flashcard");
        assert_eq!(all[0].item, "Study/L3 card 1.md#What is a decider");
        assert_eq!(all[0].concepts, vec!["Concepts/Halting Problem.md"]);
        assert_eq!(all[0].result.score, 0.8);
        assert!(study_attempts::is_evidence(&all[0]));
    }

    #[tokio::test]
    async fn a_card_without_a_concept_is_logged_unattached() {
        let (tmp, pool, ws) = setup().await;
        let note = tmp.path().join("Logic/Notes.md");
        log(
            &pool,
            &ws,
            &note.to_string_lossy(),
            "Q :: A\n",
            "Q",
            Grade::Easy,
            "A",
        )
        .await
        .unwrap();
        let all = logged(&tmp).await;
        assert_eq!(all.len(), 1);
        assert!(all[0].concepts.is_empty());
    }

    #[tokio::test]
    async fn a_card_outside_every_course_writes_nothing() {
        let (tmp, pool, ws) = setup().await;
        let note = tmp.path().join("Loose.md");
        log(
            &pool,
            &ws,
            &note.to_string_lossy(),
            "Q :: A\n",
            "Q",
            Grade::Again,
            "A",
        )
        .await
        .unwrap();
        assert!(logged(&tmp).await.is_empty());
    }
}
