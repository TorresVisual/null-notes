use super::notes::{create_folder_at, require_within_workspace, write_atomic};
use crate::commands::bases::create_note_with_properties_at;
use crate::course;
use crate::db::{self, DbPool};
use crate::models::NoteMetadata;
use serde_json::json;
use std::path::Path;
use tauri::State;

pub(crate) async fn create_course_at(
    workspace: &str,
    parent: &str,
    name: &str,
    language: &str,
    db: &DbPool,
) -> Result<String, String> {
    require_within_workspace(workspace, parent)?;
    let path = create_folder_at(parent, name)
        .await
        .map_err(|e| e.to_string())?;
    let marker = json!({ "v": 1, "name": name, "language": language, "ai": false });
    let text = serde_json::to_string_pretty(&marker).map_err(|e| e.to_string())? + "\n";
    write_atomic(&Path::new(&path).join(course::MARKER), &text)
        .await
        .map_err(|e| e.to_string())?;
    let course = course::parse_marker(Path::new(&path), &text);
    db::courses::upsert_course(db, workspace, &course)
        .await
        .map_err(|e| e.to_string())?;
    Ok(path)
}

pub(crate) async fn create_lecture_at(
    workspace: &str,
    course_path: &str,
    title: &str,
    number: Option<i64>,
    db: &DbPool,
) -> Result<NoteMetadata, String> {
    require_within_workspace(workspace, course_path)?;
    if !tokio::fs::try_exists(Path::new(course_path).join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?
    {
        return Err(format!("not a course folder: {course_path}"));
    }
    let number = match number {
        Some(n) => n,
        None => db::courses::next_lecture_number(db, course_path)
            .await
            .map_err(|e| e.to_string())?,
    };
    let mut props = crate::properties::Properties::new();
    props.insert("lecture".into(), json!(number));
    create_note_with_properties_at(workspace, course_path, title, &props, db).await
}

#[tauri::command]
pub async fn create_course(
    workspace: String,
    parent: String,
    name: String,
    language: String,
    db: State<'_, DbPool>,
) -> Result<String, String> {
    create_course_at(&workspace, &parent, &name, &language, &db).await
}

#[tauri::command]
pub async fn create_lecture(
    workspace: String,
    course: String,
    title: String,
    number: Option<i64>,
    db: State<'_, DbPool>,
) -> Result<NoteMetadata, String> {
    create_lecture_at(&workspace, &course, &title, number, &db).await
}

#[tauri::command]
pub async fn list_courses(
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<Vec<db::courses::CourseOverview>, String> {
    db::courses::overview(&db, &workspace)
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::schema::run_migrations;

    async fn make_pool() -> DbPool {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        pool
    }

    #[tokio::test]
    async fn a_course_and_its_lectures_are_the_agreed_files() {
        let dir = tempfile::tempdir().unwrap();
        let ws = dir.path().to_string_lossy().into_owned();
        let pool = make_pool().await;

        let course = create_course_at(&ws, &ws, "Logic and Computability", "de", &pool)
            .await
            .unwrap();
        let marker = std::fs::read_to_string(Path::new(&course).join(".course.json")).unwrap();
        assert_eq!(
            marker,
            "{\n  \"ai\": false,\n  \"language\": \"de\",\n  \"name\": \"Logic and Computability\",\n  \"v\": 1\n}\n"
        );

        let first = create_lecture_at(&ws, &course, "Propositional Logic", None, &pool)
            .await
            .unwrap();
        let second = create_lecture_at(&ws, &course, "Equivalence Checking", None, &pool)
            .await
            .unwrap();
        let text = std::fs::read_to_string(&first.path).unwrap();
        assert!(text.starts_with("---\nlecture: 1\n---\n"), "{text}");
        assert!(Path::new(&first.path).starts_with(&course));
        assert_eq!(
            std::fs::read_to_string(&second.path)
                .unwrap()
                .lines()
                .nth(1),
            Some("lecture: 2")
        );

        let row: (i64,) = sqlx::query_as("SELECT number FROM lectures WHERE note_path = ?")
            .bind(&second.path)
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(row.0, 2);
    }

    #[tokio::test]
    async fn a_lecture_needs_a_course_and_a_course_stays_inside_the_workspace() {
        let dir = tempfile::tempdir().unwrap();
        let ws = dir.path().to_string_lossy().into_owned();
        let pool = make_pool().await;
        assert!(create_lecture_at(&ws, &ws, "Loose", None, &pool)
            .await
            .is_err());
        let outside = tempfile::tempdir().unwrap();
        let outside = outside.path().to_string_lossy().into_owned();
        assert!(create_course_at(&ws, &outside, "Escape", "en", &pool)
            .await
            .is_err());
        assert!(create_course_at(&ws, &ws, "../Escape", "en", &pool)
            .await
            .is_err());
    }
}
