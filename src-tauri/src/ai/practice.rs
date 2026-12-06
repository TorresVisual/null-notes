//! The recall runner's backend: the questions practice may ask, the critique of
//! an answer, and the attempt log lines both leave behind. Drafts never appear
//! (`items::practicable` rules), and a critique is logged `by: "ai"`, which
//! `study_attempts::is_evidence` refuses, so only the student's own grade moves mastery.

use super::claude::ClaudeCli;
use super::critique::{critique, source_links, with_sources, Critique};
use super::{draft, items, recall, Ai, AiError, Provider};
use crate::course::{Concept, Course};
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

pub(super) async fn find(
    course_dir: &Path,
    item: &str,
    id: &str,
    approved_only: bool,
) -> anyhow::Result<(Item, Question)> {
    for (path, text) in items::notes(course_dir).await? {
        let file = path.file_name().map(|n| n.to_string_lossy().into_owned());
        let allowed = if approved_only {
            draft::status_of(&text).as_deref() == Some("approved")
        } else {
            practicable(&text)
        };
        if file.as_deref() != Some(item) || !allowed {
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

/// The questions of one practicable item, each with its sourced model answer.
pub(super) fn views(file: &str, item: &Item, concepts: &[Concept]) -> Vec<PracticeQuestion> {
    let Content::Questions(qs) = &item.content else {
        return Vec::new();
    };
    if !matches!(item.kind, Kind::Recall | Kind::Exercise) {
        return Vec::new();
    }
    let links = source_links(item, concepts);
    qs.iter()
        .map(|q| PracticeQuestion {
            item: file.to_string(),
            id: q.id.clone(),
            concepts: item.concepts.clone(),
            prompt: q.prompt.clone(),
            hints: q.hints.clone(),
            solution: with_sources(&q.answer, &links),
        })
        .collect()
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
        let file = path.file_name().unwrap_or_default().to_string_lossy();
        out.extend(views(&file, &item, &concepts));
    }
    Ok(out)
}

pub(super) fn attempt(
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
    let (parsed, question) = find(course_dir, item, id, false).await?;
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

/// Runs the student's `code` against an approved coding item's tests and logs
/// the outcome as a `by: "check"` attempt: the tests decide, not the AI. A
/// item must carry `status: approved`; a draft or an item with no status is
/// never found, so unreviewed test code cannot run.
pub async fn run_challenge<R, F>(
    course_dir: &Path,
    device_id: &str,
    item: &str,
    id: &str,
    code: &str,
    run: &R,
) -> anyhow::Result<bool>
where
    R: Fn(String, String, String) -> F,
    F: std::future::Future<Output = Option<bool>>,
{
    let (parsed, question) = find(course_dir, item, id, true).await?;
    let (Some(language), Some(tests)) = (question.language.clone(), question.tests.clone()) else {
        anyhow::bail!("this question has no tests to run");
    };
    let Some(passed) = run(language, code.to_string(), tests).await else {
        anyhow::bail!("these tests cannot be run here");
    };
    let result = AttemptResult {
        score: if passed { 1.0 } else { 0.0 },
        by: "check".into(),
        note: None,
    };
    study_attempts::append(
        &study_attempts::device_file(course_dir, device_id),
        &attempt(&parsed, item, id, code, result, 0),
    )
    .await?;
    Ok(passed)
}

/// The constructs a pseudocode challenge requires that `code` lacks. A text
/// match only: no code runs and nothing is logged, since a present construct
/// does not make the answer right. Mastery moves only from the student's grade.
pub async fn check_pseudocode(
    course_dir: &Path,
    item: &str,
    id: &str,
    code: &str,
) -> anyhow::Result<Vec<String>> {
    let (_, question) = find(course_dir, item, id, false).await?;
    let (Some("pseudocode"), Some(required)) = (question.language.as_deref(), &question.tests)
    else {
        anyhow::bail!("this question has no required constructs to check");
    };
    Ok(super::coding::missing_constructs(code, required))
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
    let (parsed, question) = find(course_dir, item, id, false)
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

    const CODING: &str = "---
type: coding
status: STATUS
---
## q1

Write f.

```python starter
def f(x):
    pass
```

```python tests
assert f(1) == 1
```

> [!answer]
> def f(x):
>     return x
";

    async fn coding_course(status: &str) -> tempfile::TempDir {
        let tmp = course().await;
        let text = CODING.replace("STATUS", status);
        tokio::fs::write(tmp.path().join(STUDY_DIR).join("c.md"), text)
            .await
            .unwrap();
        tmp
    }

    #[tokio::test]
    async fn a_challenge_passes_or_fails_by_its_tests_and_both_are_evidence() {
        let tmp = coding_course("approved").await;
        let seen = std::sync::Mutex::new(Vec::new());
        let runner = |lang: String, code: String, tests: String| {
            seen.lock().unwrap().push((lang, tests));
            async move { Some(code.contains("return x")) }
        };
        let ok = run_challenge(
            tmp.path(),
            "dev",
            "c.md",
            "q1",
            "def f(x): return x",
            &runner,
        )
        .await
        .unwrap();
        let bad = run_challenge(tmp.path(), "dev", "c.md", "q1", "def f(x): pass", &runner)
            .await
            .unwrap();
        assert_eq!((ok, bad), (true, false));
        assert_eq!(
            seen.lock().unwrap()[0],
            ("python".into(), "assert f(1) == 1".into())
        );
        let all = study_attempts::read_all(tmp.path()).await.unwrap();
        let logged: Vec<_> = all
            .iter()
            .map(|a| (a.result.by.as_str(), a.result.score))
            .collect();
        assert_eq!(logged, [("check", 1.0), ("check", 0.0)]);
        assert!(all.iter().all(study_attempts::is_evidence));
    }

    #[tokio::test]
    async fn a_pseudocode_challenge_reports_missing_constructs_and_logs_nothing() {
        let tmp = coding_course("approved").await;
        let path = tmp.path().join(STUDY_DIR).join("c.md");
        let text = tokio::fs::read_to_string(&path).await.unwrap();
        let text = text.replace("```python", "```pseudocode").replace(
            "assert f(1) == 1",
            "while
return",
        );
        tokio::fs::write(&path, text).await.unwrap();
        let missing = check_pseudocode(
            tmp.path(),
            "c.md",
            "q1",
            "WHILE x do
  y",
        )
        .await
        .unwrap();
        assert_eq!(missing, ["return"]);
        assert!(study_attempts::read_all(tmp.path())
            .await
            .unwrap()
            .is_empty());
    }

    #[tokio::test]
    async fn only_a_pseudocode_challenge_can_be_checked_that_way() {
        let tmp = coding_course("approved").await;
        assert!(check_pseudocode(tmp.path(), "c.md", "q1", "x")
            .await
            .is_err());
    }

    #[tokio::test]
    async fn a_draft_challenge_never_runs() {
        let tmp = coding_course("draft").await;
        let never = |_: String, _: String, _: String| async { panic!("draft code must not run") };
        assert!(run_challenge(tmp.path(), "dev", "c.md", "q1", "x", &never)
            .await
            .is_err());
    }

    #[tokio::test]
    async fn a_challenge_without_a_status_never_runs() {
        let tmp = coding_course("approved").await;
        let path = tmp.path().join(STUDY_DIR).join("c.md");
        let text = tokio::fs::read_to_string(&path).await.unwrap();
        tokio::fs::write(
            &path,
            text.replace(
                "status: approved
",
                "",
            ),
        )
        .await
        .unwrap();
        let never =
            |_: String, _: String, _: String| async { panic!("unreviewed code must not run") };
        assert!(run_challenge(tmp.path(), "dev", "c.md", "q1", "x", &never)
            .await
            .is_err());
    }

    #[tokio::test]
    async fn a_challenge_that_cannot_be_run_logs_nothing() {
        let tmp = coding_course("approved").await;
        let cannot = |_: String, _: String, _: String| async { None };
        assert!(run_challenge(tmp.path(), "dev", "c.md", "q1", "x", &cannot)
            .await
            .is_err());
        assert!(study_attempts::read_all(tmp.path())
            .await
            .unwrap()
            .is_empty());
    }
}
