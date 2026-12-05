//! Concept extraction (ADR 0003: AI output is a draft). Concepts are derived
//! from an approved lecture note only, at the granularity spike #288 chose, and
//! land as `status: draft` notes in the course's `Concepts/` folder. The model's
//! names are checked against the note they came from: a name that appears
//! nowhere in it, or a slide the note never cites, is a flag the reviewer must
//! override before the concept can be approved.

use super::claude::ClaudeCli;
use super::flags::{flag, Flag};
use super::lecture::anchor_of;
use super::{draft, Ai, AiError, Provider};
use crate::commands::notes::split_frontmatter;
use crate::course::{concept_frontmatter, concept_of, Course, Source, CONCEPTS_DIR};
use crate::properties::parse_properties;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::{Path, PathBuf};

const PROMPT: &str = "Extract the concepts a student must master from these lecture notes, for a mastery tracker. \
Granularity: one concept per definition, theorem, rule, method or named technique that an exam question could be about on its own. \
Typically 15-25 concepts. Use only what the notes say, and keep each concept's name as the notes write it. \
Each concept needs a one-sentence definition from the notes, the slide numbers it comes from (the notes cite slides as `<!--sN-->`; N is the slide number) \
and which other listed concepts it requires first. Skip agenda, title and course-admin material.";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Draft {
    pub name: String,
    pub definition: String,
    pub slides: Vec<u32>,
    pub requires: Vec<String>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Report {
    pub written: usize,
    /// Concepts whose file is approved or edited by hand: the new text is only in its versions.
    pub kept: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub path: String,
    pub name: String,
    pub definition: String,
    pub lecture: Option<String>,
    pub flags: Vec<Flag>,
}

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "concepts": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "name": { "type": "string" },
                        "definition": { "type": "string" },
                        "slides": { "type": "array", "items": { "type": "integer" } },
                        "requires": { "type": "array", "items": { "type": "string" } }
                    },
                    "required": ["name", "definition", "slides", "requires"]
                }
            }
        },
        "required": ["concepts"],
        "additionalProperties": false
    })
}

fn parse(out: &Value) -> Result<Vec<Draft>, AiError> {
    let items = out["concepts"]
        .as_array()
        .ok_or_else(|| AiError::Provider("the model returned no concept list".into()))?;
    let strings = |v: &Value| -> Vec<String> {
        v.as_array()
            .into_iter()
            .flatten()
            .filter_map(|s| s.as_str().map(|s| s.trim().to_string()))
            .filter(|s| !s.is_empty())
            .collect()
    };
    let mut seen = HashSet::new();
    let mut drafts = Vec::new();
    for item in items {
        let name = item["name"].as_str().unwrap_or("").trim().to_string();
        let definition = item["definition"].as_str().unwrap_or("").trim().to_string();
        if name.is_empty() || definition.is_empty() || !seen.insert(normalize(&name)) {
            continue;
        }
        drafts.push(Draft {
            name,
            definition,
            slides: item["slides"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|n| n.as_u64().and_then(|n| u32::try_from(n).ok()))
                .collect(),
            requires: strings(&item["requires"]),
        });
    }
    if drafts.is_empty() {
        return Err(AiError::Provider("the model returned no concepts".into()));
    }
    Ok(drafts)
}

/// Lower-cased words only, so markup, case and punctuation do not hide a name.
fn normalize(text: &str) -> String {
    let spaced: String = text
        .chars()
        .map(|c| {
            if c.is_alphanumeric() {
                c.to_lowercase().next().unwrap_or(c)
            } else {
                ' '
            }
        })
        .collect();
    spaced.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Extracts concept drafts from `note`, which must be approved. Nothing is written.
pub async fn extract<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    note: &str,
) -> Result<Vec<Draft>, AiError> {
    if draft::status_of(note).as_deref() != Some("approved") {
        return Err(AiError::Provider(
            "concepts are only extracted from an approved note".into(),
        ));
    }
    let prompt = format!(
        "{PROMPT} Write names and definitions in {}.\n\n{}",
        course.language,
        split_frontmatter(note).1.trim()
    );
    parse(&ai.generate(&prompt, &schema()).await?)
}

/// The deterministic checks of a concept against the lecture note it came from.
fn flags_for(name: &str, slides: &[String], lecture: &str) -> Vec<Flag> {
    let body = split_frontmatter(lecture).1;
    let mut found = Vec::new();
    if !normalize(body).contains(&normalize(name)) {
        found.push(flag("check", "", "invented".into(), None, name));
    }
    let cited: HashSet<String> = body
        .lines()
        .filter_map(anchor_of)
        .map(|n| format!("s{n}"))
        .collect();
    for slide in slides.iter().filter(|s| !cited.contains(*s)) {
        found.push(flag("check", slide, "slide".into(), None, slide));
    }
    found
}

fn file_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| {
            if c.is_control() || "\\/:*?\"<>|".contains(c) {
                ' '
            } else {
                c
            }
        })
        .collect();
    cleaned
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .trim_start_matches('.')
        .to_string()
}

fn text_of(d: &Draft, lecture: &str) -> String {
    let sources: Vec<Source> = d
        .slides
        .iter()
        .map(|n| Source {
            note: lecture.to_string(),
            anchor: Some(format!("s{n}")),
        })
        .collect();
    let mut text = format!(
        "{}\n{}\n",
        concept_frontmatter(&d.name, Some(lecture), &sources).trim_end(),
        d.definition
    );
    if !d.requires.is_empty() {
        let links: Vec<String> = d.requires.iter().map(|r| format!("[[{r}]]")).collect();
        text.push_str(&format!("\nNeeds first: {}\n", links.join(", ")));
    }
    text
}

/// Writes `drafts` as draft notes in `<course_dir>/Concepts/`.
pub async fn write(course_dir: &Path, lecture: &str, drafts: &[Draft]) -> anyhow::Result<Report> {
    let dir = course_dir.join(CONCEPTS_DIR);
    tokio::fs::create_dir_all(&dir).await?;
    let mut report = Report {
        written: 0,
        kept: 0,
    };
    for d in drafts {
        let file = file_name(&d.name);
        if file.is_empty() {
            continue;
        }
        match draft::submit(&dir.join(format!("{file}.md")), &text_of(d, lecture)).await? {
            draft::Outcome::Written => report.written += 1,
            draft::Outcome::Kept => report.kept += 1,
        }
    }
    Ok(report)
}

/// Extracts from the approved lecture note at `lecture` and writes the drafts.
pub async fn run<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    lecture: &Path,
) -> anyhow::Result<Report> {
    let note = tokio::fs::read_to_string(lecture).await?;
    let drafts = extract(ai, course, &note).await?;
    let name = lecture.file_stem().unwrap_or_default().to_string_lossy();
    tracing::info!(
        pack = super::pack::version(),
        concepts = drafts.len(),
        "concept drafts"
    );
    write(Path::new(&course.path), &name, &drafts).await
}

pub async fn run_for_course(course: &Course, lecture: &Path) -> anyhow::Result<Report> {
    let ai = Ai::for_course(course, ClaudeCli::new(None))?;
    run(&ai, course, lecture).await
}

/// The concept at `path` as the review shows it; `None` if it is not a concept
/// in `<course_dir>/Concepts/`.
async fn view_of(course_dir: &Path, path: &Path) -> anyhow::Result<Option<(View, String)>> {
    let text = tokio::fs::read_to_string(path).await?;
    let (front, body) = split_frontmatter(&text);
    let Ok(props) = parse_properties(front) else {
        return Ok(None);
    };
    let courses = HashSet::from([course_dir.to_string_lossy().into_owned()]);
    let Some(concept) = concept_of(&path.to_string_lossy(), &courses, &props) else {
        return Ok(None);
    };
    let slides: Vec<String> = concept
        .sources
        .iter()
        .filter_map(|s| s.anchor.clone())
        .collect();
    let flags = match &concept.lecture {
        Some(name) => {
            match tokio::fs::read_to_string(course_dir.join(format!("{name}.md"))).await {
                Ok(lecture) => flags_for(&concept.name, &slides, &lecture),
                Err(_) => vec![flag("check", "", "lecture".into(), None, name)],
            }
        }
        None => vec![flag("check", "", "lecture".into(), None, "no lecture")],
    };
    let view = View {
        path: path.to_string_lossy().into_owned(),
        name: concept.name,
        definition: body.trim().to_string(),
        lecture: concept.lecture,
        flags,
    };
    Ok(Some((view, text)))
}

/// The concepts of the course still waiting for review, by name.
pub async fn drafts(course_dir: &Path) -> anyhow::Result<Vec<View>> {
    let mut found: Vec<PathBuf> = Vec::new();
    if let Ok(mut entries) = tokio::fs::read_dir(course_dir.join(CONCEPTS_DIR)).await {
        while let Some(entry) = entries.next_entry().await? {
            if entry.path().extension().is_some_and(|e| e == "md") {
                found.push(entry.path());
            }
        }
    }
    let mut views = Vec::new();
    for path in found {
        if let Some((view, text)) = view_of(course_dir, &path).await? {
            if draft::status_of(&text).as_deref() == Some("draft") {
                views.push(view);
            }
        }
    }
    views.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(views)
}

/// Approves the concept draft at `path`, refusing while a flag is not in `overrides`.
pub async fn approve(course_dir: &Path, path: &Path, overrides: &[String]) -> anyhow::Result<()> {
    let (view, _) = view_of(course_dir, path)
        .await?
        .ok_or_else(|| anyhow::anyhow!("not a concept of this course"))?;
    let open = view
        .flags
        .iter()
        .filter(|f| !overrides.contains(&f.key))
        .count();
    anyhow::ensure!(
        open == 0,
        "{open} fidelity flag(s) are unresolved; override them to approve"
    );
    draft::approve(path, overrides).await
}

/// Deletes the concept draft at `path`; an approved concept is never deleted here.
pub async fn reject(course_dir: &Path, path: &Path) -> anyhow::Result<()> {
    let (_, text) = view_of(course_dir, path)
        .await?
        .ok_or_else(|| anyhow::anyhow!("not a concept of this course"))?;
    anyhow::ensure!(
        draft::status_of(&text).as_deref() == Some("draft"),
        "only a draft can be rejected"
    );
    Ok(tokio::fs::remove_file(path).await?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::Evaluation;
    use crate::course::parse_marker;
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

    const LECTURE: &str = "---\nlecture: 3\nstatus: approved\n---\n# L3\n<!--s1-->\nThe **Halting problem** is undecidable.\n\n<!--s2-->\nDiagonalisation proves it.\n";

    fn answer() -> Value {
        json!({ "concepts": [
            { "name": "Halting problem", "definition": "No program decides halting.", "slides": [1], "requires": [] },
            { "name": "Diagonalisation", "definition": "Self-reference trick.", "slides": [2, 9], "requires": ["Halting problem"] },
            { "name": "Poisson limit", "definition": "Not in the notes.", "slides": [2], "requires": [] }
        ] })
    }

    fn setup(lecture: &str) -> (tempfile::TempDir, Course, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let course_dir = tmp.path().join("Logic");
        std::fs::create_dir_all(&course_dir).unwrap();
        let note = course_dir.join("L3.md");
        std::fs::write(&note, lecture).unwrap();
        let marker = r#"{"ai": true, "language": "de"}"#;
        (tmp, parse_marker(&course_dir, marker), note)
    }

    fn fake(course: &Course) -> Ai<Fake> {
        Ai::for_course(course, Fake(answer(), Mutex::default())).unwrap()
    }

    fn flag_kinds(v: &View) -> Vec<(&str, &str)> {
        v.flags
            .iter()
            .map(|f| (f.kind.as_str(), f.text.as_str()))
            .collect()
    }

    #[tokio::test]
    async fn only_an_approved_note_is_used_and_the_model_is_never_asked_otherwise() {
        for text in [LECTURE.replace("approved", "draft"), "plain note\n".into()] {
            let (_tmp, course, note) = setup(&text);
            let ai = fake(&course);
            assert!(run(&ai, &course, &note).await.is_err());
            assert!(ai.0 .1.lock().unwrap().is_empty());
            assert!(!Path::new(&course.path).join(CONCEPTS_DIR).exists());
        }
    }

    #[tokio::test]
    async fn concepts_land_as_drafts_with_flags_for_what_the_note_does_not_say() {
        let (_tmp, course, note) = setup(LECTURE);
        let ai = fake(&course);
        let report = run(&ai, &course, &note).await.unwrap();
        assert_eq!(
            report,
            Report {
                written: 3,
                kept: 0
            }
        );
        let prompt = ai.0 .1.lock().unwrap()[0].clone();
        assert!(prompt.contains("Halting problem") && prompt.contains("in de"));
        assert!(!prompt.contains("status: approved"));

        let dir = Path::new(&course.path);
        let views = drafts(dir).await.unwrap();
        let names: Vec<_> = views.iter().map(|v| v.name.as_str()).collect();
        assert_eq!(
            names,
            ["Diagonalisation", "Halting problem", "Poisson limit"]
        );
        assert_eq!(flag_kinds(&views[0]), [("slide", "s9")]);
        assert!(views[1].flags.is_empty());
        assert_eq!(flag_kinds(&views[2]), [("invented", "Poisson limit")]);
        assert_eq!(views[0].lecture.as_deref(), Some("L3"));
        let text = std::fs::read_to_string(&views[0].path).unwrap();
        assert!(text.contains("[[L3#s2]]") && text.contains("Needs first: [[Halting problem]]"));
    }

    #[tokio::test]
    async fn a_flagged_concept_is_approved_only_once_overridden_and_rejecting_deletes_it() {
        let (_tmp, course, note) = setup(LECTURE);
        run(&fake(&course), &course, &note).await.unwrap();
        let dir = Path::new(&course.path);
        let views = drafts(dir).await.unwrap();
        let (clean, invented) = (Path::new(&views[1].path), Path::new(&views[2].path));

        approve(dir, clean, &[]).await.unwrap();
        let text = std::fs::read_to_string(clean).unwrap();
        assert_eq!(draft::status_of(&text).as_deref(), Some("approved"));

        assert!(approve(dir, invented, &[]).await.is_err());
        let key = views[2].flags[0].key.clone();
        approve(dir, invented, &[key.clone()]).await.unwrap();
        assert!(std::fs::read_to_string(invented).unwrap().contains(&key));

        assert!(reject(dir, clean).await.is_err());
        let left = Path::new(&views[0].path);
        reject(dir, left).await.unwrap();
        assert!(!left.exists());
        assert!(drafts(dir).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn running_again_never_overwrites_an_approved_concept() {
        let (_tmp, course, note) = setup(LECTURE);
        run(&fake(&course), &course, &note).await.unwrap();
        let dir = Path::new(&course.path);
        let views = drafts(dir).await.unwrap();
        approve(dir, Path::new(&views[1].path), &[]).await.unwrap();
        let report = run(&fake(&course), &course, &note).await.unwrap();
        assert_eq!(
            report,
            Report {
                written: 2,
                kept: 1
            }
        );
    }

    #[tokio::test]
    async fn an_empty_or_malformed_answer_is_refused() {
        let (_tmp, course, note) = setup(LECTURE);
        for bad in [
            json!({}),
            json!({ "concepts": [] }),
            json!({ "concepts": [{ "name": " ", "definition": "x", "slides": [], "requires": [] }] }),
        ] {
            let ai = Ai::for_course(&course, Fake(bad, Mutex::default())).unwrap();
            assert!(run(&ai, &course, &note).await.is_err());
        }
    }

    #[test]
    fn names_match_through_case_markup_and_punctuation() {
        let lecture = "<!--s1-->\nThe **Two's complement** form.\n";
        assert!(flags_for("two’s Complement", &["s1".into()], lecture).is_empty());
        assert_eq!(flags_for("Sign extension", &[], lecture).len(), 1);
    }
}
