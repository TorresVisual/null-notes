//! The semantic fidelity layer: a model judges each note section against the
//! slides it cites, text and image, and reports findings. It reads text and
//! returns findings; it has no path and no write, so it cannot edit a note.
//! Exact numbers, formulas and terms are `fidelity`'s.

use super::fidelity::sections;
use super::lecture::split_slides;
use super::{Ai, AiError, Provider};
use serde_json::{json, Value};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Contradiction,
    Invention,
    Omission,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Severity {
    Low,
    Medium,
    High,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Finding {
    /// The slide the finding concerns, e.g. `s3`.
    pub anchor: String,
    pub kind: Kind,
    pub severity: Severity,
    pub claim: String,
}

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "findings": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "anchor": { "type": "string" },
                        "kind": { "enum": ["contradiction", "invention", "omission"] },
                        "severity": { "enum": ["low", "medium", "high"] },
                        "claim": { "type": "string" }
                    },
                    "required": ["anchor", "kind", "severity", "claim"],
                    "additionalProperties": false
                }
            }
        },
        "required": ["findings"],
        "additionalProperties": false
    })
}

/// The model's output is untrusted: a finding must be well formed and cite a
/// slide it was given.
fn parse(out: &Value, given: &[&str]) -> Result<Vec<Finding>, AiError> {
    let bad = || AiError::Provider("the judge returned a finding of the wrong shape".into());
    out["findings"]
        .as_array()
        .ok_or_else(bad)?
        .iter()
        .map(|f| {
            let anchor = f["anchor"].as_str().filter(|a| given.contains(a));
            let kind = match f["kind"].as_str() {
                Some("contradiction") => Kind::Contradiction,
                Some("invention") => Kind::Invention,
                Some("omission") => Kind::Omission,
                _ => return Err(bad()),
            };
            let severity = match f["severity"].as_str() {
                Some("low") => Severity::Low,
                Some("medium") => Severity::Medium,
                Some("high") => Severity::High,
                _ => return Err(bad()),
            };
            match (anchor, f["claim"].as_str()) {
                (Some(anchor), Some(claim)) => Ok(Finding {
                    anchor: anchor.to_string(),
                    kind,
                    severity,
                    claim: claim.to_string(),
                }),
                _ => Err(bad()),
            }
        })
        .collect()
}

/// Findings for every section of `note` that cites a usable slide, all in one
/// model run. `images` maps a slide anchor to its PNG; a slide without
/// one is judged on its text. Slides in `flagged` have no usable text and are
/// left out. Findings come back most severe first.
pub async fn judge<P: Provider>(
    ai: &Ai<P>,
    slides: &str,
    note: &str,
    flagged: &[String],
    images: &HashMap<String, Vec<u8>>,
) -> Result<Vec<Finding>, AiError> {
    let slides = split_slides(slides);
    let mut prompt = String::new();
    let mut pngs: Vec<Vec<u8>> = Vec::new();
    let mut given: Vec<&str> = Vec::new();
    for (anchors, text) in sections(note) {
        let cited: Vec<_> = slides
            .iter()
            .filter(|s| anchors.contains(&s.anchor) && !flagged.contains(&s.anchor))
            .collect();
        if cited.is_empty() {
            continue;
        }
        prompt.push_str(&format!("\nNOTE SECTION:\n{text}\nSLIDES it cites:\n"));
        for s in cited {
            prompt.push_str(&format!("\n<!--{}-->\n{}", s.anchor, s.text));
            if let Some(png) = images.get(&s.anchor) {
                pngs.push(png.clone());
            }
            given.push(&s.anchor);
        }
    }
    if given.is_empty() {
        return Ok(Vec::new());
    }
    if !pngs.is_empty() {
        prompt.push_str("\nThe slide images follow, in the order above.\n");
    }
    let out = ai.generate_with_images(&prompt, &pngs, &schema()).await?;
    let mut findings = parse(&out, &given)?;
    findings.sort_by_key(|f| std::cmp::Reverse(f.severity));
    Ok(findings)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::Evaluation;
    use crate::course::parse_marker;
    use std::path::Path;
    use std::sync::Mutex;

    /// Reports a seeded error for whichever section's prompt contains its
    /// trigger text, and records every call.
    struct Fake {
        seeded: Vec<(&'static str, Value)>,
        calls: Mutex<Vec<(String, usize)>>,
    }

    impl Provider for Fake {
        async fn generate(&self, _: &str, _: &Value) -> Result<Value, AiError> {
            unreachable!("the judge reads images through generate_with_images")
        }
        async fn generate_with_images(
            &self,
            prompt: &str,
            images: &[Vec<u8>],
            _: &Value,
        ) -> Result<Value, AiError> {
            self.calls
                .lock()
                .unwrap()
                .push((prompt.to_string(), images.len()));
            // Only the note text can trigger a seeded finding, not the slides.
            let note: String = prompt
                .split("NOTE SECTION:")
                .filter_map(|p| p.split("SLIDES it cites").next())
                .collect();
            let findings: Vec<Value> = self
                .seeded
                .iter()
                .filter(|(trigger, _)| note.contains(trigger))
                .map(|(_, f)| f.clone())
                .collect();
            Ok(json!({ "findings": findings }))
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!()
        }
    }

    fn finding(anchor: &str, kind: &str, severity: &str) -> Value {
        json!({ "anchor": anchor, "kind": kind, "severity": severity, "claim": "c" })
    }

    fn ai(seeded: Vec<(&'static str, Value)>) -> Ai<Fake> {
        let course = parse_marker(Path::new("c"), r#"{"ai": true}"#);
        Ai::for_course(
            &course,
            Fake {
                seeded,
                calls: Mutex::new(vec![]),
            },
        )
        .unwrap()
    }

    const SLIDES: &str = "<!--s1-->\nSorting is stable.\n\n<!--s2-->\nBlank\n\n<!--s3-->\nHeap\n";
    const NOTE: &str =
        "<!--s1-->\nSorting is unstable.\n\n<!--s3-->\nHeap.\n<!--src:ai-->\nExtra.\n";

    #[tokio::test]
    async fn seeded_errors_are_found_with_anchor_kind_and_severity_most_severe_first() {
        let ai = ai(vec![
            ("Heap", finding("s3", "omission", "low")),
            ("unstable", finding("s1", "contradiction", "high")),
        ]);
        let found = judge(&ai, SLIDES, NOTE, &["s2".into()], &HashMap::new())
            .await
            .unwrap();
        let got: Vec<_> = found
            .iter()
            .map(|f| (f.anchor.as_str(), f.kind, f.severity))
            .collect();
        assert_eq!(
            got,
            [
                ("s1", Kind::Contradiction, Severity::High),
                ("s3", Kind::Omission, Severity::Low)
            ]
        );
    }

    #[tokio::test]
    async fn all_sections_go_in_one_run_with_their_slides_and_images() {
        let ai = ai(vec![]);
        let images = HashMap::from([("s1".to_string(), vec![1u8]), ("s2".to_string(), vec![2])]);
        judge(&ai, SLIDES, NOTE, &["s2".into()], &images)
            .await
            .unwrap();
        let calls = ai.0.calls.lock().unwrap();
        assert_eq!(calls.len(), 1);
        assert!(calls[0].0.contains("Sorting is stable") && calls[0].0.contains("Heap\n"));
        assert!(!calls[0].0.contains("Blank"), "s2 is flagged");
        assert_eq!(calls[0].1, 1);
    }

    #[tokio::test]
    async fn a_slide_no_section_cites_is_not_a_valid_finding() {
        let ai = ai(vec![("unstable", finding("s2", "invention", "high"))]);
        let err = judge(&ai, SLIDES, NOTE, &[], &HashMap::new()).await;
        assert!(matches!(err, Err(AiError::Provider(_))));
    }

    #[tokio::test]
    async fn an_unknown_severity_is_refused() {
        let ai = ai(vec![("unstable", finding("s1", "invention", "urgent"))]);
        assert!(judge(&ai, SLIDES, NOTE, &[], &HashMap::new())
            .await
            .is_err());
    }

    #[tokio::test]
    async fn the_note_text_the_judge_sees_keeps_the_ai_marker() {
        let ai = ai(vec![]);
        judge(&ai, SLIDES, NOTE, &[], &HashMap::new())
            .await
            .unwrap();
        assert!(ai.0.calls.lock().unwrap()[0].0.contains("<!--src:ai-->"));
    }
}
