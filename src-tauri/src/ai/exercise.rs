//! Exercise generation (ADR 0003: AI output is a draft). From an approved
//! lecture note the model writes problems of rising difficulty, each with
//! hints and a worked solution, as `exercise` items with `status: draft`.
//! A second run then checks every solution: one found wrong is dropped, one the
//! model cannot check is kept with `verified: false` so review can flag it.

use super::claude::ClaudeCli;
use super::concepts::Report;
use super::recall::{approved_concepts, cited_slides, traced};
use super::{draft, Ai, AiError, Provider};
use crate::commands::notes::split_frontmatter;
use crate::course::Course;
use crate::study_item::{render_item, source_hash, Content, Item, Kind, Question, STUDY_DIR};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::Path;

const DIFFICULTIES: [&str; 3] = ["easy", "medium", "hard"];

const PROMPT: &str = "Write exercises from these lecture notes, from easy to hard: \
`easy` applies one listed concept directly, `medium` combines steps or two concepts, `hard` needs a non-obvious idea. \
Each exercise has a self-contained problem, one to three hints (gentlest first, none giving the answer away) \
and a detailed solution that shows its steps. Use only what the notes support. \
Each exercise needs the slide numbers it builds on (the notes cite slides as `<!--sN-->`; N is the slide number) \
and the names of the listed concepts it exercises, spelled exactly as listed.";

const CHECK_PROMPT: &str = "Check this solution to the exercise by solving it yourself first. \
`checkable` is false when you cannot reliably decide (the problem is ambiguous or beyond a check by reasoning); \
otherwise `correct` says whether the solution is right and complete.";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Exercise {
    pub difficulty: String,
    pub problem: String,
    pub hints: Vec<String>,
    pub solution: String,
    pub concepts: Vec<String>,
    pub slides: Vec<String>,
    /// `false` when the second run could not check the solution.
    pub verified: bool,
}

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "exercises": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "difficulty": { "type": "string", "enum": DIFFICULTIES },
                        "problem": { "type": "string" },
                        "hints": { "type": "array", "items": { "type": "string" } },
                        "solution": { "type": "string" },
                        "concepts": { "type": "array", "items": { "type": "string" } },
                        "slides": { "type": "array", "items": { "type": "integer" } }
                    },
                    "required": ["difficulty", "problem", "hints", "solution", "concepts", "slides"]
                }
            }
        },
        "required": ["exercises"],
        "additionalProperties": false
    })
}

fn check_schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "checkable": { "type": "boolean" },
            "correct": { "type": "boolean" }
        },
        "required": ["checkable", "correct"],
        "additionalProperties": false
    })
}

/// Keeps what can be traced and is complete: a known difficulty, a problem, at
/// least one hint and a solution. Easier exercises come first.
fn parse(out: &Value, cited: &HashSet<String>, known: &[String]) -> Result<Vec<Exercise>, AiError> {
    let items = out["exercises"]
        .as_array()
        .ok_or_else(|| AiError::Provider("the model returned no exercise list".into()))?;
    let text = |v: &Value| v.as_str().unwrap_or("").trim().to_string();
    let mut exercises: Vec<Exercise> = items
        .iter()
        .filter_map(|item| {
            let difficulty = text(&item["difficulty"]);
            let (problem, solution) = (text(&item["problem"]), text(&item["solution"]));
            let hints: Vec<String> = item["hints"]
                .as_array()?
                .iter()
                .map(text)
                .filter(|h| !h.is_empty())
                .collect();
            let (slides, concepts) = traced(item, cited, known)?;
            (DIFFICULTIES.contains(&difficulty.as_str())
                && !problem.is_empty()
                && !solution.is_empty()
                && !hints.is_empty())
            .then_some(Exercise {
                difficulty,
                problem,
                hints,
                solution,
                concepts,
                slides,
                verified: false,
            })
        })
        .collect();
    if exercises.is_empty() {
        return Err(AiError::Provider(
            "the model returned no exercise that cites the notes".into(),
        ));
    }
    exercises.sort_by_key(|e| DIFFICULTIES.iter().position(|d| *d == e.difficulty));
    Ok(exercises)
}

/// The second run: `Some(true)` the solution holds, `Some(false)` it is wrong,
/// `None` the model could not tell (or could not be asked).
async fn check<P: Provider>(ai: &Ai<P>, e: &Exercise) -> Option<bool> {
    let prompt = format!(
        "{CHECK_PROMPT}\n\nExercise:\n{}\n\nSolution:\n{}",
        e.problem, e.solution
    );
    let out = ai.generate(&prompt, &check_schema()).await.ok()?;
    out["checkable"]
        .as_bool()?
        .then(|| out["correct"].as_bool())
        .flatten()
}

/// Generates exercises from `note`, which must be approved, about the approved
/// `concepts` of that lecture, and checks each solution. Nothing is written.
pub async fn generate<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    note: &str,
    concepts: &[String],
) -> Result<Vec<Exercise>, AiError> {
    if draft::status_of(note).as_deref() != Some("approved") {
        return Err(AiError::Provider(
            "exercises are only generated from an approved note".into(),
        ));
    }
    if concepts.is_empty() {
        return Err(AiError::Provider(
            "approve this lecture's concepts first".into(),
        ));
    }
    let body = split_frontmatter(note).1.trim();
    let prompt = format!(
        "{PROMPT} Write problems, hints and solutions in {}.\n\nConcepts: {}\n\n{body}",
        course.language,
        concepts.join("; ")
    );
    let drafted = parse(
        &ai.generate(&prompt, &schema()).await?,
        &cited_slides(body),
        concepts,
    )?;
    let mut checked = Vec::new();
    for mut e in drafted {
        match check(ai, &e).await {
            Some(false) => continue,
            verdict => e.verified = verdict == Some(true),
        }
        checked.push(e);
    }
    if checked.is_empty() {
        return Err(AiError::Provider(
            "every generated solution failed its check".into(),
        ));
    }
    Ok(checked)
}

fn item_of(e: &Exercise, lecture: &str, note: &str) -> Item {
    Item {
        kind: Kind::Exercise,
        concepts: e.concepts.clone(),
        source: format!("[[{lecture}#{}]]", e.slides[0]),
        version: 1,
        source_hash: Some(source_hash(note)),
        difficulty: Some(e.difficulty.clone()),
        verified: Some(e.verified),
        content: Content::Questions(vec![Question {
            id: "q1".into(),
            prompt: e.problem.clone(),
            answer: e.solution.clone(),
            hints: e.hints.clone(),
            language: None,
            starter: None,
            tests: None,
        }]),
    }
}

/// Writes each exercise as a draft item in `<course_dir>/Study/`.
pub async fn write(
    course_dir: &Path,
    lecture: &str,
    note: &str,
    exercises: &[Exercise],
) -> anyhow::Result<Report> {
    let dir = course_dir.join(STUDY_DIR);
    tokio::fs::create_dir_all(&dir).await?;
    let mut report = Report {
        written: 0,
        kept: 0,
    };
    for (n, e) in exercises.iter().enumerate() {
        let path = dir.join(format!("{lecture} exercise {}.md", n + 1));
        match draft::submit(&path, &render_item(&item_of(e, lecture, note))).await? {
            draft::Outcome::Written => report.written += 1,
            draft::Outcome::Kept => report.kept += 1,
        }
    }
    Ok(report)
}

/// Generates from the approved lecture note at `lecture` and writes the drafts.
pub async fn run<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    lecture: &Path,
) -> anyhow::Result<Report> {
    let course_dir = Path::new(&course.path);
    let note = tokio::fs::read_to_string(lecture).await?;
    let name = lecture.file_stem().unwrap_or_default().to_string_lossy();
    let concepts = approved_concepts(course_dir, &name).await;
    let exercises = generate(ai, course, &note, &concepts).await?;
    tracing::info!(
        pack = super::pack::version(),
        items = exercises.len(),
        "exercise drafts"
    );
    write(course_dir, &name, &note, &exercises).await
}

pub async fn run_for_course(course: &Course, lecture: &Path) -> anyhow::Result<Report> {
    let ai = Ai::for_course(course, ClaudeCli::new(None))?;
    run(&ai, course, lecture).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::items;
    use crate::ai::Evaluation;
    use crate::course::{parse_marker, CONCEPTS_DIR};
    use crate::study_item::parse_item;
    use std::path::PathBuf;
    use std::sync::Mutex;

    /// Answers the generation call with `.0` and each check call with the next of `.1`.
    struct Fake(Value, Mutex<Vec<Value>>, Mutex<Vec<String>>);

    impl Provider for Fake {
        async fn generate(&self, prompt: &str, schema: &Value) -> Result<Value, AiError> {
            self.2.lock().unwrap().push(prompt.to_string());
            if schema["properties"]["exercises"].is_object() {
                return Ok(self.0.clone());
            }
            self.1
                .lock()
                .unwrap()
                .pop()
                .ok_or_else(|| AiError::Provider("no check".into()))
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!()
        }
    }

    const LECTURE: &str = "---\nlecture: 3\nstatus: approved\n---\n# L3\n<!--s1-->\nThe Halting problem is undecidable.\n\n<!--s2-->\nDiagonalisation proves it.\n";

    fn setup() -> (tempfile::TempDir, Course, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("Logic");
        std::fs::create_dir_all(dir.join(CONCEPTS_DIR)).unwrap();
        let note = dir.join("L3.md");
        std::fs::write(&note, LECTURE).unwrap();
        for name in ["Halting problem", "Diagonalisation"] {
            let text = format!(
                "---\nstatus: approved\nconcept: {name}\nlecture: \"[[L3]]\"\n---\nDefinition.\n"
            );
            std::fs::write(dir.join(CONCEPTS_DIR).join(format!("{name}.md")), text).unwrap();
        }
        let course = parse_marker(&dir, r#"{"ai": true, "language": "de"}"#);
        (tmp, course, note)
    }

    fn exercise(difficulty: &str, problem: &str) -> Value {
        json!({ "difficulty": difficulty, "problem": problem, "hints": ["Look at the diagonal."],
                "solution": "Step 1. Step 2.", "concepts": ["Diagonalisation"], "slides": [2] })
    }

    fn answer() -> Value {
        let mut no_hint = exercise("easy", "No hints");
        no_hint["hints"] = json!(["  "]);
        let mut uncited = exercise("easy", "Uncited");
        uncited["slides"] = json!([9]);
        json!({ "exercises": [
            exercise("hard", "Hard one"),
            exercise("easy", "Easy one"),
            exercise("medium", "Medium one"),
            no_hint,
            uncited,
            exercise("impossible", "Unknown difficulty"),
        ] })
    }

    /// Checks are popped from the end, so the last entry answers the first exercise (easy).
    fn fake(course: &Course, checks: Vec<Value>) -> Ai<Fake> {
        Ai::for_course(course, Fake(answer(), Mutex::new(checks), Mutex::default())).unwrap()
    }

    fn verdict(checkable: bool, correct: bool) -> Value {
        json!({ "checkable": checkable, "correct": correct })
    }

    #[tokio::test]
    async fn drafts_carry_hints_solution_difficulty_in_rising_order() {
        let (_tmp, course, note) = setup();
        let ai = fake(&course, vec![verdict(true, true); 3]);
        let report = run(&ai, &course, &note).await.unwrap();
        assert_eq!((report.written, report.kept), (3, 0));

        let dir = Path::new(&course.path);
        let drafts = items::drafts(dir).await.unwrap();
        let parsed: Vec<Item> = drafts
            .iter()
            .map(|d| parse_item(&d.text).unwrap())
            .collect();
        let difficulties: Vec<_> = parsed.iter().map(|i| i.difficulty.as_deref()).collect();
        assert_eq!(difficulties, [Some("easy"), Some("medium"), Some("hard")]);
        for item in &parsed {
            assert_eq!(item.kind, Kind::Exercise);
            assert_eq!(item.verified, Some(true));
            assert_eq!(item.source, "[[L3#s2]]");
            let Content::Questions(qs) = &item.content else {
                panic!("questions expected")
            };
            assert_eq!(qs[0].hints, ["Look at the diagonal."]);
            assert_eq!(qs[0].answer, "Step 1. Step 2.");
        }
        assert!(drafts.iter().all(|d| !d.unverified));
        assert!(items::practicable(dir).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn the_second_run_drops_wrong_solutions_and_flags_unchecked_ones() {
        let (_tmp, course, note) = setup();
        // easy: unchecked; medium: wrong; hard: right
        let ai = fake(
            &course,
            vec![
                verdict(true, true),
                verdict(true, false),
                verdict(false, false),
            ],
        );
        let report = run(&ai, &course, &note).await.unwrap();
        assert_eq!(report.written, 2);

        let prompts = ai.0 .2.lock().unwrap().clone();
        assert_eq!(prompts.len(), 4, "one generation and three checks");
        assert!(prompts[1].contains("Easy one") && prompts[1].contains("Step 1. Step 2."));

        let drafts = items::drafts(Path::new(&course.path)).await.unwrap();
        let flags: Vec<_> = drafts.iter().map(|d| d.unverified).collect();
        assert_eq!(flags, [true, false]);
        assert!(!drafts.iter().any(|d| d.text.contains("Medium one")));
    }

    #[tokio::test]
    async fn a_failed_check_call_leaves_the_exercise_unverified() {
        let (_tmp, course, note) = setup();
        let ai = fake(&course, vec![]);
        assert_eq!(run(&ai, &course, &note).await.unwrap().written, 3);
        let drafts = items::drafts(Path::new(&course.path)).await.unwrap();
        assert!(drafts.iter().all(|d| d.unverified));
    }

    #[tokio::test]
    async fn an_unapproved_note_never_reaches_the_model() {
        let (_tmp, course, note) = setup();
        std::fs::write(&note, LECTURE.replace("approved", "draft")).unwrap();
        let ai = fake(&course, vec![]);
        assert!(run(&ai, &course, &note).await.is_err());
        assert!(ai.0 .2.lock().unwrap().is_empty());
        assert!(!Path::new(&course.path).join(STUDY_DIR).exists());
    }

    #[tokio::test]
    async fn an_empty_or_malformed_answer_is_refused() {
        let (_tmp, course, note) = setup();
        for bad in [json!({}), json!({ "exercises": [] })] {
            let ai =
                Ai::for_course(&course, Fake(bad, Mutex::default(), Mutex::default())).unwrap();
            assert!(run(&ai, &course, &note).await.is_err());
        }
    }
}
