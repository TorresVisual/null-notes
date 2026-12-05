//! A "predict the next step" answer on an algorithm trace as evidence in the
//! attempt log (ADR 0001). The score is computed by the frontend from the
//! trace itself, so it is a deterministic check (`by: "check"`), not a grade
//! or an AI opinion. A trace carries no concepts, so it counts toward none.

use crate::course;
use crate::db::{self, DbPool};
use crate::study_attempts::{self, Attempt, AttemptResult, SCHEMA_VERSION};
use std::path::Path;

/// Logs one prediction for the algorithm block at `frame` of the note at
/// `note_path`; a note outside every course has no log, so nothing is written.
pub async fn log(
    db: &DbPool,
    workspace: &str,
    note_path: &str,
    frame: u32,
    answer: &str,
    score: f64,
    device_id: &str,
) -> anyhow::Result<()> {
    anyhow::ensure!((0.0..=1.0).contains(&score), "a score is between 0 and 1");
    let courses = db::courses::course_paths(db, workspace).await?;
    let Some(course_dir) = course::course_of(note_path, &courses) else {
        return Ok(());
    };
    let course_dir = Path::new(course_dir);
    let relative = Path::new(note_path)
        .strip_prefix(course_dir)?
        .to_string_lossy()
        .replace('\\', "/");
    let attempt = Attempt {
        v: SCHEMA_VERSION,
        id: uuid::Uuid::new_v4().to_string(),
        t: chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string(),
        kind: "predict".into(),
        item: format!("{relative}#frame{frame}"),
        item_version: None,
        concepts: Vec::new(),
        answer: answer.into(),
        result: AttemptResult {
            score,
            by: "check".into(),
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
            path: tmp.path().join("Algo").to_string_lossy().into_owned(),
            name: "Algo".into(),
            language: "en".into(),
            code_language: "pseudocode".into(),
            ai: false,
        };
        db::courses::upsert_course(&pool, &ws, &course)
            .await
            .unwrap();
        (tmp, pool, ws)
    }

    #[tokio::test]
    async fn a_prediction_is_logged_as_a_checked_attempt() {
        let (tmp, pool, ws) = setup().await;
        let note = tmp.path().join("Algo/Sorting.md");
        log(
            &pool,
            &ws,
            &note.to_string_lossy(),
            3,
            r#"{"i":"1"}"#,
            0.5,
            "A",
        )
        .await
        .unwrap();
        let all = study_attempts::read_all(&tmp.path().join("Algo"))
            .await
            .unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].kind, "predict");
        assert_eq!(all[0].item, "Sorting.md#frame3");
        assert_eq!(all[0].result.score, 0.5);
        assert!(study_attempts::is_evidence(&all[0]));
    }

    #[tokio::test]
    async fn a_note_outside_every_course_logs_nothing() {
        let (tmp, pool, ws) = setup().await;
        let note = tmp.path().join("Elsewhere/Sorting.md");
        log(&pool, &ws, &note.to_string_lossy(), 0, "{}", 1.0, "A")
            .await
            .unwrap();
        assert!(!tmp.path().join("Algo/.study").exists());
    }

    #[tokio::test]
    async fn a_score_outside_zero_to_one_is_refused() {
        let (tmp, pool, ws) = setup().await;
        let note = tmp.path().join("Algo/Sorting.md");
        assert!(log(&pool, &ws, &note.to_string_lossy(), 0, "{}", 2.0, "A")
            .await
            .is_err());
    }
}
