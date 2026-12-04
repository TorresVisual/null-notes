//! `tests/fixtures/course-workspace/` is the sample course the study-system
//! tests share (see docs/wiki/testing/course-fixture.md).

use null_notes_lib::commands::notes::{reindex_from_disk, scan_workspace};
use null_notes_lib::db::{self, courses};
use std::path::Path;
use tauri::test::mock_app;
use tauri::Manager;

fn copy_dir(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).unwrap();
    for entry in std::fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let dest = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_dir(&entry.path(), &dest);
        } else {
            std::fs::copy(entry.path(), dest).unwrap();
        }
    }
}

#[tokio::test]
async fn the_course_fixture_indexes_as_one_course_with_two_lectures() {
    let workspace_dir = tempfile::tempdir().unwrap();
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/course-workspace");
    copy_dir(&fixture, workspace_dir.path());
    let workspace = workspace_dir.path().to_string_lossy().into_owned();

    let data_dir = tempfile::tempdir().unwrap();
    let pool = db::init_db(data_dir.path()).await.unwrap();
    let app = mock_app();
    app.manage(pool.clone());

    let tree = scan_workspace(workspace.clone(), Vec::new(), app.state())
        .await
        .unwrap();
    assert_eq!(tree.notes.len(), 3);
    for note in &tree.notes {
        reindex_from_disk(note.path.clone(), workspace.clone(), app.state())
            .await
            .unwrap();
    }

    let overview = courses::overview(&pool, &workspace).await.unwrap();
    assert_eq!(overview.len(), 1);
    assert_eq!(overview[0].name, "Logic and Computability");
    let lectures: Vec<_> = overview[0]
        .lectures
        .iter()
        .map(|l| (l.number, l.title.as_str()))
        .collect();
    assert_eq!(
        lectures,
        [(1, "Propositional Logic"), (2, "Equivalence Checking")]
    );
    pool.close().await;
}
