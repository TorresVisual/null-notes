//! Fidelity flags as the review shows them, and the approval gate: a draft
//! with an unresolved deterministic flag cannot be approved until the
//! reviewer overrides it, and the override is kept in the note.

use super::claude::ClaudeCli;
use super::{draft, fidelity, judge, Ai, AiError};
use crate::course::Course;
use crate::properties::parse_properties;
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Flag {
    /// Stable across runs, so an override names the same flag later. A model
    /// finding is worded anew every run, so its key leaves the claim out.
    pub key: String,
    /// `check` (deterministic) or `judge` (model).
    pub layer: &'static str,
    pub anchor: String,
    pub kind: String,
    pub severity: Option<String>,
    pub text: String,
}

pub(super) fn flag(
    layer: &'static str,
    anchor: &str,
    kind: String,
    severity: Option<String>,
    text: &str,
) -> Flag {
    Flag {
        key: format!("{layer}:{anchor}:{kind}:{text}"),
        layer,
        anchor: anchor.to_string(),
        kind,
        severity,
        text: text.to_string(),
    }
}

/// The anchors the import found empty, from the slides note's `flagged_slides`.
pub(super) fn flagged_slides(slides: &str) -> Vec<String> {
    parse_properties(crate::commands::notes::split_frontmatter(slides).0)
        .ok()
        .and_then(|p| p.get("flagged_slides").cloned())
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default()
}

pub fn deterministic(slides: &str, draft: &str) -> Vec<Flag> {
    fidelity::check(slides, draft, &flagged_slides(slides))
        .iter()
        .map(|f| {
            let kind = format!("{:?}", f.kind).to_lowercase();
            flag("check", &f.anchor, kind, None, &f.missing)
        })
        .collect()
}

pub fn from_judge(findings: &[judge::Finding]) -> Vec<Flag> {
    findings
        .iter()
        .map(|f| {
            let kind = format!("{:?}", f.kind).to_lowercase();
            let severity = format!("{:?}", f.severity).to_lowercase();
            let key = format!("judge:{}:{kind}", f.anchor);
            Flag {
                key,
                ..flag("judge", &f.anchor, kind, Some(severity), &f.claim)
            }
        })
        .collect()
}

/// The model layer for a draft of `course`, text only: no slide images are
/// rendered yet.
pub async fn judge(course: &Course, slides: &str, draft: &str) -> Result<Vec<Flag>, AiError> {
    let ai = Ai::for_course(course, ClaudeCli::new(None))?;
    let flagged = flagged_slides(slides);
    let mut found = judge::judge(&ai, slides, draft, &flagged, &HashMap::new()).await?;
    let cut = fidelity::cut_slides(draft);
    found.retain(|f| f.kind != judge::Kind::Omission || !cut.contains(&f.anchor));
    Ok(from_judge(&found))
}

/// Approves `note`, refusing while a deterministic flag against `slides` is
/// neither in `overrides` nor gone.
pub async fn approve(
    note: &Path,
    slides: Option<&Path>,
    overrides: &[String],
) -> anyhow::Result<()> {
    if let Some(slides) = slides {
        let flags = deterministic(
            &tokio::fs::read_to_string(slides).await?,
            &tokio::fs::read_to_string(note).await?,
        );
        let open = flags.iter().filter(|f| !overrides.contains(&f.key)).count();
        anyhow::ensure!(
            open == 0,
            "{open} fidelity flag(s) are unresolved; override them to approve"
        );
    }
    draft::approve(note, overrides).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_reworded_model_finding_keeps_its_override_key() {
        let finding = |claim: &str| judge::Finding {
            anchor: "s51".into(),
            kind: judge::Kind::Invention,
            severity: judge::Severity::Low,
            claim: claim.into(),
        };
        let key = |claim| from_judge(&[finding(claim)])[0].key.clone();
        assert_eq!(key("The slide never says that."), key("Not on the slide."));
    }

    const SLIDES: &str =
        "---\nflagged_slides: [s2]\n---\n<!--s1-->\nThe bound is **Big-O** of 42.\n\n<!--s2-->\n\n";
    const DRAFT: &str = "---\nstatus: draft\n---\n<!--s1-->\nThe bound is Big-O.\n";

    async fn setup(draft: &str) -> (tempfile::TempDir, std::path::PathBuf, std::path::PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let (note, slides) = (tmp.path().join("N.md"), tmp.path().join("S.md"));
        tokio::fs::write(&note, draft).await.unwrap();
        tokio::fs::write(&slides, SLIDES).await.unwrap();
        (tmp, note, slides)
    }

    #[test]
    fn flags_skip_flagged_slides_and_have_stable_keys() {
        let flags = deterministic(SLIDES, DRAFT);
        let keys: Vec<_> = flags.iter().map(|f| f.key.as_str()).collect();
        assert_eq!(keys, ["check:s1:number:42"]);
        assert_eq!(flags[0].layer, "check");
    }

    #[tokio::test]
    async fn an_unresolved_flag_blocks_approval_until_overridden_and_the_override_is_recorded() {
        let (_tmp, note, slides) = setup(DRAFT).await;
        assert!(approve(&note, Some(&slides), &[]).await.is_err());
        let text = tokio::fs::read_to_string(&note).await.unwrap();
        assert_eq!(draft::status_of(&text).as_deref(), Some("draft"));

        let key = "check:s1:number:42".to_string();
        approve(&note, Some(&slides), &[key.clone()]).await.unwrap();
        let text = tokio::fs::read_to_string(&note).await.unwrap();
        assert_eq!(draft::status_of(&text).as_deref(), Some("approved"));
        assert!(text.contains(&key), "{text}");
    }

    #[tokio::test]
    async fn a_clean_draft_approves_without_overrides() {
        let (_tmp, note, slides) = setup(&DRAFT.replace("Big-O.", "Big-O of 42.")).await;
        approve(&note, Some(&slides), &[]).await.unwrap();
        let text = tokio::fs::read_to_string(&note).await.unwrap();
        assert!(!text.contains("fidelity_overrides"));
    }
}
