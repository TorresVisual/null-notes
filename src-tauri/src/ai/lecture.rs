//! Lecture-note generation: imported slides in, a draft note out, a few slides
//! at a time so every section can be checked against the anchors it was given.

use super::{draft, pack, Ai, AiError, Provider};
use crate::course::Course;
use serde_json::{json, Value};
use std::path::Path;

const SLIDES_PER_SECTION: usize = 3;

#[derive(Debug, PartialEq, Eq)]
pub struct Report {
    pub outcome: draft::Outcome,
    /// Slides the import found no usable text on; reported, never filled.
    pub flagged: Vec<String>,
    pub ambiguities: Vec<String>,
}

pub(super) struct Slide {
    pub(super) anchor: String,
    pub(super) text: String,
}

pub(super) fn anchor_of(line: &str) -> Option<&str> {
    let n = line.trim().strip_prefix("<!--s")?.strip_suffix("-->")?;
    (!n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())).then_some(n)
}

pub(super) fn split_slides(markdown: &str) -> Vec<Slide> {
    let mut slides: Vec<Slide> = Vec::new();
    for line in markdown.lines() {
        match (anchor_of(line), slides.last_mut()) {
            (Some(n), _) => slides.push(Slide {
                anchor: format!("s{n}"),
                text: String::new(),
            }),
            (None, Some(slide)) => {
                slide.text.push_str(line);
                slide.text.push('\n');
            }
            (None, None) => {}
        }
    }
    slides
}

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "markdown": { "type": "string" },
            "ambiguities": { "type": "array", "items": { "type": "string" } }
        },
        "required": ["markdown", "ambiguities"],
        "additionalProperties": false
    })
}

fn prompt(course: &Course, section: &[&Slide]) -> String {
    let mut out = format!(
        "Write lecture notes for these slides.\nLanguage: {}\nCourse code language: {}\n\
         Cite each slide you cover with its anchor comment. In `ambiguities` list anything unclear in the slides; leave it out of the notes.\n",
        course.language, course.code_language
    );
    for slide in section {
        out.push_str(&format!("\n<!--{}-->\n{}", slide.anchor, slide.text));
    }
    out
}

/// A section must cite at least one slide it was given and no other.
fn check_section(markdown: &str, section: &[&Slide]) -> Result<(), AiError> {
    let cited: Vec<String> = markdown
        .lines()
        .filter_map(anchor_of)
        .map(|n| format!("s{n}"))
        .collect();
    let given = |a: &String| section.iter().any(|s| &s.anchor == a);
    if cited.is_empty() || !cited.iter().all(given) {
        return Err(AiError::Provider(
            "the model returned a section that does not cite its own slides".into(),
        ));
    }
    Ok(())
}

fn strings(v: &Value) -> Vec<String> {
    v.as_array()
        .into_iter()
        .flatten()
        .filter_map(|s| s.as_str().map(str::to_owned))
        .collect()
}

/// Generates the note for `slides` and submits it as a draft to `note`.
/// `flagged` are the anchors (`s3`) the import found empty; `source` is the
/// slides note's name, for links back to them.
pub async fn generate<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    slides: &str,
    flagged: &[String],
    source: &str,
    note: &Path,
) -> anyhow::Result<Report> {
    let slides = split_slides(slides);
    let usable: Vec<&Slide> = slides
        .iter()
        .filter(|s| !flagged.contains(&s.anchor))
        .collect();
    let title = note.file_stem().unwrap_or_default().to_string_lossy();
    let mut body = format!("# {title}\n");
    let mut ambiguities = Vec::new();
    for section in usable.chunks(SLIDES_PER_SECTION) {
        let out = ai.generate(&prompt(course, section), &schema()).await?;
        let markdown = out["markdown"]
            .as_str()
            .ok_or_else(|| AiError::Provider("the model returned no markdown".into()))?;
        check_section(markdown, section)?;
        body.push_str(&format!("\n{}\n", markdown.trim()));
        ambiguities.extend(strings(&out["ambiguities"]));
    }
    let flagged: Vec<String> = slides
        .iter()
        .filter(|s| flagged.contains(&s.anchor))
        .map(|s| s.anchor.clone())
        .collect();
    if !flagged.is_empty() {
        let links: Vec<String> = flagged
            .iter()
            .map(|a| format!("[[{source}#{a}]]"))
            .collect();
        body.push_str(&format!(
            "\n<!--src:ai-->\n> [!warning] Slides without usable text\n> {}\n",
            links.join(", ")
        ));
    }
    if !ambiguities.is_empty() {
        body.push_str("\n<!--src:ai-->\n> [!question] Unclear in the slides\n");
        for a in &ambiguities {
            body.push_str(&format!("> - {}\n", a.replace('\n', " ")));
        }
    }
    tracing::info!(
        pack = pack::version(),
        sections = usable.len(),
        "lecture draft"
    );
    let body = crate::properties::set_property(&body, "slides", &source.into())
        .map_err(anyhow::Error::msg)?;
    let outcome = draft::submit(note, &body).await?;
    Ok(Report {
        outcome,
        flagged,
        ambiguities,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::Evaluation;
    use crate::course::parse_marker;
    use std::sync::Mutex;

    /// Answers each section by citing the anchors found in its prompt.
    struct Fake {
        prompts: Mutex<Vec<String>>,
        cite: bool,
    }

    impl Provider for Fake {
        async fn generate(&self, prompt: &str, _: &Value) -> Result<Value, AiError> {
            self.prompts.lock().unwrap().push(prompt.to_string());
            let anchors: Vec<&str> = prompt.lines().filter(|l| anchor_of(l).is_some()).collect();
            let text = if self.cite {
                format!("{}\n<!--src:ai-->\nSummary.", anchors.join("\n"))
            } else {
                "Summary.".into()
            };
            Ok(json!({ "markdown": text, "ambiguities": ["what is X?"] }))
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!()
        }
    }

    fn fake(cite: bool) -> Ai<Fake> {
        let course = parse_marker(Path::new("c"), r#"{"ai": true}"#);
        Ai::for_course(
            &course,
            Fake {
                prompts: Mutex::new(vec![]),
                cite,
            },
        )
        .unwrap()
    }

    fn course() -> Course {
        parse_marker(Path::new("c"), r#"{"ai": true, "language": "de"}"#)
    }

    const SLIDES: &str = "<!--s1-->\nIntro\n\n<!--s2-->\n\n<!--s3-->\nHalting\n\n<!--s4-->\nDiagonal\n\n<!--s5-->\nProof\n";

    #[tokio::test]
    async fn sections_cite_anchors_and_flagged_slides_are_reported_not_filled() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("L3 Notes.md");
        let ai = fake(true);
        let report = generate(&ai, &course(), SLIDES, &["s2".into()], "L3", &note)
            .await
            .unwrap();
        assert_eq!(report.flagged, ["s2"]);
        assert_eq!(report.ambiguities.len(), 2);
        let text = tokio::fs::read_to_string(&note).await.unwrap();
        for a in ["s1", "s3", "s4", "s5"] {
            assert!(text.contains(&format!("<!--{a}-->")), "{a}");
        }
        assert!(!text.contains("<!--s2-->"));
        assert!(text.contains("[[L3#s2]]"));
        let prompts = ai.0.prompts.lock().unwrap();
        assert_eq!(prompts.len(), 2);
        assert!(prompts.iter().all(|p| !p.contains("<!--s2-->")));
        assert!(prompts[0].contains("Language: de"));
    }

    #[tokio::test]
    async fn result_lands_as_a_draft_version() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("L3 Notes.md");
        generate(&fake(true), &course(), SLIDES, &[], "L3", &note)
            .await
            .unwrap();
        let text = tokio::fs::read_to_string(&note).await.unwrap();
        assert_eq!(draft::status_of(&text).as_deref(), Some("draft"));
        assert!(text.contains("slides: L3"));
        assert_eq!(draft::versions(&note).await.len(), 1);
    }

    #[tokio::test]
    async fn a_section_without_anchors_is_refused_and_nothing_is_written() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("L3 Notes.md");
        let err = generate(&fake(false), &course(), SLIDES, &[], "L3", &note).await;
        assert!(err.is_err());
        assert!(!note.exists());
    }
}
