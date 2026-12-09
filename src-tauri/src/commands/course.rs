use super::notes::{create_folder_at, require_within_workspace, write_atomic};
use crate::commands::bases::create_note_with_properties_at;
use crate::course;
use crate::db::{self, DbPool};
use crate::models::NoteMetadata;
use crate::study_item::Content;
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::{Arc, Mutex};
use tauri::{Emitter, State};
use tokio::sync::Notify;

pub(crate) async fn create_course_at(
    workspace: &str,
    parent: &str,
    name: &str,
    language: Option<&str>,
    db: &DbPool,
) -> Result<String, String> {
    require_within_workspace(workspace, parent)?;
    let path = create_folder_at(parent, name)
        .await
        .map_err(|e| e.to_string())?;
    let mut marker = json!({ "v": 1, "name": name, "ai": false });
    if let Some(language) = language {
        marker["language"] = json!(language);
    }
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

/// Marks the open folder itself as a course, moving nothing.
pub(crate) async fn mark_course_at(workspace: &str, db: &DbPool) -> Result<(), String> {
    let dir = Path::new(workspace);
    let marker_path = dir.join(course::MARKER);
    if tokio::fs::try_exists(&marker_path)
        .await
        .map_err(|e| e.to_string())?
    {
        return Err("this workspace is already a course".into());
    }
    let name = dir.file_name().map(|n| n.to_string_lossy().into_owned());
    let marker = json!({ "v": 1, "name": name.unwrap_or_default(), "ai": false });
    let text = serde_json::to_string_pretty(&marker).map_err(|e| e.to_string())?
        + "
";
    write_atomic(&marker_path, &text)
        .await
        .map_err(|e| e.to_string())?;
    db::courses::upsert_course(db, workspace, &course::parse_marker(dir, &text))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn mark_workspace_course(workspace: String, db: State<'_, DbPool>) -> Result<(), String> {
    mark_course_at(&workspace, &db).await
}

/// Sets the course's AI opt-in (ADR 0003), leaving the rest of the marker as it
/// is. A marker that is not a JSON object is refused rather than replaced.
pub(crate) async fn set_course_ai_at(
    workspace: &str,
    course_dir: &str,
    enabled: bool,
    db: &DbPool,
) -> Result<(), String> {
    require_within_workspace(workspace, course_dir)?;
    let marker_path = Path::new(course_dir).join(course::MARKER);
    let current = tokio::fs::read_to_string(&marker_path)
        .await
        .map_err(|e| e.to_string())?;
    let mut marker = serde_json::from_str::<serde_json::Value>(&current)
        .ok()
        .filter(serde_json::Value::is_object)
        .ok_or(".course.json is not valid JSON: fix it before changing the AI setting")?;
    marker["ai"] = json!(enabled);
    let text = serde_json::to_string_pretty(&marker).map_err(|e| e.to_string())? + "\n";
    write_atomic(&marker_path, &text)
        .await
        .map_err(|e| e.to_string())?;
    let course = course::parse_marker(Path::new(course_dir), &text);
    db::courses::upsert_course(db, workspace, &course)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_course_ai(
    workspace: String,
    course_path: String,
    enabled: bool,
    db: State<'_, DbPool>,
) -> Result<(), String> {
    set_course_ai_at(&workspace, &course_path, enabled, &db).await
}

/// Gives a course with no explicit `language` the one its first material is
/// written in. An explicit value, `en` included, is never touched.
pub(crate) async fn set_language_if_unset(
    workspace: &str,
    course_dir: &str,
    text: &str,
    db: &DbPool,
) -> Result<(), String> {
    require_within_workspace(workspace, course_dir)?;
    let marker_path = Path::new(course_dir).join(course::MARKER);
    let current = tokio::fs::read_to_string(&marker_path)
        .await
        .map_err(|e| e.to_string())?;
    let Ok(mut marker) = serde_json::from_str::<serde_json::Value>(&current) else {
        return Ok(());
    };
    let unset = marker["language"].as_str().is_none_or(str::is_empty);
    if !unset || text.trim().is_empty() || !marker.is_object() {
        return Ok(());
    }
    marker["language"] = json!(course::detect_language(text));
    let updated = serde_json::to_string_pretty(&marker).map_err(|e| e.to_string())?
        + "
";
    write_atomic(&marker_path, &updated)
        .await
        .map_err(|e| e.to_string())?;
    db::courses::upsert_course(
        db,
        workspace,
        &course::parse_marker(Path::new(course_dir), &updated),
    )
    .await
    .map_err(|e| e.to_string())
}

/// The nearest ancestor folder of `note_path` that holds a course marker.
pub(crate) fn course_dir_of(note_path: &str) -> Option<String> {
    Path::new(note_path)
        .ancestors()
        .skip(1)
        .find(|dir| dir.join(course::MARKER).is_file())
        .map(|dir| dir.to_string_lossy().into_owned())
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
    language: Option<String>,
    db: State<'_, DbPool>,
) -> Result<String, String> {
    create_course_at(&workspace, &parent, &name, language.as_deref(), &db).await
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
pub async fn approve_draft(
    workspace: String,
    path: String,
    slides_path: Option<String>,
    overrides: Vec<String>,
) -> Result<(), String> {
    require_within_workspace(&workspace, &path)?;
    if let Some(slides) = &slides_path {
        require_within_workspace(&workspace, slides)?;
    }
    crate::ai::flags::approve(
        Path::new(&path),
        slides_path.as_deref().map(Path::new),
        &overrides,
    )
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn draft_flags(
    workspace: String,
    path: String,
    slides_path: String,
) -> Result<Vec<crate::ai::flags::Flag>, String> {
    require_within_workspace(&workspace, &path)?;
    require_within_workspace(&workspace, &slides_path)?;
    let slides = tokio::fs::read_to_string(&slides_path)
        .await
        .map_err(|e| e.to_string())?;
    let draft = tokio::fs::read_to_string(&path)
        .await
        .map_err(|e| e.to_string())?;
    Ok(crate::ai::flags::deterministic(&slides, &draft))
}

/// The model layer, run on request: it needs the note's course to have AI on.
#[tauri::command]
pub async fn judge_draft(
    workspace: String,
    path: String,
    slides_path: String,
) -> Result<Vec<crate::ai::flags::Flag>, String> {
    require_within_workspace(&workspace, &path)?;
    require_within_workspace(&workspace, &slides_path)?;
    let mut course = None;
    for dir in Path::new(&path).ancestors().skip(1) {
        if let Ok(text) = tokio::fs::read_to_string(dir.join(course::MARKER)).await {
            course = Some(course::parse_marker(dir, &text));
            break;
        }
    }
    let course = course.ok_or("this note is not in a course")?;
    let slides = tokio::fs::read_to_string(&slides_path)
        .await
        .map_err(|e| e.to_string())?;
    let draft = tokio::fs::read_to_string(&path)
        .await
        .map_err(|e| e.to_string())?;
    crate::ai::flags::judge(&course, &slides, &draft)
        .await
        .map_err(|e| e.to_string())
}

/// The course, PNG bytes and note-relative Markdown path of `image_path`.
async fn course_image(
    workspace: &str,
    note_path: &str,
    image_path: &str,
) -> Result<(course::Course, Vec<u8>, String), String> {
    require_within_workspace(workspace, note_path)?;
    require_within_workspace(workspace, image_path)?;
    let dir = course_dir_of(note_path).ok_or("this note is not in a course")?;
    let marker = tokio::fs::read_to_string(Path::new(&dir).join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?;
    let course = course::parse_marker(Path::new(&dir), &marker);
    let relative = Path::new(image_path)
        .strip_prefix(Path::new(note_path).parent().unwrap_or(Path::new("")))
        .map_err(|_| "the image must be inside the note's folder".to_string())?
        .to_string_lossy()
        .replace('\\', "/")
        .replace(' ', "%20");
    let png = tokio::fs::read(image_path)
        .await
        .map_err(|e| e.to_string())?;
    if !png.starts_with(b"\x89PNG") {
        return Err("only PNG images can be converted".into());
    }
    Ok((course, png, relative))
}

/// The draft Mermaid block for the PNG at `image_path`, ready to insert in
/// `note_path`; writes nothing. Needs the note's course to have AI on.
#[tauri::command]
pub async fn image_to_mermaid(
    workspace: String,
    note_path: String,
    image_path: String,
) -> Result<String, String> {
    let (course, png, relative) = course_image(&workspace, &note_path, &image_path).await?;
    crate::ai::diagram::convert_for_course(&course, &png, &relative)
        .await
        .map_err(|e| e.to_string())
}

/// A step-language draft (program, entry, input, checks) for the pseudocode in
/// `note_path`'s algorithm block; runs nothing and writes nothing. Needs the
/// note's course to have AI on.
#[tauri::command]
pub async fn draft_trace(
    workspace: String,
    note_path: String,
    pseudocode: String,
) -> Result<serde_json::Value, String> {
    require_within_workspace(&workspace, &note_path)?;
    let dir = course_dir_of(&note_path).ok_or("this note is not in a course")?;
    let marker = tokio::fs::read_to_string(Path::new(&dir).join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?;
    let course = course::parse_marker(Path::new(&dir), &marker);
    crate::ai::trace::draft_for_course(&course, &pseudocode)
        .await
        .map_err(|e| e.to_string())
}

/// Notes whose study items are being generated. Two runs on one note both read
/// `Study/` before either wrote, so each skipped nothing of the other's.
#[derive(Default)]
pub struct GenerateState(Mutex<HashSet<String>>);

pub struct Generating<'a>(&'a GenerateState, String);

impl GenerateState {
    fn begin(&self, note_path: &str) -> Result<Generating<'_>, String> {
        let mut running = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if !running.insert(note_path.to_string()) {
            return Err("study items are already being generated from this note".into());
        }
        Ok(Generating(self, note_path.to_string()))
    }
}

impl Drop for Generating<'_> {
    fn drop(&mut self) {
        let mut running = self.0 .0.lock().unwrap_or_else(|e| e.into_inner());
        running.remove(&self.1);
    }
}

/// Drafts the concepts of the approved lecture note at `note_path` into its
/// course's `Concepts/` folder. Needs the course to have AI on.
#[tauri::command]
pub async fn extract_concepts(
    workspace: String,
    note_path: String,
) -> Result<crate::ai::concepts::Report, String> {
    require_within_workspace(&workspace, &note_path)?;
    let dir = course_dir_of(&note_path).ok_or("this note is not in a course")?;
    let marker = tokio::fs::read_to_string(Path::new(&dir).join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?;
    let course = course::parse_marker(Path::new(&dir), &marker);
    crate::ai::concepts::run_for_course(&course, Path::new(&note_path))
        .await
        .map_err(|e| e.to_string())
}

/// Drafts recall questions from the approved lecture note at `note_path` into
/// its course's `Study/` folder. Needs the course to have AI on.
#[tauri::command]
pub async fn generate_recall(
    state: State<'_, GenerateState>,
    workspace: String,
    note_path: String,
) -> Result<crate::ai::concepts::Report, String> {
    require_within_workspace(&workspace, &note_path)?;
    let _running = state.begin(&note_path)?;
    let dir = course_dir_of(&note_path).ok_or("this note is not in a course")?;
    let marker = tokio::fs::read_to_string(Path::new(&dir).join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?;
    let course = course::parse_marker(Path::new(&dir), &marker);
    crate::ai::recall::run_for_course(&course, Path::new(&note_path))
        .await
        .map_err(|e| e.to_string())
}

/// Drafts exercises with hints and checked solutions from the approved lecture
/// note at `note_path` into its course's `Study/` folder. Needs the course to have AI on.
#[tauri::command]
pub async fn generate_exercises(
    state: State<'_, GenerateState>,
    workspace: String,
    note_path: String,
) -> Result<crate::ai::concepts::Report, String> {
    require_within_workspace(&workspace, &note_path)?;
    let _running = state.begin(&note_path)?;
    let dir = course_dir_of(&note_path).ok_or("this note is not in a course")?;
    let marker = tokio::fs::read_to_string(Path::new(&dir).join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?;
    let course = course::parse_marker(Path::new(&dir), &marker);
    crate::ai::exercise::run_for_course(&course, Path::new(&note_path))
        .await
        .map_err(|e| e.to_string())
}

/// Drafts flashcards, answers checked against the note, from the approved lecture
/// note at `note_path` into its course's `Study/` folder. Needs the course to have AI on.
#[tauri::command]
pub async fn generate_flashcards(
    state: State<'_, GenerateState>,
    workspace: String,
    note_path: String,
) -> Result<crate::ai::concepts::Report, String> {
    require_within_workspace(&workspace, &note_path)?;
    let _running = state.begin(&note_path)?;
    let dir = course_dir_of(&note_path).ok_or("this note is not in a course")?;
    let marker = tokio::fs::read_to_string(Path::new(&dir).join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?;
    let course = course::parse_marker(Path::new(&dir), &marker);
    crate::ai::flashcard::run_for_course(&course, Path::new(&note_path))
        .await
        .map_err(|e| e.to_string())
}

/// Drafts coding challenges, each implementation task with tests its reference
/// solution passes, from the approved lecture note at `note_path` into its
/// course's `Study/` folder. Needs the course to have AI on.
#[tauri::command]
pub async fn generate_coding(
    workspace: String,
    note_path: String,
) -> Result<crate::ai::concepts::Report, String> {
    require_within_workspace(&workspace, &note_path)?;
    let dir = course_dir_of(&note_path).ok_or("this note is not in a course")?;
    let marker = tokio::fs::read_to_string(Path::new(&dir).join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?;
    let course = course::parse_marker(Path::new(&dir), &marker);
    crate::ai::coding::run_for_course(&course, Path::new(&note_path))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn concept_drafts(
    workspace: String,
    course_path: String,
) -> Result<Vec<crate::ai::concepts::View>, String> {
    require_within_workspace(&workspace, &course_path)?;
    crate::ai::concepts::drafts(Path::new(&course_path))
        .await
        .map_err(|e| e.to_string())
}

/// Every approved concept of the course with its mastery state and the attempts behind it.
#[tauri::command]
pub async fn course_mastery(
    workspace: String,
    course_path: String,
) -> Result<Vec<crate::study::view::ConceptMastery>, String> {
    require_within_workspace(&workspace, &course_path)?;
    let dir = Path::new(&course_path);
    let mut approved = crate::ai::recall::approved(dir).await;
    approved.sort_by(|a, b| a.name.cmp(&b.name));
    let names: Vec<String> = approved.iter().map(|c| c.name.clone()).collect();
    let attempts = crate::study_attempts::read_all(dir)
        .await
        .map_err(|e| e.to_string())?;
    let mut view = crate::study::view::build(&names, &attempts);
    for (m, c) in view.iter_mut().zip(approved) {
        m.requires = c.requires;
    }
    Ok(view)
}

/// Concepts whose spaced review is due, scheduled by the workspace's SM-2 or FSRS choice.
#[tauri::command]
pub async fn course_reviews(
    workspace: String,
    course_path: String,
) -> Result<Vec<crate::study::schedule::Review>, String> {
    require_within_workspace(&workspace, &course_path)?;
    let dir = Path::new(&course_path);
    let names: Vec<String> = crate::ai::recall::approved(dir)
        .await
        .into_iter()
        .map(|c| c.name)
        .collect();
    let attempts = crate::study_attempts::read_all(dir)
        .await
        .map_err(|e| e.to_string())?;
    let scheduler = super::scheduler::read_scheduler_at(&workspace).await;
    let today = chrono::Local::now().date_naive();
    Ok(crate::study::schedule::due(
        &names, &attempts, scheduler, today,
    ))
}

/// What to study next, weakest first, each with its reasons. An `examDate` in `.course.json` raises weak concepts as it nears.
#[tauri::command]
pub async fn course_queue(
    workspace: String,
    course_path: String,
) -> Result<Vec<crate::study::queue::Recommendation>, String> {
    require_within_workspace(&workspace, &course_path)?;
    let dir = Path::new(&course_path);
    let mut names: Vec<String> = crate::ai::recall::approved(dir)
        .await
        .into_iter()
        .map(|c| c.name)
        .collect();
    names.sort();
    let attempts = crate::study_attempts::read_all(dir)
        .await
        .map_err(|e| e.to_string())?;
    let exam = tokio::fs::read_to_string(dir.join(course::MARKER))
        .await
        .ok()
        .and_then(|t| course::exam_date(&t));
    let today = chrono::Local::now().date_naive();
    Ok(crate::study::queue::recommend(
        &names, &attempts, today, exam,
    ))
}

async fn study_settings(workspace: &str) -> String {
    tokio::fs::read_to_string(Path::new(workspace).join(course::STUDY_FILE))
        .await
        .unwrap_or_default()
}

#[tauri::command]
pub async fn get_gamification(workspace: String) -> Result<bool, String> {
    Ok(course::gamification_enabled(
        "",
        &study_settings(&workspace).await,
    ))
}

#[tauri::command]
pub async fn set_gamification(workspace: String, enabled: bool) -> Result<(), String> {
    let text = format!("{{\n  \"gamification\": {enabled}\n}}\n");
    write_atomic(&Path::new(&workspace).join(course::STUDY_FILE), &text)
        .await
        .map_err(|e| e.to_string())
}

/// XP, level, streak and quests, or `None` when switched off by the course or the workspace.
#[tauri::command]
pub async fn course_game(
    workspace: String,
    course_path: String,
) -> Result<Option<crate::study::game::Game>, String> {
    require_within_workspace(&workspace, &course_path)?;
    let dir = Path::new(&course_path);
    let marker = tokio::fs::read_to_string(dir.join(course::MARKER))
        .await
        .unwrap_or_default();
    if !course::gamification_enabled(&marker, &study_settings(&workspace).await) {
        return Ok(None);
    }
    let approved = crate::ai::recall::approved(dir).await;
    let mut names: Vec<String> = approved.iter().map(|c| c.name.clone()).collect();
    names.sort();
    let attempts = crate::study_attempts::read_all(dir)
        .await
        .map_err(|e| e.to_string())?;
    let today = chrono::Local::now().date_naive();
    Ok(Some(crate::study::game::build(
        &names,
        &homes(&approved),
        &attempts,
        today,
        course::exam_date(&marker),
    )))
}

#[tauri::command]
pub async fn approve_concept(
    workspace: String,
    course_path: String,
    path: String,
    overrides: Vec<String>,
) -> Result<(), String> {
    require_within_workspace(&workspace, &course_path)?;
    require_within_workspace(&workspace, &path)?;
    crate::ai::concepts::approve(Path::new(&course_path), Path::new(&path), &overrides)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn reject_concept(
    workspace: String,
    course_path: String,
    path: String,
) -> Result<(), String> {
    require_within_workspace(&workspace, &course_path)?;
    require_within_workspace(&workspace, &path)?;
    crate::ai::concepts::reject(Path::new(&course_path), Path::new(&path))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn item_drafts(
    workspace: String,
    course_path: String,
) -> Result<Vec<crate::ai::items::View>, String> {
    require_within_workspace(&workspace, &course_path)?;
    crate::ai::items::drafts(Path::new(&course_path))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn approve_item(
    workspace: String,
    course_path: String,
    path: String,
) -> Result<(), String> {
    require_within_workspace(&workspace, &course_path)?;
    require_within_workspace(&workspace, &path)?;
    crate::ai::items::approve(Path::new(&course_path), Path::new(&path))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn reject_item(
    workspace: String,
    course_path: String,
    path: String,
) -> Result<(), String> {
    require_within_workspace(&workspace, &course_path)?;
    require_within_workspace(&workspace, &path)?;
    crate::ai::items::reject(Path::new(&course_path), Path::new(&path))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn edit_item(
    workspace: String,
    course_path: String,
    path: String,
    text: String,
) -> Result<(), String> {
    require_within_workspace(&workspace, &course_path)?;
    require_within_workspace(&workspace, &path)?;
    crate::ai::items::edit(Path::new(&course_path), Path::new(&path), &text)
        .await
        .map_err(|e| e.to_string())
}

/// This machine's id for its attempt-log file; kept in the app data dir so it never syncs.
pub(crate) async fn device_id<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> Result<String, String> {
    use tauri::Manager;
    let file = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("device-id");
    if let Ok(id) = tokio::fs::read_to_string(&file).await {
        let id = id.trim();
        if !id.is_empty() {
            return Ok(id.to_string());
        }
    }
    let id = uuid::Uuid::new_v4().to_string();
    write_atomic(&file, &id).await.map_err(|e| e.to_string())?;
    Ok(id)
}

fn lesson_course(workspace: &str, note_path: &str) -> Result<String, String> {
    require_within_workspace(workspace, note_path)?;
    course_dir_of(note_path).ok_or_else(|| "this note is not in a course".into())
}

/// The prompt that teaches a lecture in an outside chat.
#[tauri::command]
pub async fn lesson_prompt(workspace: String, note_path: String) -> Result<String, String> {
    let dir = lesson_course(&workspace, &note_path)?;
    crate::study::lesson::prompt(Path::new(&dir), Path::new(&note_path))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn read_lesson_result(
    workspace: String,
    note_path: String,
    text: String,
) -> Result<crate::study::lesson::Parsed, String> {
    let dir = lesson_course(&workspace, &note_path)?;
    crate::study::lesson::read_result(Path::new(&dir), Path::new(&note_path), &text)
        .await
        .map_err(|e| e.to_string())
}

/// Logs the lesson statuses the student confirmed.
#[tauri::command]
pub async fn record_lesson(
    app: tauri::AppHandle,
    workspace: String,
    note_path: String,
    entries: Vec<crate::study::lesson::Entry>,
) -> Result<(), String> {
    let dir = lesson_course(&workspace, &note_path)?;
    let device = device_id(&app).await?;
    crate::study::lesson::record(Path::new(&dir), &device, Path::new(&note_path), &entries)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn practice_questions(
    workspace: String,
    course_path: String,
) -> Result<Vec<crate::ai::practice::PracticeQuestion>, String> {
    require_within_workspace(&workspace, &course_path)?;
    crate::ai::practice::questions(Path::new(&course_path))
        .await
        .map_err(|e| e.to_string())
}

/// Critiques a free-text answer; the critique is logged as advice, never evidence.
#[tauri::command]
pub async fn critique_answer(
    app: tauri::AppHandle,
    workspace: String,
    course_path: String,
    item: String,
    id: String,
    answer: String,
) -> Result<CritiqueView, String> {
    require_within_workspace(&workspace, &course_path)?;
    let marker = tokio::fs::read_to_string(Path::new(&course_path).join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?;
    let course = course::parse_marker(Path::new(&course_path), &marker);
    let device = device_id(&app).await?;
    let c = crate::ai::practice::critique_for_course(&course, &device, &item, &id, &answer)
        .await
        .map_err(|e| e.to_string())?;
    Ok(CritiqueView {
        feedback: c.feedback,
        advice: c.advice,
        follow_up: c.follow_up,
    })
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CritiqueView {
    pub feedback: String,
    pub advice: f64,
    pub follow_up: Option<String>,
}

/// Logs the student's own grade of an answer, 0 to 1.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn grade_answer(
    app: tauri::AppHandle,
    workspace: String,
    course_path: String,
    item: String,
    id: String,
    answer: String,
    score: f64,
    hints_used: u32,
) -> Result<(), String> {
    require_within_workspace(&workspace, &course_path)?;
    let device = device_id(&app).await?;
    crate::ai::practice::grade(
        Path::new(&course_path),
        &device,
        &item,
        &id,
        &answer,
        score,
        hints_used,
    )
    .await
    .map_err(|e| e.to_string())
}

/// Logs a scored next-step prediction on an algorithm trace; the frontend
/// scored it deterministically from the trace.
#[tauri::command]
pub async fn log_prediction(
    app: tauri::AppHandle,
    db: State<'_, DbPool>,
    workspace: String,
    note_path: String,
    frame: u32,
    answer: String,
    score: f64,
) -> Result<(), String> {
    require_within_workspace(&workspace, &note_path)?;
    let device = device_id(&app).await?;
    crate::predict_evidence::log(&db, &workspace, &note_path, frame, &answer, score, &device)
        .await
        .map_err(|e| e.to_string())
}

/// Runs the student's code against an approved coding item's tests. Only an
/// explicit click reaches this, never a note open or sync.
#[tauri::command]
pub async fn run_challenge(
    app: tauri::AppHandle,
    workspace: String,
    course_path: String,
    item: String,
    id: String,
    code: String,
) -> Result<bool, String> {
    require_within_workspace(&workspace, &course_path)?;
    let device = device_id(&app).await?;
    crate::ai::practice::run_challenge(
        Path::new(&course_path),
        &device,
        &item,
        &id,
        &code,
        &crate::ai::coding::run_tests,
    )
    .await
    .map_err(|e| e.to_string())
}

/// The constructs a pseudocode challenge requires that `code` lacks; nothing is run.
#[tauri::command]
pub async fn check_pseudocode(
    workspace: String,
    course_path: String,
    item: String,
    id: String,
    code: String,
) -> Result<Vec<String>, String> {
    require_within_workspace(&workspace, &course_path)?;
    crate::ai::practice::check_pseudocode(Path::new(&course_path), &item, &id, &code)
        .await
        .map_err(|e| e.to_string())
}

/// Stores `svg` as `<image stem>-redraw.svg` in the note's `.assets` sidecar and
/// returns its Markdown-ready relative path.
async fn store_svg(note_path: &str, image_path: &str, svg: &str) -> Result<String, String> {
    let stem = Path::new(image_path)
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy();
    let name = format!("{stem}-redraw.svg");
    let dir = super::assets::assets_dir_for(note_path);
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| e.to_string())?;
    write_atomic(&Path::new(&dir).join(&name), svg)
        .await
        .map_err(|e| e.to_string())?;
    Ok(format!(
        "{}/{}",
        super::assets::assets_dir_name(note_path).replace(' ', "%20"),
        name.replace(' ', "%20")
    ))
}

/// For a figure Mermaid cannot express: redraws the PNG at `image_path` as an
/// SVG sidecar beside `note_path` and returns the draft block embedding it.
#[tauri::command]
pub async fn image_to_svg(
    workspace: String,
    note_path: String,
    image_path: String,
) -> Result<String, String> {
    let (course, png, image_ref) = course_image(&workspace, &note_path, &image_path).await?;
    let svg = crate::ai::diagram::convert_svg_for_course(&course, &png)
        .await
        .map_err(|e| e.to_string())?;
    let svg_ref = store_svg(&note_path, &image_path, &svg).await?;
    Ok(crate::ai::diagram::svg_block(&svg_ref, &image_ref))
}

#[tauri::command]
pub async fn draft_versions(workspace: String, path: String) -> Result<Vec<String>, String> {
    require_within_workspace(&workspace, &path)?;
    crate::ai::draft::version_texts(Path::new(&path))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn record_draft_version(
    workspace: String,
    path: String,
    text: String,
) -> Result<(), String> {
    require_within_workspace(&workspace, &path)?;
    crate::ai::draft::record(Path::new(&path), &text)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn list_courses(
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<Vec<db::courses::CourseOverview>, String> {
    let mut courses = db::courses::overview(&db, &workspace)
        .await
        .map_err(|e| e.to_string())?;
    for lecture in courses.iter_mut().flat_map(|c| c.lectures.iter_mut()) {
        lecture.materials = materials_of(&lecture.path).await;
    }
    Ok(courses)
}

#[tauri::command]
pub async fn course_status(
    workspace: String,
    course_path: String,
    db: State<'_, DbPool>,
) -> Result<Vec<crate::study::status::LectureStatus>, String> {
    require_within_workspace(&workspace, &course_path)?;
    let lectures: Vec<String> = db::courses::overview(&db, &workspace)
        .await
        .map_err(|e| e.to_string())?
        .into_iter()
        .filter(|c| c.path == course_path)
        .flat_map(|c| c.lectures)
        .map(|l| l.path)
        .collect();
    Ok(crate::study::status::of_course(Path::new(&course_path), &lectures).await)
}

/// Supplementary files live in the lecture's `.pdf` sidecar, which rename,
/// move and trash already carry along with the note.
fn materials_dir(note_path: &str) -> std::path::PathBuf {
    Path::new(&super::sidecar_dir_for(note_path, "pdf")).join("materials")
}

pub(crate) async fn materials_of(note_path: &str) -> Vec<String> {
    let mut names = Vec::new();
    if let Ok(mut dir) = tokio::fs::read_dir(materials_dir(note_path)).await {
        while let Ok(Some(entry)) = dir.next_entry().await {
            if entry.file_type().await.is_ok_and(|t| t.is_file()) {
                names.push(entry.file_name().to_string_lossy().into_owned());
            }
        }
    }
    names.sort();
    names
}

pub(crate) async fn attach_material_at(
    workspace: &str,
    note_path: &str,
    file: &str,
    db: &DbPool,
) -> Result<String, String> {
    require_within_workspace(workspace, note_path)?;
    let source = Path::new(file);
    let name = source
        .file_name()
        .ok_or_else(|| format!("not a file: {file}"))?
        .to_string_lossy()
        .into_owned();
    let dir = materials_dir(note_path);
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| e.to_string())?;
    let stem = Path::new(&name)
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    let ext = Path::new(&name)
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();
    let mut target = dir.join(&name);
    let mut n = 2;
    while tokio::fs::try_exists(&target)
        .await
        .map_err(|e| e.to_string())?
    {
        target = dir.join(format!("{stem} {n}{ext}"));
        n += 1;
    }
    tokio::fs::copy(source, &target)
        .await
        .map_err(|e| e.to_string())?;
    if let Some(course) = course_dir_of(note_path) {
        let pdf = target.clone();
        let text = tokio::task::spawn_blocking(move || {
            crate::pdf::extract::extract_pages(&pdf).map(|p| crate::pdf::extract::pages_to_text(&p))
        })
        .await
        .map_err(|e| e.to_string())?
        .unwrap_or_default();
        set_language_if_unset(workspace, &course, &text, db).await?;
    }
    Ok(target.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn attach_material(
    workspace: String,
    note_path: String,
    file: String,
    db: State<'_, DbPool>,
) -> Result<String, String> {
    attach_material_at(&workspace, &note_path, &file, &db).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::schema::run_migrations;

    #[test]
    fn a_note_generates_one_run_at_a_time_and_frees_it_afterwards() {
        let state = GenerateState::default();
        let first = state.begin("a.md").unwrap();
        assert!(state.begin("a.md").is_err());
        assert!(state.begin("b.md").is_ok());
        drop(first);
        assert!(state.begin("a.md").is_ok());
    }

    #[tokio::test]
    async fn the_workspace_gamification_switch_round_trips() {
        let tmp = tempfile::tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        assert!(get_gamification(ws.clone()).await.unwrap());
        set_gamification(ws.clone(), false).await.unwrap();
        assert!(!get_gamification(ws.clone()).await.unwrap());
        assert!(course_game(ws.clone(), ws).await.unwrap().is_none());
    }

    #[tokio::test]
    async fn anki_export_holds_approved_and_own_cards_but_no_draft() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        std::fs::write(dir.join(course::MARKER), "{\"name\":\"Logic\"}").unwrap();
        std::fs::create_dir(dir.join("Study")).unwrap();
        for (file, status) in [
            ("own", ""),
            (
                "approved",
                "status: approved
",
            ),
            (
                "draft",
                "status: draft
",
            ),
        ] {
            let text = format!(
                "---
type: flashcard
{status}---
{file} q :: a
"
            );
            std::fs::write(dir.join("Study").join(format!("{file}.md")), text).unwrap();
        }
        let ws = dir.to_string_lossy().into_owned();
        let dest = dir.join("cards.txt");

        let report = export_anki(ws.clone(), ws.clone(), dest.to_string_lossy().into_owned())
            .await
            .unwrap();

        let text = std::fs::read_to_string(&dest).unwrap();
        assert_eq!(report.cards, 2);
        assert!(text.contains("own q") && text.contains("approved q"));
        assert!(!text.contains("draft q"));

        let note = dir.join("Study/own.md").to_string_lossy().into_owned();
        assert!(export_anki(ws.clone(), ws, note).await.is_err());
    }

    #[tokio::test]
    async fn the_ai_switch_changes_only_ai_in_the_marker() {
        let dir = tempfile::tempdir().unwrap();
        let ws = dir.path().to_string_lossy().into_owned();
        let pool = make_pool().await;
        let marker = dir.path().join(course::MARKER);
        std::fs::write(
            &marker,
            r#"{"name":"Logic","ai":false,"examDate":"2027-01-10"}"#,
        )
        .unwrap();

        set_course_ai_at(&ws, &ws, true, &pool).await.unwrap();

        let value: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&marker).unwrap()).unwrap();
        assert_eq!(
            value,
            json!({"name": "Logic", "ai": true, "examDate": "2027-01-10"})
        );

        std::fs::write(&marker, "not json").unwrap();
        assert!(set_course_ai_at(&ws, &ws, true, &pool).await.is_err());
        assert_eq!(std::fs::read_to_string(&marker).unwrap(), "not json");
    }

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
    async fn an_svg_lands_in_the_notes_assets_sidecar_inside_the_workspace() {
        let dir = tempfile::tempdir().unwrap();
        let note = dir
            .path()
            .join("Lecture 7.md")
            .to_string_lossy()
            .into_owned();
        let image = dir.path().join("Lecture 7.pdf/fig 1.png");
        let svg = "<svg viewBox=\"0 0 1 1\"></svg>";

        let rel = store_svg(&note, &image.to_string_lossy(), svg)
            .await
            .unwrap();

        assert_eq!(rel, "Lecture%207.assets/fig%201-redraw.svg");
        let file = dir.path().join("Lecture 7.assets/fig 1-redraw.svg");
        assert_eq!(std::fs::read_to_string(file).unwrap(), svg);
    }

    #[tokio::test]
    async fn a_course_and_its_lectures_are_the_agreed_files() {
        let dir = tempfile::tempdir().unwrap();
        let ws = dir.path().to_string_lossy().into_owned();
        let pool = make_pool().await;

        let course = create_course_at(&ws, &ws, "Logic and Computability", Some("de"), &pool)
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
    async fn attached_materials_land_in_the_lecture_sidecar_and_never_overwrite() {
        let dir = tempfile::tempdir().unwrap();
        let ws = dir.path().to_string_lossy().into_owned();
        let pool = make_pool().await;
        let note = dir
            .path()
            .join("01 Intro.md")
            .to_string_lossy()
            .into_owned();
        let file = dir.path().join("sheet.pdf");
        std::fs::write(&file, b"one").unwrap();
        let file = file.to_string_lossy().into_owned();

        attach_material_at(&ws, &note, &file, &pool).await.unwrap();
        std::fs::write(&file, b"two").unwrap();
        attach_material_at(&ws, &note, &file, &pool).await.unwrap();

        assert_eq!(materials_of(&note).await, vec!["sheet 2.pdf", "sheet.pdf"]);
        let kept = dir
            .path()
            .join("01 Intro.pdf")
            .join("materials")
            .join("sheet.pdf");
        assert_eq!(std::fs::read(kept).unwrap(), b"one");
        let outside = tempfile::tempdir().unwrap();
        let escaped = outside.path().join("X.md").to_string_lossy().into_owned();
        assert!(attach_material_at(&ws, &escaped, &file, &pool)
            .await
            .is_err());
    }

    #[tokio::test]
    async fn the_first_material_sets_an_unset_language_and_never_overwrites() {
        let dir = tempfile::tempdir().unwrap();
        let ws = dir.path().to_string_lossy().into_owned();
        let pool = make_pool().await;
        let de = "Wir zeigen, dass die Formel nicht erfüllbar ist.";

        let unset = create_course_at(&ws, &ws, "Logik", None, &pool)
            .await
            .unwrap();
        let marker = || std::fs::read_to_string(Path::new(&unset).join(".course.json")).unwrap();
        assert!(!marker().contains("language"));
        set_language_if_unset(&ws, &unset, de, &pool).await.unwrap();
        assert!(marker().contains("\"language\": \"de\""), "{}", marker());
        let row: (String,) = sqlx::query_as("SELECT language FROM courses WHERE path = ?")
            .bind(&unset)
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(row.0, "de");

        let explicit = create_course_at(&ws, &ws, "Logic", Some("en"), &pool)
            .await
            .unwrap();
        set_language_if_unset(&ws, &explicit, de, &pool)
            .await
            .unwrap();
        let text = std::fs::read_to_string(Path::new(&explicit).join(".course.json")).unwrap();
        assert!(text.contains("\"language\": \"en\""), "{text}");
    }

    #[tokio::test]
    async fn marking_a_workspace_adds_only_the_marker_and_never_replaces_one() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("Logic");
        std::fs::create_dir(&root).unwrap();
        std::fs::write(root.join("Intro.md"), "text").unwrap();
        let ws = root.to_string_lossy().into_owned();
        let pool = make_pool().await;

        mark_course_at(&ws, &pool).await.unwrap();
        let marker = || std::fs::read_to_string(root.join(".course.json")).unwrap();
        assert_eq!(
            marker(),
            "{
  \"ai\": false,
  \"name\": \"Logic\",
  \"v\": 1
}
"
        );
        assert_eq!(
            std::fs::read_to_string(root.join("Intro.md")).unwrap(),
            "text"
        );

        std::fs::write(root.join(".course.json"), "{\"ai\": true}").unwrap();
        assert!(mark_course_at(&ws, &pool).await.is_err());
        assert_eq!(marker(), "{\"ai\": true}");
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
        assert!(create_course_at(&ws, &outside, "Escape", Some("en"), &pool)
            .await
            .is_err());
        assert!(create_course_at(&ws, &ws, "../Escape", Some("en"), &pool)
            .await
            .is_err());
    }
}

/// Keeps a reviewed section and the slides it cites as a candidate golden case
/// for the note-generation eval, in the app data dir (it stays on this machine).
#[tauri::command]
pub async fn save_eval_candidate(
    app: tauri::AppHandle,
    workspace: String,
    slides_path: String,
    section: String,
) -> Result<String, String> {
    use tauri::Manager;
    require_within_workspace(&workspace, &slides_path)?;
    let slides = tokio::fs::read_to_string(&slides_path)
        .await
        .map_err(|e| e.to_string())?;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("eval-candidates");
    let name = chrono::Utc::now().format("%Y%m%d-%H%M%S").to_string();
    crate::ai::eval::save_candidate(&dir, &name, &slides, &section)
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

/// Cancel handles of the running lecture chains, by slides path.
#[derive(Default)]
pub struct ProcessState(Mutex<HashMap<String, Arc<Notify>>>);

/// The lecture's course, its slides note and the notes note beside it.
async fn lecture_paths(
    workspace: &str,
    slides_path: &str,
) -> Result<(course::Course, std::path::PathBuf), String> {
    require_within_workspace(workspace, slides_path)?;
    let dir = course_dir_of(slides_path).ok_or("this note is not in a course")?;
    let marker = tokio::fs::read_to_string(Path::new(&dir).join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?;
    let slides = Path::new(slides_path);
    let stem = slides.file_stem().unwrap_or_default().to_string_lossy();
    Ok((
        course::parse_marker(Path::new(&dir), &marker),
        slides.with_file_name(format!("{stem} Notes.md")),
    ))
}

/// The steps and model runs `process_lecture` would make now; changes nothing.
#[tauri::command]
pub async fn plan_lecture(
    workspace: String,
    slides_path: String,
) -> Result<crate::ai::process::Plan, String> {
    let (_, notes) = lecture_paths(&workspace, &slides_path).await?;
    let slides = tokio::fs::read_to_string(&slides_path)
        .await
        .map_err(|e| e.to_string())?;
    let notes = tokio::fs::read_to_string(notes).await.ok();
    Ok(crate::ai::process::plan(&slides, notes.as_deref()))
}

/// Drafts, checks and extracts concepts for a lecture, stopping at each review.
/// Needs the course to have AI on; approves nothing. Progress arrives as
/// `lecture-process` events, what the model says as `lecture-output` events.
#[tauri::command]
pub async fn process_lecture(
    app: tauri::AppHandle,
    state: State<'_, ProcessState>,
    workspace: String,
    slides_path: String,
) -> Result<crate::ai::process::Outcome, String> {
    let (course, notes) = lecture_paths(&workspace, &slides_path).await?;
    let cancel = Arc::new(Notify::new());
    {
        let mut running = state.0.lock().unwrap_or_else(|e| e.into_inner());
        if running.contains_key(&slides_path) {
            return Err("this lecture is already being processed".into());
        }
        running.insert(slides_path.clone(), cancel.clone());
    }
    let path = slides_path.clone();
    let (output_app, output_path) = (app.clone(), slides_path.clone());
    let result = crate::ai::process::run_for_course(
        &course,
        Path::new(&slides_path),
        &notes,
        cancel.notified(),
        |event| {
            let _ = app.emit("lecture-process", json!({ "path": path, "event": event }));
        },
        move |kind, text| {
            let payload = json!({ "path": output_path, "kind": kind, "text": text });
            let _ = output_app.emit("lecture-output", payload);
        },
    )
    .await;
    state
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&slides_path);
    result.map_err(|e| e.to_string())
}

#[tauri::command]
pub fn cancel_process_lecture(state: State<'_, ProcessState>, slides_path: String) {
    if let Some(cancel) = state
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(&slides_path)
    {
        cancel.notify_one();
    }
}

/// Drafts exercises from a past exam's PDF or PNG screenshots (named after the
/// first file), repaired against the page images and flagged when unverified.
/// Needs the course to have AI on.
#[tauri::command]
pub async fn import_past_exam(
    workspace: String,
    course_path: String,
    files: Vec<String>,
) -> Result<crate::ai::concepts::Report, String> {
    require_within_workspace(&workspace, &course_path)?;
    let marker = tokio::fs::read_to_string(Path::new(&course_path).join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?;
    let course = course::parse_marker(Path::new(&course_path), &marker);
    let files: Vec<std::path::PathBuf> = files.into_iter().map(Into::into).collect();
    crate::ai::past_exam::run_for_course(&course, &files)
        .await
        .map_err(|e| e.to_string())
}

/// Names of the past exams the course has imported items from.
#[tauri::command]
pub async fn list_past_exams(
    workspace: String,
    course_path: String,
) -> Result<Vec<String>, String> {
    require_within_workspace(&workspace, &course_path)?;
    Ok(crate::ai::past_exam::names(Path::new(&course_path)).await)
}

/// Stores a mock-exam spec as workspace data under the course's `Study/Exams/`.
#[tauri::command]
pub async fn save_exam_spec(
    workspace: String,
    course_path: String,
    name: String,
    spec: crate::ai::exam::Spec,
) -> Result<(), String> {
    require_within_workspace(&workspace, &course_path)?;
    crate::ai::exam::save_spec(Path::new(&course_path), &name, &spec)
        .await
        .map_err(|e| e.to_string())
}

/// The note paths and total points of a saved exam, drawn from approved items only.
#[tauri::command]
pub async fn build_exam(
    workspace: String,
    course_path: String,
    name: String,
) -> Result<crate::ai::exam::Exam, String> {
    require_within_workspace(&workspace, &course_path)?;
    crate::ai::exam::build_exam(Path::new(&course_path), &name)
        .await
        .map_err(|e| e.to_string())
}

/// Names of the course's saved exam specs.
#[tauri::command]
pub async fn list_exam_specs(
    workspace: String,
    course_path: String,
) -> Result<Vec<String>, String> {
    require_within_workspace(&workspace, &course_path)?;
    crate::ai::exam::spec_names(Path::new(&course_path))
        .await
        .map_err(|e| e.to_string())
}

/// The questions, time and points of a saved exam, for the timed runner.
fn homes(approved: &[course::Concept]) -> Vec<(String, String)> {
    approved
        .iter()
        .filter_map(|c| Some((c.lecture.clone()?, c.name.clone())))
        .collect()
}

/// A boss fight: a short exam over one lecture, refused while any of its
/// concepts is still below Developing. Grading it logs `exam` evidence like
/// any other sitting.
#[tauri::command]
pub async fn boss_sitting(
    workspace: String,
    course_path: String,
    lecture: String,
) -> Result<crate::ai::exam::Sitting, String> {
    require_within_workspace(&workspace, &course_path)?;
    let dir = Path::new(&course_path);
    let approved = crate::ai::recall::approved(dir).await;
    let attempts = crate::study_attempts::read_all(dir)
        .await
        .map_err(|e| e.to_string())?;
    let fights = crate::study::game::bosses(&homes(&approved), &attempts);
    match fights.iter().find(|b| b.lecture == lecture) {
        Some(b) if b.unlocked => {}
        Some(b) => {
            return Err(format!(
                "locked until {} reach Developing",
                b.waiting.join(", ")
            ))
        }
        None => return Err("no concepts for this lecture".into()),
    }
    crate::ai::exam::boss_sitting(dir, &lecture)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn exam_sitting(
    workspace: String,
    course_path: String,
    name: String,
) -> Result<crate::ai::exam::Sitting, String> {
    require_within_workspace(&workspace, &course_path)?;
    crate::ai::exam::sitting(Path::new(&course_path), &name)
        .await
        .map_err(|e| e.to_string())
}

/// Logs the student's own grade of an exam answer, 0 to 1, as an `exam` attempt.
#[tauri::command]
pub async fn grade_exam_answer(
    app: tauri::AppHandle,
    workspace: String,
    course_path: String,
    item: String,
    id: String,
    answer: String,
    score: f64,
) -> Result<(), String> {
    require_within_workspace(&workspace, &course_path)?;
    let device = device_id(&app).await?;
    crate::ai::exam::grade_answer(Path::new(&course_path), &device, &item, &id, &answer, score)
        .await
        .map_err(|e| e.to_string())
}

/// A one-page cheat sheet for the approved lecture note at `note_path`, written
/// as a new plain note in the workspace.
#[tauri::command]
pub async fn generate_cheat_sheet(
    workspace: String,
    note_path: String,
    db: State<'_, DbPool>,
) -> Result<NoteMetadata, String> {
    require_within_workspace(&workspace, &note_path)?;
    let dir = course_dir_of(&note_path).ok_or("this note is not in a course")?;
    let text = tokio::fs::read_to_string(&note_path)
        .await
        .map_err(|e| e.to_string())?;
    let name = Path::new(&note_path)
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    let concepts = crate::ai::recall::approved_concepts(Path::new(&dir), &name).await;
    let title = format!("{name} Cheat Sheet");
    let body =
        crate::study::cheat_sheet::build(&title, &text, &concepts).map_err(|e| e.to_string())?;
    super::notes::write_generated_note(&workspace, title, &body, &db)
        .await
        .map_err(|e| e.to_string())
}

/// The course's own and approved flashcards, never a draft, as an Anki file.
async fn anki_deck(dir: &Path) -> anyhow::Result<crate::study::anki::Deck> {
    let marker = tokio::fs::read_to_string(dir.join(course::MARKER)).await?;
    let cards: Vec<_> = crate::ai::items::practicable(dir)
        .await?
        .into_iter()
        .filter_map(|item| match item.content {
            Content::Cards(body) => Some((body, item.concepts)),
            Content::Questions(_) => None,
        })
        .collect();
    crate::study::anki::build(&course::parse_marker(dir, &marker).name, &cards)
}

#[derive(serde::Serialize)]
pub struct AnkiReport {
    cards: usize,
    skipped: usize,
}

/// Writes the course's flashcards to `dest`, the file the user picked.
#[tauri::command]
pub async fn export_anki(
    workspace: String,
    course_path: String,
    dest: String,
) -> Result<AnkiReport, String> {
    require_within_workspace(&workspace, &course_path)?;
    // Only a text file, so a card export can never replace a note.
    if Path::new(&dest).extension().is_none_or(|e| e != "txt") {
        return Err("the Anki file must end in .txt".into());
    }
    let deck = anki_deck(Path::new(&course_path))
        .await
        .map_err(|e| e.to_string())?;
    super::notes::write_atomic(Path::new(&dest), &deck.text)
        .await
        .map_err(|e| e.to_string())?;
    Ok(AnkiReport {
        cards: deck.cards,
        skipped: deck.skipped,
    })
}

/// The glossary of the course's approved concepts, written as a new plain note
/// in the workspace.
#[tauri::command]
pub async fn generate_glossary(
    workspace: String,
    course_path: String,
    db: State<'_, DbPool>,
) -> Result<NoteMetadata, String> {
    require_within_workspace(&workspace, &course_path)?;
    let dir = Path::new(&course_path);
    let marker = tokio::fs::read_to_string(dir.join(course::MARKER))
        .await
        .map_err(|e| e.to_string())?;
    let title = format!("{} Glossary", course::parse_marker(dir, &marker).name);
    let concepts = crate::ai::recall::approved_with_bodies(dir).await;
    let body = crate::study::glossary::build(&title, &concepts).map_err(|e| e.to_string())?;
    super::notes::write_generated_note(&workspace, title, &body, &db)
        .await
        .map_err(|e| e.to_string())
}
