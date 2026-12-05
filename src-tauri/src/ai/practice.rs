//! The recall runner's backend: the questions practice may ask, the critique of
//! an answer, and the attempt log lines both leave behind. Drafts never appear
//! (`items::practicable` rules), and a critique is logged `by: "ai"`, which
//! `study_attempts::is_evidence` refuses, so only the student's own grade moves mastery.

use super::claude::ClaudeCli;
use super::critique::{critique, source_links, with_sources, Critique};
use super::{draft, items, recall, Ai, AiError, Provider};
use crate::course::Course;
use crate::study_attempts::{self, Attempt, AttemptResult, SCHEMA_VERSION};
use crate::study_item::{parse_item, Content, Item, Kind, Question, STUDY_DIR};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PracticeQuestion {
    /// The item note's file name, which with `id` names the question.
    pub item: String,
    pub id: String,
    pub concepts: Vec<String>,
    pub prompt: String,
    /// Nudges toward the answer, gentlest first; the runner opens them one at a time.
    pub hints: Vec<String>,
    /// The model answer, ending in a Sources line when the concepts have sources.
    pub solution: String,
}

fn practicable(text: &str) -> bool {
    matches!(draft::status_of(text).as_deref(), None | Some("approved"))
}

async fn find(course_dir: &Path, item: &str, id: &str) -> anyhow::Result<(Item, Question)> {
    for (path, text) in items::notes(course_dir).await? {
        let file = path.file_name().map(|n| n.to_string_lossy().into_owned());
        if file.as_deref() != Some(item) || !practicable(&text) {
            continue;
        }
        let parsed = parse_item(&text).map_err(anyhow::Error::msg)?;
        if let Content::Questions(qs) = &parsed.content {
            if let Some(q) = qs.iter().find(|q| q.id == id) {
                let q = q.clone();
                return Ok((parsed, q));
            }
        }
    }
    anyhow::bail!("no such question to practise")
}

/// Every question of the course's approved recall items.
pub async fn questions(course_dir: &Path) -> anyhow::Result<Vec<PracticeQuestion>> {
    let concepts = recall::approved(course_dir).await;
    let mut out = Vec::new();
    for (path, text) in items::notes(course_dir).await? {
        if !practicable(&text) {
            continue;
        }
        let Ok(item) = parse_item(&text) else {
            continue;
        };
        let Content::Questions(qs) = &item.content else {
            continue;
        };
        if !matches!(item.kind, Kind::Recall | Kind::Exercise) {
            continue;
        }
        let links = source_links(&item, &concepts);
        let file = path.file_name().unwrap_or_default().to_string_lossy();
        for q in qs {
            out.push(PracticeQuestion {
                item: file.to_string(),
                id: q.id.clone(),
                concepts: item.concepts.clone(),
                prompt: q.prompt.clone(),
                hints: q.hints.clone(),
                solution: with_sources(&q.answer, &links),
            });
        }
    }
    Ok(out)
}

fn attempt(
    item: &Item,
    file: &str,
    id: &str,
    answer: &str,
    result: AttemptResult,
    hints_used: u32,
) -> Attempt {
    Attempt {
        v: SCHEMA_VERSION,
        id: uuid::Uuid::new_v4().to_string(),
        t: chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string(),
        kind: item.kind.name().into(),
        item: format!("{STUDY_DIR}/{file}#{id}"),
        item_version: Some(item.version),
        concepts: item
            .concepts
            .iter()
            .map(|c| format!("Concepts/{c}.md"))
            .collect(),
        answer: answer.into(),
        result,
        hints_used,
        supersedes: None,
    }
}

/// Logs the student's own grade (0 to 1) of an answer, which is evidence.
pub async fn grade(
    course_dir: &Path,
    device_id: &str,
    item: &str,
    id: &str,
    answer: &str,
    score: f64,
    hints_used: u32,
) -> anyhow::Result<()> {
    anyhow::ensure!((0.0..=1.0).contains(&score), "a grade is between 0 and 1");
    let (parsed, question) = find(course_dir, item, id).await?;
    anyhow::ensure!(
        hints_used as usize <= question.hints.len(),
        "more hints used than the question has"
    );
    let result = AttemptResult {
        score,
        by: "self".into(),
        note: None,
    };
    study_attempts::append(
        &study_attempts::device_file(course_dir, device_id),
        &attempt(&parsed, item, id, answer, result, hints_used),
    )
    .await
}

/// Critiques `answer` and logs the critique as advice, not evidence.
pub async fn critique_answer<P: Provider>(
    ai: &Ai<P>,
    course_dir: &Path,
    device_id: &str,
    item: &str,
    id: &str,
    answer: &str,
) -> Result<Critique, AiError> {
    let (parsed, question) = find(course_dir, item, id)
        .await
        .map_err(|e| AiError::Provider(e.to_string()))?;
    let concepts = recall::approved(course_dir).await;
    let c = critique(ai, &parsed, &question, answer, &concepts).await?;
    let result = AttemptResult {
        score: c.advice,
        by: "ai".into(),
        note: Some(c.feedback.clone()),
    };
    study_attempts::append(
        &study_attempts::device_file(course_dir, device_id),
        &attempt(&parsed, item, id, answer, result, 0),
    )
    .await
    .map_err(|e| AiError::Provider(e.to_string()))?;
    Ok(c)
}

pub async fn critique_for_course(
    course: &Course,
    device_id: &str,
    item: &str,
    id: &str,
    answer: &str,
) -> Result<Critique, AiError> {
    let ai = Ai::for_course(course, ClaudeCli::new(None))?;
    critique_answer(&ai, Path::new(&course.path), device_id, item, id, answer).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::Evaluation;
    use crate::course::{parse_marker, CONCEPTS_DIR};
    use serde_json::{json, Value};

    struct Fake(Value);

    impl Provider for Fake {
        async fn generate(&self, _: &str, _: &Value) -> Result<Value, AiError> {
            Ok(self.0.clone())
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!()
        }
    }

    async fn course() -> tempfile::TempDir {
        let tmp = tempfile::tempdir().unwrap();
        let study = tmp.path().join(STUDY_DIR);
        tokio::fs::create_dir_all(&study).await.unwrap();
        tokio::fs::create_dir_all(tmp.path().join(CONCEPTS_DIR))
            .await
            .unwrap();
        tokio::fs::write(
            tmp.path().join(CONCEPTS_DIR).join("Halting.md"),
            "---\nstatus: approved\nsources:\n  - \"[[Lecture 03#s12]]\"\n---\n",
        )
        .await
        .unwrap();
        for (file, status) in [("a.md", "approved"), ("b.md", "draft")] {
            tokio::fs::write(
                study.join(file),
                format!("---\ntype: recall\nconcepts:\n  - \"[[Halting]]\"\nstatus: {status}\n---\n## q1\n\nWhy?\n\n> [!answer]\n> Diagonal.\n"),
            )
            .await
            .unwrap();
        }
        tmp
    }

    #[tokio::test]
    async fn only_approved_questions_are_asked_and_reveals_link_their_source() {
        let tmp = course().await;
        let qs = questions(tmp.path()).await.unwrap();
        assert_eq!(qs.len(), 1);
        assert_eq!(qs[0].item, "a.md");
        assert!(
            qs[0].solution.ends_with("Sources: [[Lecture 03#s12]]"),
            "{}",
            qs[0].solution
        );
    }

    #[tokio::test]
    async fn a_grade_and_a_critique_are_both_logged_but_only_the_grade_is_evidence() {
        let tmp = course().await;
        let course = parse_marker(tmp.path(), r#"{"ai": true}"#);
        let ai = Ai::for_course(
            &course,
            Fake(json!({ "feedback": "More.", "advice": 0.4, "follow_up": "Why diagonal?" })),
        )
        .unwrap();
        let c = critique_answer(&ai, tmp.path(), "dev", "a.md", "q1", "It loops.")
            .await
            .unwrap();
        assert_eq!(c.follow_up.as_deref(), Some("Why diagonal?"));
        grade(tmp.path(), "dev", "a.md", "q1", "It loops.", 0.5, 0)
            .await
            .unwrap();
        let all = study_attempts::read_all(tmp.path()).await.unwrap();
        let by: Vec<_> = all.iter().map(|a| a.result.by.as_str()).collect();
        assert_eq!(by, ["ai", "self"]);
        assert_eq!(
            all.iter()
                .filter(|a| study_attempts::is_evidence(a))
                .count(),
            1
        );
        assert_eq!(all[0].item, "Study/a.md#q1");
    }

    #[tokio::test]
    async fn exercises_carry_hints_and_the_grade_records_how_many_were_used() {
        let tmp = course().await;
        tokio::fs::write(
            tmp.path().join(STUDY_DIR).join("e.md"),
            "---
type: exercise
concepts:
  - \"[[Halting]]\"
status: approved
---
## q1

Prove it.

> [!hint]
> Diagonal.

> [!hint]
> Assume H exists.

> [!answer]
> By contradiction.
",
        )
        .await
        .unwrap();
        let qs = questions(tmp.path()).await.unwrap();
        let e = qs.iter().find(|q| q.item == "e.md").unwrap();
        assert_eq!(e.hints, ["Diagonal.", "Assume H exists."]);
        assert!(e.solution.ends_with("Sources: [[Lecture 03#s12]]"));
        grade(tmp.path(), "dev", "e.md", "q1", "x", 0.5, 2)
            .await
            .unwrap();
        assert!(grade(tmp.path(), "dev", "e.md", "q1", "x", 0.5, 3)
            .await
            .is_err());
        let all = study_attempts::read_all(tmp.path()).await.unwrap();
        assert_eq!((all[0].kind.as_str(), all[0].hints_used), ("exercise", 2));
    }

    #[tokio::test]
    async fn a_draft_or_unknown_question_cannot_be_graded() {
        let tmp = course().await;
        assert!(grade(tmp.path(), "dev", "b.md", "q1", "x", 1.0, 0)
            .await
            .is_err());
        assert!(grade(tmp.path(), "dev", "a.md", "q9", "x", 1.0, 0)
            .await
            .is_err());
        assert!(grade(tmp.path(), "dev", "a.md", "q1", "x", 2.0, 0)
            .await
            .is_err());
    }
}
