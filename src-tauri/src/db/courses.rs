use crate::course::{self, Course};
use crate::properties::Properties;
use anyhow::Result;
use sqlx::SqlitePool;
use std::collections::HashSet;
use std::path::Path;

#[derive(Debug, serde::Serialize)]
pub struct LectureEntry {
    pub path: String,
    pub title: String,
    pub number: i64,
    /// File names in the lecture's materials folder; filled by `list_courses`, not the index.
    pub materials: Vec<String>,
}

#[derive(Debug, serde::Serialize)]
pub struct CourseOverview {
    pub path: String,
    pub name: String,
    pub language: String,
    pub code_language: String,
    pub ai: bool,
    pub lectures: Vec<LectureEntry>,
}

pub async fn overview(pool: &SqlitePool, workspace: &str) -> Result<Vec<CourseOverview>> {
    let courses: Vec<(String, String, String, String, bool)> = sqlx::query_as(
        "SELECT path, name, language, code_language, ai FROM courses WHERE workspace = ? ORDER BY name, path",
    )
    .bind(workspace)
    .fetch_all(pool)
    .await?;
    let lectures: Vec<(String, String, String, i64)> = sqlx::query_as(
        "SELECT l.course_path, n.path, n.title, l.number
         FROM lectures l JOIN notes n ON n.path = l.note_path
         WHERE n.workspace = ?
         ORDER BY l.number, n.path",
    )
    .bind(workspace)
    .fetch_all(pool)
    .await?;
    Ok(courses
        .into_iter()
        .map(|(path, name, language, code_language, ai)| CourseOverview {
            lectures: lectures
                .iter()
                .filter(|l| l.0 == path)
                .map(|l| LectureEntry {
                    path: l.1.clone(),
                    title: l.2.clone(),
                    number: l.3,
                    materials: Vec::new(),
                })
                .collect(),
            path,
            name,
            language,
            code_language,
            ai,
        })
        .collect())
}

pub async fn course_paths(pool: &SqlitePool, workspace: &str) -> Result<HashSet<String>> {
    let rows: Vec<(String,)> = sqlx::query_as("SELECT path FROM courses WHERE workspace = ?")
        .bind(workspace)
        .fetch_all(pool)
        .await?;
    Ok(rows.into_iter().map(|r| r.0).collect())
}

pub async fn upsert_course(pool: &SqlitePool, workspace: &str, course: &Course) -> Result<()> {
    sqlx::query(
        "INSERT INTO courses (path, workspace, name, language, code_language, ai)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(path) DO UPDATE
         SET workspace = excluded.workspace, name = excluded.name,
             language = excluded.language, code_language = excluded.code_language,
             ai = excluded.ai",
    )
    .bind(&course.path)
    .bind(workspace)
    .bind(&course.name)
    .bind(&course.language)
    .bind(&course.code_language)
    .bind(course.ai)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn next_lecture_number(pool: &SqlitePool, course_path: &str) -> Result<i64> {
    let (max,): (Option<i64>,) =
        sqlx::query_as("SELECT MAX(number) FROM lectures WHERE course_path = ?")
            .bind(course_path)
            .fetch_one(pool)
            .await?;
    Ok(max.unwrap_or(0) + 1)
}

pub async fn set_lecture(
    pool: &SqlitePool,
    workspace: &str,
    note_path: &str,
    props: &Properties,
) -> Result<()> {
    let courses = course_paths(pool, workspace).await?;
    match course::lecture_of(note_path, &courses, props) {
        Some((course_path, number)) => {
            sqlx::query(
                "INSERT INTO lectures (note_path, course_path, number) VALUES (?, ?, ?)
                 ON CONFLICT(note_path) DO UPDATE
                 SET course_path = excluded.course_path, number = excluded.number",
            )
            .bind(note_path)
            .bind(course_path)
            .bind(number)
            .execute(pool)
            .await?;
        }
        None => remove_lecture(pool, note_path).await?,
    }
    Ok(())
}

pub async fn set_concept(
    pool: &SqlitePool,
    workspace: &str,
    note_path: &str,
    props: &Properties,
) -> Result<()> {
    let courses = course_paths(pool, workspace).await?;
    remove_concept(pool, note_path).await?;
    if let Some(concept) = course::concept_of(note_path, &courses, props) {
        sqlx::query(
            "INSERT INTO concepts (note_path, course_path, name, lecture) VALUES (?, ?, ?, ?)",
        )
        .bind(note_path)
        .bind(&concept.course_path)
        .bind(&concept.name)
        .bind(&concept.lecture)
        .execute(pool)
        .await?;
        for source in &concept.sources {
            sqlx::query(
                "INSERT INTO concept_sources (concept_path, note, anchor) VALUES (?, ?, ?)",
            )
            .bind(note_path)
            .bind(&source.note)
            .bind(source.anchor.as_deref().unwrap_or(""))
            .execute(pool)
            .await?;
        }
    }
    Ok(())
}

pub async fn remove_concept(pool: &SqlitePool, note_path: &str) -> Result<()> {
    sqlx::query("DELETE FROM concepts WHERE note_path = ?")
        .bind(note_path)
        .execute(pool)
        .await?;
    sqlx::query("DELETE FROM concept_sources WHERE concept_path = ?")
        .bind(note_path)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn remove_lecture(pool: &SqlitePool, note_path: &str) -> Result<()> {
    sqlx::query("DELETE FROM lectures WHERE note_path = ?")
        .bind(note_path)
        .execute(pool)
        .await?;
    Ok(())
}

/// Rebuilds both tables for a workspace from the marker files and the stored
/// note properties. Run by the scan, never by `save_note`.
pub async fn reindex(pool: &SqlitePool, workspace: &str, root: &Path) -> Result<()> {
    let courses = course::discover(root).await?;
    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM courses WHERE workspace = ?")
        .bind(workspace)
        .execute(&mut *tx)
        .await?;
    for Course {
        path,
        name,
        language,
        code_language,
        ai,
    } in &courses
    {
        sqlx::query(
            "INSERT INTO courses (path, workspace, name, language, code_language, ai)
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(path)
        .bind(workspace)
        .bind(name)
        .bind(language)
        .bind(code_language)
        .bind(ai)
        .execute(&mut *tx)
        .await?;
    }
    sqlx::query(
        "DELETE FROM lectures WHERE note_path IN (SELECT path FROM notes WHERE workspace = ?)",
    )
    .bind(workspace)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "DELETE FROM concept_sources WHERE concept_path IN (SELECT path FROM notes WHERE workspace = ?)",
    )
    .bind(workspace)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "DELETE FROM concepts WHERE note_path IN (SELECT path FROM notes WHERE workspace = ?)",
    )
    .bind(workspace)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    for (path, json, _) in super::properties::all_properties(pool, workspace).await? {
        let props: Properties = serde_json::from_str(&json).unwrap_or_default();
        set_lecture(pool, workspace, &path, &props).await?;
        set_concept(pool, workspace, &path, &props).await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::notes::index_note;
    use crate::db::properties::set_properties;
    use crate::db::schema::run_migrations;
    use crate::models::NoteMetadata;
    use serde_json::json;

    async fn make_pool() -> SqlitePool {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        pool
    }

    async fn add_note(pool: &SqlitePool, ws: &str, path: &str, props: serde_json::Value) {
        let meta = NoteMetadata {
            id: path.into(),
            title: path.into(),
            path: path.into(),
            workspace: ws.into(),
            updated_at: 0,
        };
        index_note(pool, &meta).await.unwrap();
        set_properties(pool, path, props.as_object().unwrap(), None)
            .await
            .unwrap();
    }

    async fn snapshot(
        pool: &SqlitePool,
    ) -> (
        Vec<(String, String, String, bool)>,
        Vec<(String, String, i64)>,
    ) {
        let courses = sqlx::query_as("SELECT path, name, language, ai FROM courses ORDER BY path")
            .fetch_all(pool)
            .await
            .unwrap();
        let lectures = sqlx::query_as(
            "SELECT note_path, course_path, number FROM lectures ORDER BY note_path",
        )
        .fetch_all(pool)
        .await
        .unwrap();
        (courses, lectures)
    }

    async fn workspace() -> (tempfile::TempDir, String, [String; 3]) {
        let dir = tempfile::tempdir().unwrap();
        let course = dir.path().join("Logic and Computability");
        std::fs::create_dir_all(&course).unwrap();
        std::fs::write(
            course.join(course::MARKER),
            r#"{"v":1,"name":"Logic","language":"de","ai":true}"#,
        )
        .unwrap();
        let p = |n: &str| course.join(n).to_string_lossy().into_owned();
        let ws = dir.path().to_string_lossy().into_owned();
        let notes = [
            p("03 Equivalence Checking.md"),
            p("Introduction.md"),
            dir.path().join("loose.md").to_string_lossy().into_owned(),
        ];
        (dir, ws, notes)
    }

    #[tokio::test]
    async fn a_folder_with_the_marker_is_a_course_and_lectures_follow_the_property() {
        let (dir, ws, [lecture, intro, loose]) = workspace().await;
        let pool = make_pool().await;
        add_note(&pool, &ws, &lecture, json!({"lecture": 3})).await;
        add_note(&pool, &ws, &intro, json!({})).await;
        add_note(&pool, &ws, &loose, json!({"lecture": 9})).await;

        reindex(&pool, &ws, dir.path()).await.unwrap();

        let course_path = dir
            .path()
            .join("Logic and Computability")
            .to_string_lossy()
            .into_owned();
        let (courses, lectures) = snapshot(&pool).await;
        assert_eq!(
            courses,
            vec![(course_path.clone(), "Logic".into(), "de".into(), true)]
        );
        assert_eq!(lectures, vec![(lecture, course_path, 3)]);
    }

    #[tokio::test]
    async fn the_overview_lists_each_course_with_its_lectures_in_number_order() {
        let (dir, ws, [lecture, intro, loose]) = workspace().await;
        let pool = make_pool().await;
        let second = lecture.replace("03 Equivalence Checking", "01 Basics");
        add_note(&pool, &ws, &lecture, json!({"lecture": 3})).await;
        add_note(&pool, &ws, &second, json!({"lecture": 1})).await;
        add_note(&pool, &ws, &intro, json!({})).await;
        add_note(&pool, &ws, &loose, json!({})).await;
        reindex(&pool, &ws, dir.path()).await.unwrap();

        let overview = overview(&pool, &ws).await.unwrap();

        assert_eq!(overview.len(), 1);
        assert_eq!(overview[0].name, "Logic");
        let numbers: Vec<_> = overview[0].lectures.iter().map(|l| l.number).collect();
        assert_eq!(numbers, vec![1, 3]);
        assert_eq!(overview[0].lectures[1].path, lecture);
        assert_eq!(overview[0].lectures[1].title, lecture);
    }

    #[tokio::test]
    async fn a_fresh_database_reindexed_gets_the_same_tables() {
        let (dir, ws, [lecture, intro, loose]) = workspace().await;
        let build = || async {
            let pool = make_pool().await;
            add_note(&pool, &ws, &lecture, json!({"lecture": 3})).await;
            add_note(&pool, &ws, &intro, json!({})).await;
            add_note(&pool, &ws, &loose, json!({})).await;
            reindex(&pool, &ws, dir.path()).await.unwrap();
            pool
        };
        let first = build().await;
        let before = snapshot(&first).await;
        reindex(&first, &ws, dir.path()).await.unwrap();
        assert_eq!(snapshot(&first).await, before, "reindex is idempotent");

        let rebuilt = build().await;
        assert_eq!(snapshot(&rebuilt).await, before);
        assert!(!before.0.is_empty() && !before.1.is_empty());
    }

    #[tokio::test]
    async fn removing_the_marker_drops_the_course_and_its_lectures() {
        let (dir, ws, [lecture, ..]) = workspace().await;
        let pool = make_pool().await;
        add_note(&pool, &ws, &lecture, json!({"lecture": 3})).await;
        reindex(&pool, &ws, dir.path()).await.unwrap();
        std::fs::remove_file(
            dir.path()
                .join("Logic and Computability")
                .join(course::MARKER),
        )
        .unwrap();
        reindex(&pool, &ws, dir.path()).await.unwrap();
        assert_eq!(snapshot(&pool).await, (vec![], vec![]));
    }

    #[tokio::test]
    async fn set_lecture_follows_an_edit_of_the_property() {
        let (dir, ws, [lecture, ..]) = workspace().await;
        let pool = make_pool().await;
        add_note(&pool, &ws, &lecture, json!({})).await;
        reindex(&pool, &ws, dir.path()).await.unwrap();
        set_lecture(
            &pool,
            &ws,
            &lecture,
            json!({"lecture": 4}).as_object().unwrap(),
        )
        .await
        .unwrap();
        assert_eq!(snapshot(&pool).await.1[0].2, 4);
        set_lecture(&pool, &ws, &lecture, &Properties::new())
            .await
            .unwrap();
        assert!(snapshot(&pool).await.1.is_empty());
    }
    #[tokio::test]
    async fn concept_files_reindex_with_their_slide_sources_and_follow_edits() {
        let (dir, ws, [lecture, ..]) = workspace().await;
        let concept = dir
            .path()
            .join("Logic and Computability")
            .join("Concepts")
            .join("Halting Problem.md")
            .to_string_lossy()
            .into_owned();
        let pool = make_pool().await;
        add_note(&pool, &ws, &lecture, json!({"lecture": 3})).await;
        add_note(
            &pool,
            &ws,
            &concept,
            json!({"name": "Halting", "lecture": "[[03 Equivalence Checking]]", "sources": ["[[03 Equivalence Checking#s12]]"]}),
        )
        .await;
        let rows = || async {
            let c: Vec<(String, String, Option<String>)> =
                sqlx::query_as("SELECT note_path, name, lecture FROM concepts")
                    .fetch_all(&pool)
                    .await
                    .unwrap();
            let s: Vec<(String, String, String)> =
                sqlx::query_as("SELECT concept_path, note, anchor FROM concept_sources")
                    .fetch_all(&pool)
                    .await
                    .unwrap();
            (c, s)
        };

        reindex(&pool, &ws, dir.path()).await.unwrap();
        let first = rows().await;
        assert_eq!(
            first,
            (
                vec![(
                    concept.clone(),
                    "Halting".into(),
                    Some("03 Equivalence Checking".into())
                )],
                vec![(
                    concept.clone(),
                    "03 Equivalence Checking".into(),
                    "s12".into()
                )]
            )
        );
        reindex(&pool, &ws, dir.path()).await.unwrap();
        assert_eq!(rows().await, first, "reindex is idempotent");

        set_concept(
            &pool,
            &ws,
            &concept,
            json!({"sources": []}).as_object().unwrap(),
        )
        .await
        .unwrap();
        let (c, s) = rows().await;
        assert_eq!(c[0].1, "Halting Problem");
        assert!(s.is_empty());
        remove_concept(&pool, &concept).await.unwrap();
        assert_eq!(rows().await, (vec![], vec![]));
    }
}
