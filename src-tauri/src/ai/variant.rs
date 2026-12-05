//! Variants of a practised exercise (ADR 0003: AI output is a draft). Transfer
//! is only shown on a problem the student has not met, so the model writes new
//! problems on the same concepts and any whose problem matches an item already
//! in the course (draft, approved or the student's own) is dropped before it is
//! written. Solutions are checked as for exercises.

use super::claude::ClaudeCli;
use super::concepts::Report;
use super::exercise::{check, Exercise};
use super::items::notes;
use super::{draft, Ai, AiError, Provider};
use crate::course::Course;
use crate::study_item::{parse_item, Content, Item, Kind, Question, STUDY_DIR};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::Path;

const COUNT: usize = 3;

const PROMPT: &str = "Write variants of this exercise that test the same concepts on a problem the student has not seen: \
change the scenario, the values or the structure, but keep the idea and the difficulty. \
Each variant has a self-contained problem, one to three hints (gentlest first, none giving the answer away) \
and a detailed solution that shows its steps. \
No variant may repeat or merely reword the original or any of the problems listed as already seen.";

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "variants": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "problem": { "type": "string" },
                        "hints": { "type": "array", "items": { "type": "string" } },
                        "solution": { "type": "string" }
                    },
                    "required": ["problem", "hints", "solution"]
                }
            }
        },
        "required": ["variants"],
        "additionalProperties": false
    })
}

/// Case, punctuation and spacing do not make a problem new; digits do.
fn norm(problem: &str) -> String {
    problem
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn problems(item: &Item) -> Vec<&str> {
    match &item.content {
        Content::Questions(qs) => qs.iter().map(|q| q.prompt.as_str()).collect(),
        Content::Cards(_) => Vec::new(),
    }
}

/// Keeps complete variants whose problem is new: not in `seen` and not repeated
/// within the answer itself.
fn parse(
    out: &Value,
    seen: &mut HashSet<String>,
    original: &Item,
) -> Result<Vec<Exercise>, AiError> {
    let items = out["variants"]
        .as_array()
        .ok_or_else(|| AiError::Provider("the model returned no variant list".into()))?;
    let text = |v: &Value| v.as_str().unwrap_or("").trim().to_string();
    let mut variants = Vec::new();
    for item in items {
        let (problem, solution) = (text(&item["problem"]), text(&item["solution"]));
        let hints: Vec<String> = item["hints"]
            .as_array()
            .map(|h| h.iter().map(text).filter(|h| !h.is_empty()).collect())
            .unwrap_or_default();
        if problem.is_empty() || solution.is_empty() || hints.is_empty() {
            continue;
        }
        if !seen.insert(norm(&problem)) {
            continue;
        }
        variants.push(Exercise {
            difficulty: original
                .difficulty
                .clone()
                .unwrap_or_else(|| "medium".into()),
            problem,
            hints,
            solution,
            concepts: original.concepts.clone(),
            slides: Vec::new(),
            verified: false,
        });
    }
    if variants.is_empty() {
        return Err(AiError::Provider(
            "the model returned no variant that differs from the earlier items".into(),
        ));
    }
    Ok(variants)
}

fn item_of(e: &Exercise, original: &Item) -> Item {
    Item {
        kind: Kind::Exercise,
        concepts: e.concepts.clone(),
        source: original.source.clone(),
        version: 1,
        source_hash: original.source_hash.clone(),
        difficulty: original.difficulty.clone(),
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

/// Variants of the practicable exercise at `original`, written as drafts in
/// `<course_dir>/Study/` beside it and named after it.
pub async fn run<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    original: &Path,
) -> anyhow::Result<Report> {
    let course_dir = Path::new(&course.path);
    let text = tokio::fs::read_to_string(original).await?;
    anyhow::ensure!(
        matches!(draft::status_of(&text).as_deref(), None | Some("approved")),
        "variants are only made from an approved exercise"
    );
    let item = parse_item(&text).map_err(anyhow::Error::msg)?;
    anyhow::ensure!(item.kind == Kind::Exercise, "only an exercise has variants");

    let mut seen_problems: Vec<String> = Vec::new();
    for (_, other) in notes(course_dir).await? {
        if let Ok(other) = parse_item(&other) {
            seen_problems.extend(problems(&other).into_iter().map(str::to_string));
        }
    }
    let mut seen: HashSet<String> = seen_problems.iter().map(|p| norm(p)).collect();

    let listed = seen_problems
        .iter()
        .map(|p| format!("- {p}"))
        .collect::<Vec<_>>()
        .join("\n");
    let prompt = format!(
        "{PROMPT} Write {COUNT} variants in {}.\n\nConcepts: {}\n\nOriginal:\n{}\n\nAlready seen:\n{listed}",
        course.language,
        item.concepts.join("; "),
        problems(&item).join("\n\n"),
    );
    let out = ai.generate(&prompt, &schema()).await?;
    let mut variants = parse(&out, &mut seen, &item)?;

    let mut checked = Vec::new();
    for mut v in variants.drain(..) {
        match check(ai, &v).await {
            Some(false) => continue,
            verdict => v.verified = verdict == Some(true),
        }
        checked.push(v);
    }
    anyhow::ensure!(
        !checked.is_empty(),
        "every generated solution failed its check"
    );

    let dir = course_dir.join(STUDY_DIR);
    let stem = original.file_stem().unwrap_or_default().to_string_lossy();
    let mut report = Report {
        written: 0,
        kept: 0,
    };
    let mut n = 1;
    for v in &checked {
        let path = loop {
            let path = dir.join(format!("{stem} variant {n}.md"));
            n += 1;
            if !path.exists() {
                break path;
            }
        };
        match draft::submit_item(&path, item_of(v, &item)).await? {
            draft::Outcome::Written => report.written += 1,
            draft::Outcome::Kept => report.kept += 1,
        }
    }
    tracing::info!(
        pack = super::pack::version(),
        items = report.written,
        "variant drafts"
    );
    Ok(report)
}

pub async fn run_for_course(course: &Course, original: &Path) -> anyhow::Result<Report> {
    let ai = Ai::for_course(course, ClaudeCli::new(None))?;
    run(&ai, course, original).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::items;
    use crate::ai::Evaluation;
    use crate::course::parse_marker;
    use std::sync::Mutex;

    /// Answers the generation call with `.0`, each check with the next of `.1`, and records prompts.
    struct Fake(Value, Mutex<Vec<Value>>, Mutex<Vec<String>>);

    impl Provider for Fake {
        async fn generate(&self, prompt: &str, schema: &Value) -> Result<Value, AiError> {
            self.2.lock().unwrap().push(prompt.to_string());
            if schema["properties"]["variants"].is_object() {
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

    fn put(dir: &Path, file: &str, status: &str, problem: &str) -> std::path::PathBuf {
        let path = dir.join(STUDY_DIR).join(file);
        let text = format!(
            "---\ntype: exercise\nconcepts:\n  - \"[[Halting problem]]\"\nsource: \"[[L3#s1]]\"\ndifficulty: medium\n{status}---\n## q1\n\n{problem}\n\n> [!hint]\n> Think.\n\n> [!answer]\n> Because.\n"
        );
        std::fs::write(&path, text).unwrap();
        path
    }

    fn variant(problem: &str) -> Value {
        json!({ "problem": problem, "hints": ["Think."], "solution": "Step 1." })
    }

    fn setup() -> (tempfile::TempDir, Course, std::path::PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("Logic");
        std::fs::create_dir_all(dir.join(STUDY_DIR)).unwrap();
        let original = put(
            &dir,
            "L3 exercise 1.md",
            "status: approved\n",
            "Show H(2) halts.",
        );
        put(
            &dir,
            "L3 exercise 2.md",
            "status: draft\n",
            "Show H(3) halts.",
        );
        let course = parse_marker(&dir, r#"{"ai": true, "language": "en"}"#);
        (tmp, course, original)
    }

    fn ai(course: &Course, answer: Value, checks: Vec<Value>) -> Ai<Fake> {
        Ai::for_course(course, Fake(answer, Mutex::new(checks), Mutex::default())).unwrap()
    }

    fn ok() -> Value {
        json!({ "checkable": true, "correct": true })
    }

    #[tokio::test]
    async fn a_variant_never_repeats_an_earlier_item_even_reworded() {
        let (_tmp, course, original) = setup();
        let answer = json!({ "variants": [
            variant("show   h(2) HALTS"),
            variant("Show H(3) halts."),
            variant("Show H(4) halts."),
            variant("Show H(4) halts!"),
        ] });
        let ai = ai(&course, answer, vec![ok()]);
        let report = run(&ai, &course, &original).await.unwrap();
        assert_eq!(report.written, 1);

        let dir = Path::new(&course.path);
        let drafts = items::drafts(dir).await.unwrap();
        let fresh: Vec<_> = drafts.iter().filter(|d| d.text.contains("H(4)")).collect();
        assert_eq!(fresh.len(), 1);
        let prompt = ai.0 .2.lock().unwrap()[0].clone();
        assert!(prompt.contains("Show H(2) halts.") && prompt.contains("Show H(3) halts."));
    }

    #[tokio::test]
    async fn variants_carry_the_originals_concepts_and_stay_drafts() {
        let (_tmp, course, original) = setup();
        let answer = json!({ "variants": [variant("Show H(5) halts.")] });
        let ai = ai(&course, answer, vec![ok()]);
        run(&ai, &course, &original).await.unwrap();

        let dir = Path::new(&course.path);
        assert_eq!(items::practicable(dir).await.unwrap().len(), 1);
        let new = items::drafts(dir)
            .await
            .unwrap()
            .into_iter()
            .find(|d| d.text.contains("H(5)"))
            .unwrap();
        assert_eq!(new.concepts, ["Halting problem"]);
        assert_eq!(new.source, "[[L3#s1]]");
        assert!(!new.unverified);
    }

    #[tokio::test]
    async fn only_new_variants_are_numbered_past_existing_ones() {
        let (_tmp, course, original) = setup();
        for answer in [
            json!({ "variants": [variant("A?")] }),
            json!({ "variants": [variant("B?")] }),
        ] {
            let ai = ai(&course, answer, vec![ok()]);
            run(&ai, &course, &original).await.unwrap();
        }
        let study = Path::new(&course.path).join(STUDY_DIR);
        assert!(study.join("L3 exercise 1 variant 1.md").exists());
        assert!(study.join("L3 exercise 1 variant 2.md").exists());
    }

    #[tokio::test]
    async fn nothing_new_or_an_unapproved_original_is_refused() {
        let (_tmp, course, original) = setup();
        let ai1 = ai(
            &course,
            json!({ "variants": [variant("Show H(3) halts.")] }),
            vec![],
        );
        assert!(run(&ai1, &course, &original).await.is_err());

        let draft = Path::new(&course.path)
            .join(STUDY_DIR)
            .join("L3 exercise 2.md");
        let ai2 = ai(&course, json!({ "variants": [variant("New?")] }), vec![]);
        assert!(run(&ai2, &course, &draft).await.is_err());
        assert!(ai2.0 .2.lock().unwrap().is_empty());
    }
}
