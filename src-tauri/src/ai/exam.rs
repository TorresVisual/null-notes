//! Mock-exam builder (#363). An exam spec is workspace data: pretty-printed
//! JSON at `Study/Exams/<name>.exam.json`, one section per line so it merges.
//! An exam draws only from `items::practicable`, so a draft never appears.

use super::items::practicable_paths;
use super::practice::{self, PracticeQuestion};
use super::recall;
use crate::commands::notes::write_atomic;
use crate::study_attempts::{self, AttemptResult};
use crate::study_item::{Item, STUDY_DIR};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const EXAM_KIND: &str = "exam";

pub const EXAM_DIR: &str = "Exams";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Section {
    /// `flashcard`, `recall`, `exercise` or `coding`.
    pub kind: String,
    pub count: usize,
    /// Points per item of this section.
    pub points: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Spec {
    /// Lecture note names; an item belongs to the lecture its `source` links.
    pub lectures: Vec<String>,
    pub minutes: u32,
    /// `easy`, `medium` or `hard`; `None` takes any difficulty.
    pub difficulty: Option<String>,
    pub sections: Vec<Section>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Exam {
    /// Note paths, in section order.
    pub items: Vec<String>,
    pub points: u32,
}

fn spec_path(course_dir: &Path, name: &str) -> anyhow::Result<PathBuf> {
    anyhow::ensure!(
        !name.is_empty() && !name.contains(['/', '\\']) && name != "." && name != "..",
        "invalid exam name"
    );
    Ok(course_dir
        .join(STUDY_DIR)
        .join(EXAM_DIR)
        .join(format!("{name}.exam.json")))
}

fn render(spec: &Spec) -> anyhow::Result<String> {
    let sections = spec
        .sections
        .iter()
        .map(|s| Ok(format!("    {}", serde_json::to_string(s)?)))
        .collect::<anyhow::Result<Vec<_>>>()?
        .join(",\n");
    Ok(format!(
        "{{\n  \"lectures\": {},\n  \"minutes\": {},\n  \"difficulty\": {},\n  \"sections\": [\n{sections}\n  ]\n}}\n",
        serde_json::to_string(&spec.lectures)?,
        spec.minutes,
        serde_json::to_string(&spec.difficulty)?,
    ))
}

pub async fn save_spec(course_dir: &Path, name: &str, spec: &Spec) -> anyhow::Result<()> {
    let path = spec_path(course_dir, name)?;
    if let Some(dir) = path.parent() {
        tokio::fs::create_dir_all(dir).await?;
    }
    write_atomic(&path, &render(spec)?).await
}

pub async fn load_spec(course_dir: &Path, name: &str) -> anyhow::Result<Spec> {
    let text = tokio::fs::read_to_string(spec_path(course_dir, name)?).await?;
    Ok(serde_json::from_str(&text)?)
}

fn matches_difficulty(item: &Item, want: Option<&str>) -> bool {
    want.is_none_or(|w| item.difficulty.as_deref().unwrap_or("medium") == w)
}

/// Fills each section with matching items in path order, no item twice. A
/// section the pool cannot fill is an error naming it, never a short exam.
pub fn build(spec: &Spec, pool: &[(PathBuf, Item)]) -> anyhow::Result<Exam> {
    let mut used: Vec<&Path> = Vec::new();
    let mut items = Vec::new();
    let mut points = 0;
    for section in &spec.sections {
        let picked: Vec<&PathBuf> = pool
            .iter()
            .filter(|(path, item)| {
                item.kind.name() == section.kind
                    && matches_difficulty(item, spec.difficulty.as_deref())
                    && item.source_note().is_some_and(|n| {
                        // Generated items cite the lecture's notes, a spec the lecture.
                        let lecture = n.strip_suffix(" Notes").unwrap_or(&n);
                        spec.lectures.iter().any(|l| *l == n || l == lecture)
                    })
                    && !used.contains(&path.as_path())
            })
            .map(|(path, _)| path)
            .take(section.count)
            .collect();
        anyhow::ensure!(
            picked.len() == section.count,
            "not enough approved {} items: need {}, have {}",
            section.kind,
            section.count,
            picked.len()
        );
        points += section.points * section.count as u32;
        for path in picked {
            used.push(path);
            items.push(path.to_string_lossy().into_owned());
        }
    }
    Ok(Exam { items, points })
}

pub async fn build_exam(course_dir: &Path, name: &str) -> anyhow::Result<Exam> {
    let spec = load_spec(course_dir, name).await?;
    build(&spec, &practicable_paths(course_dir).await?)
}

/// What the runner shows: the exam's questions in section order, the time
/// allowed, and the points. Reference answers are in `solution`, which the
/// runner keeps hidden until the exam is submitted.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sitting {
    pub minutes: u32,
    pub points: u32,
    pub questions: Vec<PracticeQuestion>,
}

pub async fn sitting(course_dir: &Path, name: &str) -> anyhow::Result<Sitting> {
    let spec = load_spec(course_dir, name).await?;
    sitting_of(course_dir, &spec).await
}

pub const BOSS_MINUTES: u32 = 15;

/// Up to 4 recall questions and 1 exercise of the lecture, whatever the pool
/// holds; never stored, so a boss fight leaves nothing but its attempts.
pub fn boss_spec(lecture: &str, pool: &[(PathBuf, Item)]) -> Spec {
    let of_lecture = |kind: &str| {
        pool.iter()
            .filter(|(_, i)| i.kind.name() == kind && i.source_note().as_deref() == Some(lecture))
            .count()
    };
    let sections = [("recall", 4), ("exercise", 1)]
        .into_iter()
        .map(|(kind, want)| Section {
            kind: kind.into(),
            count: of_lecture(kind).min(want),
            points: 5,
        })
        .filter(|s| s.count > 0)
        .collect();
    Spec {
        lectures: vec![lecture.to_string()],
        minutes: BOSS_MINUTES,
        difficulty: None,
        sections,
    }
}

pub async fn boss_sitting(course_dir: &Path, lecture: &str) -> anyhow::Result<Sitting> {
    let spec = boss_spec(lecture, &practicable_paths(course_dir).await?);
    anyhow::ensure!(
        !spec.sections.is_empty(),
        "this lecture has no questions yet"
    );
    sitting_of(course_dir, &spec).await
}

async fn sitting_of(course_dir: &Path, spec: &Spec) -> anyhow::Result<Sitting> {
    let exam = build(spec, &practicable_paths(course_dir).await?)?;
    let pool = practicable_paths(course_dir).await?;
    let concepts = recall::approved(course_dir).await;
    let mut questions = Vec::new();
    for path in &exam.items {
        if let Some((p, item)) = pool.iter().find(|(p, _)| p.to_string_lossy() == *path) {
            let file = p.file_name().unwrap_or_default().to_string_lossy();
            questions.extend(practice::views(&file, item, &concepts));
        }
    }
    anyhow::ensure!(!questions.is_empty(), "this exam has no written questions");
    Ok(Sitting {
        minutes: spec.minutes,
        points: exam.points,
        questions,
    })
}

/// Names of the saved exam specs, sorted.
pub async fn spec_names(course_dir: &Path) -> anyhow::Result<Vec<String>> {
    let mut names = Vec::new();
    let mut dir = match tokio::fs::read_dir(course_dir.join(STUDY_DIR).join(EXAM_DIR)).await {
        Ok(d) => d,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(names),
        Err(e) => return Err(e.into()),
    };
    while let Some(entry) = dir.next_entry().await? {
        if let Some(name) = entry
            .file_name()
            .to_string_lossy()
            .strip_suffix(".exam.json")
        {
            names.push(name.to_string());
        }
    }
    names.sort();
    Ok(names)
}

/// Logs the student's own grade (0 to 1) of an exam answer, which is evidence.
pub async fn grade_answer(
    course_dir: &Path,
    device_id: &str,
    item: &str,
    id: &str,
    answer: &str,
    score: f64,
) -> anyhow::Result<()> {
    anyhow::ensure!((0.0..=1.0).contains(&score), "a grade is between 0 and 1");
    let (parsed, _) = practice::find(course_dir, item, id, false).await?;
    let mut line = practice::attempt(
        &parsed,
        item,
        id,
        answer,
        AttemptResult {
            score,
            by: "self".into(),
            note: None,
        },
        0,
    );
    line.kind = EXAM_KIND.into();
    study_attempts::append(&study_attempts::device_file(course_dir, device_id), &line).await
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn put(dir: &Path, file: &str, status: &str, kind: &str, diff: &str, lecture: &str) {
        let text = format!(
            "---\ntype: {kind}\nstatus: {status}\ndifficulty: {diff}\nsource: \"[[{lecture}#s1]]\"\n---\n## q1\n\nQ?\n\n> [!answer]\n> A\n"
        );
        let path = dir.join(STUDY_DIR).join(file);
        tokio::fs::create_dir_all(path.parent().unwrap())
            .await
            .unwrap();
        tokio::fs::write(path, text).await.unwrap();
    }

    fn spec(count: usize) -> Spec {
        Spec {
            lectures: vec!["L1".into()],
            minutes: 90,
            difficulty: Some("easy".into()),
            sections: vec![Section {
                kind: "recall".into(),
                count,
                points: 5,
            }],
        }
    }

    #[tokio::test]
    async fn an_exam_draws_only_approved_matching_items() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        put(dir, "a.md", "approved", "recall", "easy", "L1").await;
        put(dir, "b.md", "draft", "recall", "easy", "L1").await;
        put(dir, "c.md", "approved", "recall", "hard", "L1").await;
        put(dir, "d.md", "approved", "recall", "easy", "L2").await;
        put(dir, "e.md", "approved", "exercise", "easy", "L1").await;

        save_spec(dir, "mid", &spec(1)).await.unwrap();
        let exam = build_exam(dir, "mid").await.unwrap();
        assert_eq!(exam.items.len(), 1);
        assert!(exam.items[0].ends_with("a.md"));
        assert_eq!(exam.points, 5);

        save_spec(dir, "mid", &spec(2)).await.unwrap();
        let err = build_exam(dir, "mid").await.unwrap_err().to_string();
        assert!(err.contains("not enough approved recall"), "{err}");
    }

    #[tokio::test]
    async fn items_from_a_lectures_notes_belong_to_that_lecture() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        put(dir, "a.md", "approved", "recall", "easy", "L1 Notes").await;
        save_spec(dir, "mid", &spec(1)).await.unwrap();
        assert_eq!(build_exam(dir, "mid").await.unwrap().items.len(), 1);
    }

    #[tokio::test]
    async fn a_spec_round_trips_one_section_per_line() {
        let tmp = tempfile::tempdir().unwrap();
        let mut s = spec(2);
        s.sections.push(Section {
            kind: "coding".into(),
            count: 1,
            points: 20,
        });
        save_spec(tmp.path(), "final", &s).await.unwrap();
        assert_eq!(load_spec(tmp.path(), "final").await.unwrap(), s);
        let raw = tokio::fs::read_to_string(spec_path(tmp.path(), "final").unwrap())
            .await
            .unwrap();
        assert_eq!(raw.lines().filter(|l| l.contains("\"kind\"")).count(), 2);
        assert!(save_spec(tmp.path(), "../x", &s).await.is_err());
    }

    #[tokio::test]
    async fn a_sitting_lists_the_questions_and_a_grade_is_logged_as_exam_evidence() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        put(dir, "a.md", "approved", "recall", "easy", "L1").await;
        put(dir, "b.md", "draft", "recall", "easy", "L1").await;
        save_spec(dir, "mid", &spec(1)).await.unwrap();

        let s = sitting(dir, "mid").await.unwrap();
        assert_eq!((s.minutes, s.points, s.questions.len()), (90, 5, 1));
        assert_eq!(s.questions[0].prompt, "Q?");

        grade_answer(dir, "dev", "a.md", "q1", "my answer", 0.5)
            .await
            .unwrap();
        let attempts = study_attempts::read_all(dir).await.unwrap();
        assert_eq!(attempts.len(), 1);
        assert_eq!(attempts[0].kind, "exam");
        assert_eq!(attempts[0].answer, "my answer");
        assert!(study_attempts::is_evidence(&attempts[0]));
        assert!(grade_answer(dir, "dev", "a.md", "q1", "x", 1.5)
            .await
            .is_err());
        assert!(grade_answer(dir, "dev", "b.md", "q1", "x", 1.0)
            .await
            .is_err());
    }

    #[tokio::test]
    async fn saved_specs_are_listed_by_name() {
        let tmp = tempfile::tempdir().unwrap();
        assert!(spec_names(tmp.path()).await.unwrap().is_empty());
        save_spec(tmp.path(), "final", &spec(1)).await.unwrap();
        save_spec(tmp.path(), "mid", &spec(1)).await.unwrap();
        assert_eq!(spec_names(tmp.path()).await.unwrap(), ["final", "mid"]);
    }

    #[tokio::test]
    async fn a_boss_takes_what_the_lecture_has_and_stores_nothing() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        for n in 0..6 {
            put(dir, &format!("r{n}.md"), "approved", "recall", "easy", "L1").await;
        }
        put(dir, "x.md", "approved", "recall", "easy", "L2").await;
        let boss = boss_sitting(dir, "L1").await.unwrap();
        assert_eq!(boss.questions.len(), 4);
        assert_eq!(boss.minutes, BOSS_MINUTES);
        assert!(spec_names(dir).await.unwrap().is_empty());
        assert!(boss_sitting(dir, "L3").await.is_err());
    }
}
