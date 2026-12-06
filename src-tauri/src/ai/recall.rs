//! Active-recall generation (ADR 0003: AI output is a draft). From an approved
//! lecture note the model writes conceptual, compare and explain-from-memory
//! prompts, each a `recall` item in the course's `Study/` folder with
//! `status: draft`. An item that cites no slide of the note, or evidences none
//! of the lecture's approved concepts, is dropped: it could not be traced.

use super::claude::ClaudeCli;
use super::concepts::Report;
use super::lecture::anchor_of;
use super::{draft, Ai, AiError, Provider};
use crate::commands::notes::split_frontmatter;
use crate::course::{concept_of, requires_of, Concept, Course, CONCEPTS_DIR};
use crate::properties::parse_properties;
use crate::study_item::{source_hash, Content, Item, Kind, Question, STUDY_DIR};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::Path;

const KINDS: [&str; 3] = ["conceptual", "compare", "explain"];

const PROMPT: &str = "Write active-recall questions from these lecture notes. \
Kinds: `conceptual` (why or how something holds), `compare` (how two of the listed concepts differ or relate), \
`explain` (explain a listed concept from memory, without looking). \
Use only what the notes say; the answer is the model answer a student is checked against. \
Each question needs the slide numbers it comes from (the notes cite slides as `<!--sN-->`; N is the slide number) \
and the names of the listed concepts it tests, spelled exactly as listed.";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Recall {
    pub kind: String,
    pub question: String,
    pub answer: String,
    pub concepts: Vec<String>,
    pub slides: Vec<String>,
}

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "items": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "kind": { "type": "string", "enum": KINDS },
                        "question": { "type": "string" },
                        "answer": { "type": "string" },
                        "concepts": { "type": "array", "items": { "type": "string" } },
                        "slides": { "type": "array", "items": { "type": "integer" } }
                    },
                    "required": ["kind", "question", "answer", "concepts", "slides"]
                }
            }
        },
        "required": ["items"],
        "additionalProperties": false
    })
}

/// The `sN` slide anchors a note body cites.
pub(super) fn cited_slides(body: &str) -> HashSet<String> {
    body.lines()
        .filter_map(anchor_of)
        .map(|n| format!("s{n}"))
        .collect()
}

/// The slides and listed concepts an item names, when it can be traced: at
/// least one of each, and every slide one the note cites.
pub(super) fn traced(
    item: &Value,
    cited: &HashSet<String>,
    known: &[String],
) -> Option<(Vec<String>, Vec<String>)> {
    let slides: Vec<String> = item["slides"]
        .as_array()?
        .iter()
        .filter_map(|n| n.as_u64().map(|n| format!("s{n}")))
        .collect();
    let concepts: Vec<String> = item["concepts"]
        .as_array()?
        .iter()
        .filter_map(|c| c.as_str().map(|c| c.trim().to_string()))
        .filter(|c| known.contains(c))
        .collect();
    let ok = !slides.is_empty() && slides.iter().all(|s| cited.contains(s)) && !concepts.is_empty();
    ok.then_some((slides, concepts))
}

/// Keeps what can be traced: a known kind, a question and answer, only slides
/// the note cites and only listed concepts, with at least one of each.
fn parse(out: &Value, cited: &HashSet<String>, known: &[String]) -> Result<Vec<Recall>, AiError> {
    let items = out["items"]
        .as_array()
        .ok_or_else(|| AiError::Provider("the model returned no question list".into()))?;
    let text = |v: &Value| v.as_str().unwrap_or("").trim().to_string();
    let recalls: Vec<Recall> = items
        .iter()
        .filter_map(|item| {
            let kind = text(&item["kind"]);
            let (question, answer) = (text(&item["question"]), text(&item["answer"]));
            let (slides, concepts) = traced(item, cited, known)?;
            (KINDS.contains(&kind.as_str()) && !question.is_empty() && !answer.is_empty())
                .then_some(Recall {
                    kind,
                    question,
                    answer,
                    concepts,
                    slides,
                })
        })
        .collect();
    if recalls.is_empty() {
        return Err(AiError::Provider(
            "the model returned no question that cites the notes".into(),
        ));
    }
    Ok(recalls)
}

/// Generates recall questions from `note`, which must be approved, about the
/// approved `concepts` of that lecture. Nothing is written.
pub async fn generate<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    note: &str,
    concepts: &[String],
) -> Result<Vec<Recall>, AiError> {
    if draft::status_of(note).as_deref() != Some("approved") {
        return Err(AiError::Provider(
            "questions are only generated from an approved note".into(),
        ));
    }
    if concepts.is_empty() {
        return Err(AiError::Provider(
            "approve this lecture's concepts first".into(),
        ));
    }
    let body = split_frontmatter(note).1.trim();
    let cited = cited_slides(body);
    let prompt = format!(
        "{PROMPT} Write questions and answers in {}.\n\nConcepts: {}\n\n{body}",
        course.language,
        concepts.join("; ")
    );
    parse(&ai.generate(&prompt, &schema()).await?, &cited, concepts)
}

fn item_of(r: &Recall, lecture: &str, note: &str) -> Item {
    Item {
        kind: Kind::Recall,
        concepts: r.concepts.clone(),
        source: format!("[[{lecture}#{}]]", r.slides[0]),
        version: 1,
        source_hash: Some(source_hash(note)),
        difficulty: None,
        verified: None,
        content: Content::Questions(vec![Question {
            id: "q1".into(),
            prompt: r.question.clone(),
            answer: r.answer.clone(),
            hints: Vec::new(),
            language: None,
            starter: None,
            tests: None,
        }]),
    }
}

/// Writes each question as a draft item in `<course_dir>/Study/`.
pub async fn write(
    course_dir: &Path,
    lecture: &str,
    note: &str,
    recalls: &[Recall],
) -> anyhow::Result<Report> {
    let dir = course_dir.join(STUDY_DIR);
    tokio::fs::create_dir_all(&dir).await?;
    let mut report = Report {
        written: 0,
        kept: 0,
    };
    for (n, r) in recalls.iter().enumerate() {
        let path = dir.join(format!("{lecture} recall {}.md", n + 1));
        match draft::submit_item(&path, item_of(r, lecture, note)).await? {
            draft::Outcome::Written => report.written += 1,
            draft::Outcome::Kept => report.kept += 1,
        }
    }
    Ok(report)
}

/// Every approved concept of the course.
pub(crate) async fn approved(course_dir: &Path) -> Vec<Concept> {
    let found = approved_with_bodies(course_dir).await;
    found.into_iter().map(|(c, _)| c).collect()
}

/// `approved`, each concept with its note body.
pub(crate) async fn approved_with_bodies(course_dir: &Path) -> Vec<(Concept, String)> {
    let courses = HashSet::from([course_dir.to_string_lossy().into_owned()]);
    let mut found = Vec::new();
    if let Ok(mut entries) = tokio::fs::read_dir(course_dir.join(CONCEPTS_DIR)).await {
        while let Ok(Some(entry)) = entries.next_entry().await {
            let path = entry.path();
            let Ok(text) = tokio::fs::read_to_string(&path).await else {
                continue;
            };
            let Ok(props) = parse_properties(split_frontmatter(&text).0) else {
                continue;
            };
            if draft::status_of(&text).as_deref() != Some("approved") {
                continue;
            }
            if let Some(mut c) = concept_of(&path.to_string_lossy(), &courses, &props) {
                c.requires = requires_of(split_frontmatter(&text).1);
                found.push((c, split_frontmatter(&text).1.to_string()));
            }
        }
    }
    found
}

/// The names of the approved concepts of `lecture`.
pub(crate) async fn approved_concepts(course_dir: &Path, lecture: &str) -> Vec<String> {
    let mut names: Vec<String> = approved(course_dir)
        .await
        .into_iter()
        .filter(|c| c.lecture.as_deref() == Some(lecture))
        .map(|c| c.name)
        .collect();
    names.sort();
    names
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
    let recalls = generate(ai, course, &note, &concepts).await?;
    tracing::info!(
        pack = super::pack::version(),
        items = recalls.len(),
        "recall drafts"
    );
    write(course_dir, &name, &note, &recalls).await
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
    use crate::course::parse_marker;
    use crate::study_item::parse_item;
    use std::path::PathBuf;
    use std::sync::Mutex;

    struct Fake(Value, Mutex<Vec<String>>);

    impl Provider for Fake {
        async fn generate(&self, prompt: &str, _: &Value) -> Result<Value, AiError> {
            self.1.lock().unwrap().push(prompt.to_string());
            Ok(self.0.clone())
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!()
        }
    }

    const LECTURE: &str = "---\nlecture: 3\nstatus: approved\n---\n# L3\n<!--s1-->\nThe Halting problem is undecidable.\n\n<!--s2-->\nDiagonalisation proves it.\n";

    fn concept(name: &str, status: &str, lecture: &str) -> String {
        format!("---\nstatus: {status}\nconcept: {name}\nlecture: \"[[{lecture}]]\"\n---\nDefinition.\n")
    }

    fn setup(lecture: &str) -> (tempfile::TempDir, Course, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("Logic");
        std::fs::create_dir_all(dir.join(CONCEPTS_DIR)).unwrap();
        let note = dir.join("L3.md");
        std::fs::write(&note, lecture).unwrap();
        for (file, text) in [
            (
                "Halting problem",
                concept("Halting problem", "approved", "L3"),
            ),
            (
                "Diagonalisation",
                concept("Diagonalisation", "approved", "L3"),
            ),
            ("Draft one", concept("Draft one", "draft", "L3")),
            ("Other", concept("Other", "approved", "L4")),
        ] {
            std::fs::write(dir.join(CONCEPTS_DIR).join(format!("{file}.md")), text).unwrap();
        }
        let course = parse_marker(&dir, r#"{"ai": true, "language": "de"}"#);
        (tmp, course, note)
    }

    fn answer() -> Value {
        json!({ "items": [
            { "kind": "conceptual", "question": "Why is halting undecidable?", "answer": "Diagonal argument.", "concepts": ["Halting problem"], "slides": [1, 2] },
            { "kind": "compare", "question": "Halting versus diagonalisation?", "answer": "One is the claim, one the proof.", "concepts": ["Halting problem", "Diagonalisation"], "slides": [2] },
            { "kind": "explain", "question": "Explain diagonalisation.", "answer": "Self-reference.", "concepts": ["Diagonalisation"], "slides": [2] },
            { "kind": "explain", "question": "Uncited slide", "answer": "x", "concepts": ["Diagonalisation"], "slides": [9] },
            { "kind": "explain", "question": "No slide", "answer": "x", "concepts": ["Diagonalisation"], "slides": [] },
            { "kind": "explain", "question": "Unlisted concept", "answer": "x", "concepts": ["Poisson limit"], "slides": [1] },
            { "kind": "quiz", "question": "Unknown kind", "answer": "x", "concepts": ["Diagonalisation"], "slides": [1] }
        ] })
    }

    fn fake(course: &Course, out: Value) -> Ai<Fake> {
        Ai::for_course(course, Fake(out, Mutex::default())).unwrap()
    }

    #[tokio::test]
    async fn items_cite_their_source_and_untraceable_ones_are_dropped() {
        let (_tmp, course, note) = setup(LECTURE);
        let ai = fake(&course, answer());
        let report = run(&ai, &course, &note).await.unwrap();
        assert_eq!((report.written, report.kept), (3, 0));

        let prompt = ai.0 .1.lock().unwrap()[0].clone();
        assert!(prompt.contains("Diagonalisation; Halting problem") && prompt.contains("in de"));
        assert!(!prompt.contains("Draft one") && !prompt.contains("Other"));

        let dir = Path::new(&course.path);
        let drafts = items::drafts(dir).await.unwrap();
        assert_eq!(drafts.len(), 3);
        let text = std::fs::read_to_string(&drafts[0].path).unwrap();
        let item = parse_item(&text).unwrap();
        assert_eq!(item.kind, Kind::Recall);
        assert_eq!(item.source, "[[L3#s1]]");
        assert_eq!(item.source_note().as_deref(), Some("L3"));
        assert_eq!(item.source_hash, Some(source_hash(LECTURE)));
        assert_eq!(item.concepts, ["Halting problem"]);
        assert!(drafts.iter().all(|d| !d.concepts.is_empty()));
    }

    #[tokio::test]
    async fn drafts_are_invisible_to_practice_until_approved() {
        let (_tmp, course, note) = setup(LECTURE);
        run(&fake(&course, answer()), &course, &note).await.unwrap();
        let dir = Path::new(&course.path);
        assert!(items::practicable(dir).await.unwrap().is_empty());
        let first = items::drafts(dir).await.unwrap().remove(0);
        items::approve(dir, Path::new(&first.path)).await.unwrap();
        assert_eq!(items::practicable(dir).await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn an_unapproved_note_or_no_approved_concepts_never_reaches_the_model() {
        for text in [LECTURE.replace("approved", "draft"), "plain note\n".into()] {
            let (_tmp, course, note) = setup(&text);
            let ai = fake(&course, answer());
            assert!(run(&ai, &course, &note).await.is_err());
            assert!(ai.0 .1.lock().unwrap().is_empty());
            assert!(!Path::new(&course.path).join(STUDY_DIR).exists());
        }
        let (_tmp, course, note) = setup(LECTURE);
        std::fs::remove_dir_all(Path::new(&course.path).join(CONCEPTS_DIR)).unwrap();
        let ai = fake(&course, answer());
        assert!(run(&ai, &course, &note).await.is_err());
        assert!(ai.0 .1.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn running_again_never_overwrites_an_approved_item() {
        let (_tmp, course, note) = setup(LECTURE);
        run(&fake(&course, answer()), &course, &note).await.unwrap();
        let dir = Path::new(&course.path);
        let first = items::drafts(dir).await.unwrap().remove(0);
        items::approve(dir, Path::new(&first.path)).await.unwrap();
        let report = run(&fake(&course, answer()), &course, &note).await.unwrap();
        assert_eq!((report.written, report.kept), (2, 1));
    }

    #[tokio::test]
    async fn an_empty_or_malformed_answer_is_refused() {
        let (_tmp, course, note) = setup(LECTURE);
        for bad in [
            json!({}),
            json!({ "items": [] }),
            json!({ "items": [{ "kind": "explain" }] }),
        ] {
            assert!(run(&fake(&course, bad), &course, &note).await.is_err());
        }
    }
}
