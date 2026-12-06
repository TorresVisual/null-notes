//! Past-exam import (ADR 0003: AI output is a draft). An old exam, as a PDF or
//! screenshots, becomes `exercise` drafts in the course's `Study/` folder, one
//! per question, each sourced `[[<Exam>]]` so an exam spec can name the exam
//! like a lecture. The PDF's own text layer is the converter's output; a second
//! run compares every question with the page images and repairs what the
//! converter garbled. A question that run cannot vouch for, or whose solution a
//! third run cannot confirm, is kept with `verified: false` for review.

use super::claude::ClaudeCli;
use super::concepts::Report;
use super::exercise::{check, Exercise};
use super::{draft, Ai, AiError, Provider};
use crate::course::Course;
use crate::study_item::{Content, Item, Kind, Question, STUDY_DIR};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

const MAX_PAGES: usize = 20;

const PROMPT: &str = "These are the pages of a past exam. Split it into its questions, in order. \
Each question is self-contained: keep its sub-parts, given data and point values, and transcribe formulas and code exactly. \
`solution` is the exam's printed solution when it has one (then `printed` is true); otherwise write a correct, worked model solution.";

const VERIFY_PROMPT: &str =
    "Below are questions transcribed from the attached exam pages by an automatic converter. \
It may have dropped, merged or garbled text, symbols, formulas, numbering or sub-parts. \
Compare each numbered question with the pages. `faithful` is true when it matches; \
otherwise `corrected` holds the complete corrected question text.";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Imported {
    pub question: String,
    pub solution: String,
    pub verified: bool,
}

fn extract_schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "questions": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "question": { "type": "string" },
                        "solution": { "type": "string" },
                        "printed": { "type": "boolean" }
                    },
                    "required": ["question", "solution", "printed"]
                }
            }
        },
        "required": ["questions"],
        "additionalProperties": false
    })
}

fn verify_schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "checks": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "index": { "type": "integer" },
                        "faithful": { "type": "boolean" },
                        "corrected": { "type": "string" }
                    },
                    "required": ["index", "faithful", "corrected"]
                }
            }
        },
        "required": ["checks"],
        "additionalProperties": false
    })
}

fn text(v: &Value) -> String {
    v.as_str().unwrap_or("").trim().to_string()
}

/// What the comparison run says about question `index` (1-based): the question
/// as it should read, or `None` when the run did not vouch for it.
fn vouched(out: &Option<Value>, index: usize, original: &str) -> Option<String> {
    let check = out.as_ref()?["checks"]
        .as_array()?
        .iter()
        .find(|c| c["index"].as_u64() == Some(index as u64))?;
    if check["faithful"].as_bool()? {
        return Some(original.to_string());
    }
    let corrected = text(&check["corrected"]);
    (!corrected.is_empty()).then_some(corrected)
}

/// Extracts the questions of `pages` (PNG bytes), repairs them against the
/// pages and checks each solution. `converted` is the PDF converter's text, if
/// the exam had a text layer. Nothing is written.
pub async fn generate<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    pages: &[Vec<u8>],
    converted: Option<&str>,
) -> Result<Vec<Imported>, AiError> {
    if pages.is_empty() {
        return Err(AiError::Provider("the exam has no pages".into()));
    }
    let mut prompt = format!("{PROMPT} Write solutions in {}.", course.language);
    if let Some(text) = converted {
        prompt.push_str(&format!("\n\nConverter text (may contain errors):\n{text}"));
    }
    let out = ai
        .generate_with_images(&prompt, pages, &extract_schema())
        .await?;
    let drafted: Vec<(String, String)> = out["questions"]
        .as_array()
        .ok_or_else(|| AiError::Provider("the model returned no question list".into()))?
        .iter()
        .map(|q| (text(&q["question"]), text(&q["solution"])))
        .filter(|(q, s)| !q.is_empty() && !s.is_empty())
        .collect();
    if drafted.is_empty() {
        return Err(AiError::Provider(
            "the model found no question in the exam".into(),
        ));
    }

    let listing: String = drafted
        .iter()
        .enumerate()
        .map(|(i, (q, _))| format!("{}. {q}", i + 1))
        .collect::<Vec<_>>()
        .join("\n\n");
    let compared = ai
        .generate_with_images(
            &format!("{VERIFY_PROMPT}\n\n{listing}"),
            pages,
            &verify_schema(),
        )
        .await
        .ok();

    let mut imported = Vec::new();
    for (i, (question, solution)) in drafted.into_iter().enumerate() {
        let repaired = vouched(&compared, i + 1, &question);
        let verified = match &repaired {
            Some(q) => {
                let e = Exercise {
                    difficulty: "medium".into(),
                    problem: q.clone(),
                    hints: Vec::new(),
                    solution: solution.clone(),
                    concepts: Vec::new(),
                    slides: Vec::new(),
                    verified: false,
                };
                check(ai, &e).await == Some(true)
            }
            None => false,
        };
        imported.push(Imported {
            question: repaired.unwrap_or(question),
            solution,
            verified,
        });
    }
    Ok(imported)
}

fn item_of(i: &Imported, exam: &str) -> Item {
    Item {
        kind: Kind::Exercise,
        concepts: Vec::new(),
        source: format!("[[{exam}]]"),
        version: 1,
        source_hash: None,
        difficulty: None,
        verified: Some(i.verified),
        content: Content::Questions(vec![Question {
            id: "q1".into(),
            prompt: i.question.clone(),
            answer: i.solution.clone(),
            hints: Vec::new(),
            language: None,
            starter: None,
            tests: None,
        }]),
    }
}

/// Writes each question as a draft item `Study/<exam> exam N.md`.
pub async fn write(course_dir: &Path, exam: &str, imported: &[Imported]) -> anyhow::Result<Report> {
    let dir = course_dir.join(STUDY_DIR);
    tokio::fs::create_dir_all(&dir).await?;
    let mut report = Report {
        written: 0,
        kept: 0,
    };
    for (n, i) in imported.iter().enumerate() {
        let path = dir.join(format!("{exam} exam {}.md", n + 1));
        match draft::submit_item(&path, item_of(i, exam)).await? {
            draft::Outcome::Written => report.written += 1,
            draft::Outcome::Kept => report.kept += 1,
        }
    }
    Ok(report)
}

/// Names of the past exams the course has imported items from.
pub async fn names(course_dir: &Path) -> Vec<String> {
    let mut found = Vec::new();
    if let Ok(mut entries) = tokio::fs::read_dir(course_dir.join(STUDY_DIR)).await {
        while let Ok(Some(entry)) = entries.next_entry().await {
            let file = entry.file_name().to_string_lossy().into_owned();
            let Some(stem) = file.strip_suffix(".md") else {
                continue;
            };
            let Some((exam, n)) = stem.rsplit_once(" exam ") else {
                continue;
            };
            if n.bytes().all(|b| b.is_ascii_digit())
                && !n.is_empty()
                && !found.contains(&exam.to_string())
            {
                found.push(exam.to_string());
            }
        }
    }
    found.sort();
    found
}

/// PNG pages and the converter's text for the exam `files`: PDFs are rendered
/// and read, PNG screenshots are taken as they are.
async fn load(files: &[PathBuf]) -> anyhow::Result<(Vec<Vec<u8>>, Option<String>)> {
    let mut pages = Vec::new();
    let mut converted = String::new();
    for file in files {
        let ext = file
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if ext == "pdf" {
            let dir = tempfile::tempdir()?;
            let rendered = crate::pdf::renderer::render_pages(file, dir.path(), |_, _| {}).await?;
            for page in rendered {
                pages.push(tokio::fs::read(&page.path).await?);
            }
            let pdf = file.clone();
            let md = tokio::task::spawn_blocking(move || -> anyhow::Result<String> {
                let extracted = crate::pdf::extract::extract_pages(&pdf)?;
                Ok(crate::pdf::extract::pages_to_markdown_with(&extracted, false).markdown)
            })
            .await??;
            converted.push_str(&md);
            converted.push('\n');
        } else {
            let bytes = tokio::fs::read(file).await?;
            anyhow::ensure!(
                bytes.starts_with(b"\x89PNG"),
                "{} is not a PDF or PNG image",
                file.display()
            );
            pages.push(bytes);
        }
    }
    anyhow::ensure!(
        pages.len() <= MAX_PAGES,
        "an exam is limited to {MAX_PAGES} pages; this has {}",
        pages.len()
    );
    let converted = converted.trim();
    Ok((
        pages,
        (!converted.is_empty()).then(|| converted.to_string()),
    ))
}

/// Imports the exam in `files`, named after the first file, as draft items.
pub async fn run<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    files: &[PathBuf],
) -> anyhow::Result<Report> {
    let first = files
        .first()
        .ok_or_else(|| anyhow::anyhow!("pick the exam's PDF or screenshots"))?;
    let exam = first.file_stem().unwrap_or_default().to_string_lossy();
    let (pages, converted) = load(files).await?;
    let imported = generate(ai, course, &pages, converted.as_deref()).await?;
    tracing::info!(
        pack = super::pack::version(),
        items = imported.len(),
        "past exam drafts"
    );
    write(Path::new(&course.path), &exam, &imported).await
}

pub async fn run_for_course(course: &Course, files: &[PathBuf]) -> anyhow::Result<Report> {
    let ai = Ai::for_course(course, ClaudeCli::new(None))?;
    run(&ai, course, files).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::items;
    use crate::ai::Evaluation;
    use crate::course::parse_marker;
    use std::sync::Mutex;

    /// Answers the extraction, the comparison and each solution check in turn.
    struct Fake {
        extracted: Value,
        compared: Value,
        checks: Mutex<Vec<Value>>,
        seen: Mutex<Vec<String>>,
    }

    impl Provider for Fake {
        async fn generate(&self, _: &str, _: &Value) -> Result<Value, AiError> {
            let mut checks = self.checks.lock().unwrap();
            if checks.is_empty() {
                return Err(AiError::Provider("no more checks".into()));
            }
            Ok(checks.remove(0))
        }
        async fn generate_with_images(
            &self,
            prompt: &str,
            _: &[Vec<u8>],
            schema: &Value,
        ) -> Result<Value, AiError> {
            self.seen.lock().unwrap().push(prompt.to_string());
            if schema["properties"]["questions"].is_object() {
                Ok(self.extracted.clone())
            } else {
                Ok(self.compared.clone())
            }
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!()
        }
    }

    impl Ai<Fake> {
        fn seen(&self) -> Vec<String> {
            self.0.seen.lock().unwrap().clone()
        }
    }

    fn course(dir: &Path) -> Course {
        parse_marker(dir, r#"{"ai": true}"#)
    }

    fn fake(compared: Value, checks: Vec<Value>) -> Fake {
        Fake {
            extracted: json!({ "questions": [
                { "question": "Prove x", "solution": "By induction", "printed": true },
                { "question": "Sort n items", "solution": "O(n log n)", "printed": false },
            ]}),
            compared,
            checks: Mutex::new(checks),
            seen: Mutex::new(Vec::new()),
        }
    }

    fn holds() -> Value {
        json!({ "checkable": true, "correct": true })
    }

    #[tokio::test]
    async fn a_garbled_question_is_repaired_from_the_pages() {
        let dir = tempfile::tempdir().unwrap();
        let c = course(dir.path());
        let compared = json!({ "checks": [
            { "index": 1, "faithful": false, "corrected": "Prove that x > 0" },
            { "index": 2, "faithful": true, "corrected": "" },
        ]});
        let ai = Ai::for_course(&c, fake(compared, vec![holds(), holds()])).unwrap();
        let got = generate(&ai, &c, &[vec![1]], Some("Prove x"))
            .await
            .unwrap();
        assert_eq!(got[0].question, "Prove that x > 0");
        assert_eq!(got[1].question, "Sort n items");
        assert!(got.iter().all(|i| i.verified));
    }

    #[tokio::test]
    async fn what_the_comparison_cannot_vouch_for_or_the_check_rejects_is_unverified() {
        let dir = tempfile::tempdir().unwrap();
        let c = course(dir.path());
        let compared = json!({ "checks": [
            { "index": 1, "faithful": false, "corrected": "" },
            { "index": 2, "faithful": true, "corrected": "" },
        ]});
        let wrong = json!({ "checkable": true, "correct": false });
        let ai = Ai::for_course(&c, fake(compared, vec![wrong])).unwrap();
        let got = generate(&ai, &c, &[vec![1]], None).await.unwrap();
        assert_eq!(got.len(), 2);
        assert!(got.iter().all(|i| !i.verified));
    }

    #[tokio::test]
    async fn the_converter_text_reaches_the_model_and_no_pages_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let c = course(dir.path());
        let compared = json!({ "checks": [] });
        let ai = Ai::for_course(&c, fake(compared, vec![])).unwrap();
        assert!(generate(&ai, &c, &[], None).await.is_err());
        generate(&ai, &c, &[vec![1]], Some("CONVERTED TEXT"))
            .await
            .unwrap();
        assert!(ai.seen()[0].contains("CONVERTED TEXT"));
    }

    #[tokio::test]
    async fn imported_questions_are_drafts_that_practice_cannot_see() {
        let dir = tempfile::tempdir().unwrap();
        let c = course(dir.path());
        let imported = vec![
            Imported {
                question: "Q1".into(),
                solution: "A1".into(),
                verified: true,
            },
            Imported {
                question: "Q2".into(),
                solution: "A2".into(),
                verified: false,
            },
        ];
        let report = write(dir.path(), "Exam 2023", &imported).await.unwrap();
        assert_eq!(report.written, 2);
        let drafts = items::drafts(dir.path()).await.unwrap();
        assert_eq!(drafts.len(), 2);
        assert_eq!(drafts.iter().filter(|d| d.unverified).count(), 1);
        assert!(items::practicable_paths(dir.path())
            .await
            .unwrap()
            .is_empty());
        assert_eq!(names(dir.path()).await, vec!["Exam 2023"]);
        let again = write(dir.path(), "Exam 2023", &imported).await.unwrap();
        assert_eq!(again.written + again.kept, 2);
        drop(c);
    }

    #[tokio::test]
    async fn an_approved_import_is_drawn_by_a_spec_naming_the_exam() {
        let dir = tempfile::tempdir().unwrap();
        let imported = vec![Imported {
            question: "Q1".into(),
            solution: "A1".into(),
            verified: true,
        }];
        write(dir.path(), "Exam 2023", &imported).await.unwrap();
        let path = items::drafts(dir.path()).await.unwrap()[0].path.clone();
        items::approve(dir.path(), Path::new(&path)).await.unwrap();
        let spec = crate::ai::exam::Spec {
            lectures: vec!["Exam 2023".into()],
            minutes: 30,
            difficulty: None,
            sections: vec![crate::ai::exam::Section {
                kind: "exercise".into(),
                count: 1,
                points: 5,
            }],
        };
        crate::ai::exam::save_spec(dir.path(), "old", &spec)
            .await
            .unwrap();
        let exam = crate::ai::exam::build_exam(dir.path(), "old")
            .await
            .unwrap();
        assert_eq!(exam.items.len(), 1);
    }
}
