//! Mock-exam builder (#363). An exam spec is workspace data: pretty-printed
//! JSON at `Study/Exams/<name>.exam.json`, one section per line so it merges.
//! An exam draws only from `items::practicable`, so a draft never appears.

use super::items::practicable_paths;
use crate::commands::notes::write_atomic;
use crate::study_item::{Item, STUDY_DIR};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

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
                    && item
                        .source_note()
                        .is_some_and(|n| spec.lectures.contains(&n))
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
}
