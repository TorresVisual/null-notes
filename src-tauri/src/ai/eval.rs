//! The regression gate for note generation: scoring a generated note with the
//! fidelity layers, comparing against a recorded baseline, and saving a
//! reviewed section as a candidate golden case. Running generation for real
//! costs money, so the runner (`tests/note_eval.rs`) is never part of CI.

use super::fidelity::sections;
use super::judge::{Finding, Severity};
use super::lecture::split_slides;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Scores {
    /// Deterministic findings; the gate. Lower is better.
    pub deterministic: u32,
    /// Judge findings weighted by severity (low 1, medium 2, high 3); noisy.
    pub judge: u32,
}

pub fn judge_score(findings: &[Finding]) -> u32 {
    findings
        .iter()
        .map(|f| match f.severity {
            Severity::Low => 1,
            Severity::Medium => 2,
            Severity::High => 3,
        })
        .sum()
}

#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Baseline {
    /// How far a judge score may rise above its baseline before it fails.
    pub tolerance: u32,
    pub cases: BTreeMap<String, Scores>,
}

/// One line per regression; empty when the run holds the baseline. A case
/// with no baseline is reported, so a new case is recorded on purpose.
pub fn regressions(baseline: &Baseline, run: &BTreeMap<String, Scores>) -> Vec<String> {
    let mut out = Vec::new();
    for (name, now) in run {
        let Some(base) = baseline.cases.get(name) else {
            out.push(format!("{name}: no baseline recorded"));
            continue;
        };
        if now.deterministic > base.deterministic {
            out.push(format!(
                "{name}: deterministic findings {} -> {}",
                base.deterministic, now.deterministic
            ));
        }
        if now.judge > base.judge + baseline.tolerance {
            out.push(format!(
                "{name}: judge score {} -> {} (tolerance {})",
                base.judge, now.judge, baseline.tolerance
            ));
        }
    }
    out
}

/// Saves `section` (a reviewed note section) as a candidate case under
/// `dir/name`: the slides it cites, which generation is rerun from, and the
/// section itself for reference. Promoting a candidate is moving it into
/// `tests/note_eval/cases/` and recording a baseline.
pub fn save_candidate(
    dir: &Path,
    name: &str,
    slides: &str,
    section: &str,
) -> anyhow::Result<PathBuf> {
    let cited: Vec<String> = sections(section).into_iter().flat_map(|(a, _)| a).collect();
    anyhow::ensure!(!cited.is_empty(), "the section cites no slide");
    let mut text = String::new();
    for s in split_slides(slides) {
        if cited.contains(&s.anchor) {
            text.push_str(&format!("<!--{}-->\n{}\n\n", s.anchor, s.text.trim()));
        }
    }
    anyhow::ensure!(!text.is_empty(), "the slides hold none of the cited slides");
    let case = dir.join(name);
    std::fs::create_dir_all(&case)?;
    std::fs::write(case.join("slides.md"), text)?;
    std::fs::write(case.join("section.md"), section)?;
    Ok(case)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scores(deterministic: u32, judge: u32) -> Scores {
        Scores {
            deterministic,
            judge,
        }
    }

    fn baseline() -> Baseline {
        Baseline {
            tolerance: 2,
            cases: [("a".to_string(), scores(1, 4))].into(),
        }
    }

    fn run(s: Scores) -> BTreeMap<String, Scores> {
        [("a".to_string(), s)].into()
    }

    #[test]
    fn a_deterministic_rise_fails_but_a_fall_does_not() {
        assert!(regressions(&baseline(), &run(scores(1, 4))).is_empty());
        assert!(regressions(&baseline(), &run(scores(0, 4))).is_empty());
        assert_eq!(regressions(&baseline(), &run(scores(2, 4))).len(), 1);
    }

    #[test]
    fn the_judge_fails_only_beyond_the_tolerance() {
        assert!(regressions(&baseline(), &run(scores(1, 6))).is_empty());
        assert_eq!(regressions(&baseline(), &run(scores(1, 7))).len(), 1);
    }

    #[test]
    fn a_case_without_a_baseline_is_reported() {
        let out = regressions(&Baseline::default(), &run(scores(0, 0)));
        assert_eq!(out, ["a: no baseline recorded"]);
    }

    #[test]
    fn a_candidate_keeps_only_the_slides_its_section_cites() {
        let tmp = tempfile::tempdir().unwrap();
        let slides = "<!--s1-->\nOne 1\n\n<!--s2-->\nTwo 2\n\n<!--s3-->\nThree 3\n";
        let section = "<!--s1-->\n<!--s3-->\nNotes.\n";
        let case = save_candidate(tmp.path(), "c", slides, section).unwrap();
        let saved = std::fs::read_to_string(case.join("slides.md")).unwrap();
        assert!(saved.contains("One 1") && saved.contains("Three 3"));
        assert!(!saved.contains("Two 2"));
        assert_eq!(
            std::fs::read_to_string(case.join("section.md")).unwrap(),
            section
        );
        assert!(save_candidate(tmp.path(), "d", slides, "no anchors").is_err());
    }
}
