//! Deterministic fidelity check: what a slide states exactly (numbers, code
//! identifiers, bold terms) must still be in the note section that cites it.
//! Pseudocode fences are checked for numbers only, so a reworded algorithm is
//! not a finding. Formulas are left to the model check: a PDF's text layer
//! writes `𝜑` where the note writes `\varphi`. Semantic checks are that layer.

use super::lecture::{anchor_of, split_slides};
use regex::Regex;
use std::collections::HashSet;

#[derive(Debug, PartialEq, Eq)]
pub enum Kind {
    NoSection,
    Number,
    Identifier,
    Term,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Finding {
    /// The slide, e.g. `s3`.
    pub anchor: String,
    pub kind: Kind,
    /// What is missing, as the slide wrote it; empty for `NoSection`.
    pub missing: String,
}

/// The runs of `note` that open with a slide anchor; stacked anchors share a
/// run (the same rule as `draftSections.ts`). Each run is its cited anchors
/// and its text.
pub(super) fn sections(note: &str) -> Vec<(Vec<String>, String)> {
    let mut out: Vec<(Vec<String>, String)> = Vec::new();
    let mut has_content = false;
    for line in note.lines() {
        if let Some(n) = anchor_of(line) {
            if has_content || out.is_empty() {
                out.push((Vec::new(), String::new()));
                has_content = false;
            }
            if let Some(last) = out.last_mut() {
                last.0.push(format!("s{n}"));
            }
        } else if let Some(last) = out.last_mut() {
            has_content |= !line.trim().is_empty();
            last.1.push_str(line);
            last.1.push('\n');
        }
    }
    out
}

/// Slides the student left out in the draft review: every section citing them
/// is cut, so what is missing there is missing on purpose.
pub(super) fn cut_slides(note: &str) -> Vec<String> {
    let (cut, kept): (Vec<_>, Vec<_>) = sections(note)
        .into_iter()
        .partition(|(_, text)| text.lines().any(|l| l.trim() == "<!--cut-->"));
    cut.into_iter()
        .flat_map(|(anchors, _)| anchors)
        .filter(|a| !kept.iter().any(|(anchors, _)| anchors.contains(a)))
        .collect()
}

#[allow(clippy::expect_used)]
fn re(pattern: &str) -> Regex {
    Regex::new(pattern).expect("static pattern")
}

fn numbers(text: &str) -> HashSet<String> {
    let re = re(r"\d+(?:[.,]\d+)?");
    re.find_iter(text)
        .filter(|m| {
            !text[..m.start()]
                .chars()
                .next_back()
                .is_some_and(char::is_alphanumeric)
        })
        .map(|m| m.as_str().replace(',', "."))
        .collect()
}

/// A name that is code, not prose: `snake_case`, `camelCase` or `call(`.
fn identifiers(code: &str) -> Vec<String> {
    let re = re(r"[A-Za-z_][A-Za-z0-9_]*(\()?");
    re.captures_iter(code)
        .filter_map(|c| {
            let name = c[0].trim_end_matches('(');
            let hump = name
                .as_bytes()
                .windows(2)
                .any(|w| w[0].is_ascii_lowercase() && w[1].is_ascii_uppercase());
            (c.get(1).is_some() || name.contains('_') || hump).then(|| name.to_string())
        })
        .collect()
}

struct Facts {
    numbers: Vec<String>,
    identifiers: Vec<String>,
    terms: Vec<String>,
}

fn facts(slide: &str) -> Facts {
    let mut prose = String::new();
    let mut code = String::new();
    let mut pseudo = String::new();
    let mut fence: Option<bool> = None;
    // A figure's file name is full of numbers the slide never showed.
    let slide = re(r"!\[[^\]\n]*\]\([^)\n]*\)").replace_all(slide, " ");
    for line in slide.lines() {
        match (line.trim_start().strip_prefix("```"), fence) {
            (Some(info), None) => fence = Some(matches!(info.trim(), "" | "pseudocode")),
            (Some(_), Some(_)) => fence = None,
            (None, Some(true)) => pseudo.push_str(&format!("{line}\n")),
            (None, Some(false)) => code.push_str(&format!("{line}\n")),
            (None, None) => {
                let marker = re(r"^\s*(\d+[.)]|#+)\s");
                prose.push_str(&format!("{}\n", marker.replace(line, "")));
            }
        }
    }
    let formula = re(r"(?s)\$\$.+?\$\$|\$[^$\n]+\$");
    let prose = formula.replace_all(&prose, " ");
    let inline = re(r"`([^`\n]+)`");
    let mut code_text = code.clone();
    for c in inline.captures_iter(&prose) {
        code_text.push_str(&format!("{}\n", &c[1]));
    }
    let bold = re(r"\*\*([^*\n]+)\*\*");
    Facts {
        numbers: {
            let mut all = numbers(&format!("{prose}\n{code}\n{pseudo}"))
                .into_iter()
                .collect::<Vec<_>>();
            all.sort();
            all
        },
        identifiers: identifiers(&code_text),
        terms: bold
            .captures_iter(&prose)
            .map(|c| c[1].trim().to_string())
            .collect(),
    }
}

/// Findings for every slide of `slides` (anchored Markdown) not in `flagged`,
/// checked against the sections of `note` that cite it.
pub fn check(slides: &str, note: &str, flagged: &[String]) -> Vec<Finding> {
    let sections = sections(note);
    let cut = cut_slides(note);
    let mut findings = Vec::new();
    for slide in split_slides(slides) {
        if flagged.contains(&slide.anchor) || cut.contains(&slide.anchor) {
            continue;
        }
        let text: String = sections
            .iter()
            .filter(|(anchors, _)| anchors.contains(&slide.anchor))
            .map(|(_, t)| t.as_str())
            .collect();
        if text.is_empty() && !sections.iter().any(|(a, _)| a.contains(&slide.anchor)) {
            findings.push(Finding {
                anchor: slide.anchor,
                kind: Kind::NoSection,
                missing: String::new(),
            });
            continue;
        }
        let f = facts(&slide.text);
        let have = numbers(&text);
        let lower = text.to_lowercase();
        let mut miss = |kind, missing: &String| {
            findings.push(Finding {
                anchor: slide.anchor.clone(),
                kind,
                missing: missing.clone(),
            })
        };
        let page = slide.anchor.trim_start_matches('s');
        for n in f
            .numbers
            .iter()
            .filter(|n| *n != page && !have.contains(*n))
        {
            miss(Kind::Number, n);
        }
        for i in f.identifiers.iter().filter(|i| !text.contains(i.as_str())) {
            miss(Kind::Identifier, i);
        }
        for t in f
            .terms
            .iter()
            .filter(|t| !lower.contains(&t.to_lowercase()))
        {
            miss(Kind::Term, t);
        }
    }
    findings
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kinds(f: &[Finding]) -> Vec<(&str, &Kind, &str)> {
        f.iter()
            .map(|f| (f.anchor.as_str(), &f.kind, f.missing.as_str()))
            .collect()
    }

    #[test]
    fn a_slide_no_section_cites_is_reported() {
        let slides = "<!--s1-->\nIntro\n\n<!--s2-->\nHalting\n";
        let note = "# N\n<!--s1-->\nAn intro.\n";
        assert_eq!(
            kinds(&check(slides, note, &[])),
            [("s2", &Kind::NoSection, "")]
        );
    }

    #[test]
    fn slides_the_student_cut_from_are_not_reported_as_missing() {
        let slides = "<!--s1-->\nAbout 42\n\n<!--s2-->\nAbout 7\n";
        let note = "<!--s1-->\n<!--cut-->\n\n<!--s2-->\n<!--cut-->\n\n<!--s2-->\nAbout.\n";
        assert_eq!(
            kinds(&check(slides, note, &[])),
            [("s2", &Kind::Number, "7")]
        );
    }

    #[test]
    fn flagged_slides_are_not_expected_in_the_note() {
        let slides = "<!--s1-->\n\n<!--s2-->\nText\n";
        let note = "<!--s2-->\nText\n";
        assert!(check(slides, note, &["s1".into()]).is_empty());
    }

    #[test]
    fn a_missing_number_names_its_slide() {
        let slides = "<!--s1-->\nRuns in 42 steps, 3,5 on average.\n\n<!--s2-->\nAbout 7\n";
        let note = "<!--s1-->\nRuns in 42 steps, 3.5 on average.\n\n<!--s2-->\nAbout seven\n";
        assert_eq!(
            kinds(&check(slides, note, &[])),
            [("s2", &Kind::Number, "7")]
        );
    }

    #[test]
    fn list_markers_and_numbers_inside_words_are_not_facts() {
        let slides = "<!--s1-->\n1. First\n2) Second\n## 3 Heading\nlog2 of x\n";
        let note = "<!--s1-->\nFirst, second, heading.\n";
        assert_eq!(
            kinds(&check(slides, note, &[])),
            [("s1", &Kind::Number, "3")]
        );
    }

    #[test]
    fn formulas_are_left_to_the_model_check() {
        let slides = "<!--s1-->\n$𝜑_1$ and $$E=mc^2$$\n";
        let note = "<!--s1-->\n$\\varphi_1$.\n";
        assert!(check(slides, note, &[]).is_empty());
    }

    #[test]
    fn image_paths_and_the_slide_number_are_not_facts() {
        let slides = "<!--s24-->\n24\n![](lac-02.assets/image-1796749436341-a1.png)\nAbout 7\n";
        let note = "<!--s24-->\nAbout.\n";
        assert_eq!(
            kinds(&check(slides, note, &[])),
            [("s24", &Kind::Number, "7")]
        );
    }

    #[test]
    fn identifiers_in_language_code_are_checked() {
        let slides = "<!--s1-->\n```python\nmax_len = len(xs)\nfooBar(x)\n```\nUse `dict_get`.\n";
        let note = "<!--s1-->\nCompute `max_len` with len and call fooBar.\n";
        assert_eq!(
            kinds(&check(slides, note, &[])),
            [("s1", &Kind::Identifier, "dict_get")]
        );
    }

    #[test]
    fn reworded_pseudocode_is_not_a_finding() {
        let slides = "<!--s1-->\n```pseudocode\nfor i ← 1 to n do\n  if A[i] > maxValue then\n    swap_items(A, i)\n```\n";
        let note = "<!--s1-->\nLoop over the array from 1 and remember a larger element.\n";
        assert!(check(slides, note, &[]).is_empty());
        let bare = "<!--s1-->\n```\nwhile x < 10 do foo_bar()\n```\n";
        assert_eq!(
            kinds(&check(bare, "<!--s1-->\nLoop.\n", &[])),
            [("s1", &Kind::Number, "10")]
        );
    }

    #[test]
    fn defined_terms_match_case_insensitively() {
        let slides = "<!--s1-->\nA **Turing machine** and a **Halting problem**.\n";
        let note = "<!--s1-->\nThe turing machine is a model.\n";
        assert_eq!(
            kinds(&check(slides, note, &[])),
            [("s1", &Kind::Term, "Halting problem")]
        );
    }

    #[test]
    fn stacked_anchors_share_a_section_and_a_later_anchor_opens_a_new_one() {
        let slides = "<!--s1-->\nAlpha 11\n\n<!--s2-->\nBeta 22\n\n<!--s3-->\nGamma 33\n";
        let note = "<!--s1-->\n<!--s2-->\nAlpha 11 and Beta 22.\n\n<!--s3-->\nGamma.\n";
        assert_eq!(
            kinds(&check(slides, note, &[])),
            [("s3", &Kind::Number, "33")]
        );
    }
}
