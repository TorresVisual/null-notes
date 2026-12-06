//! A one-page summary of one lecture, built only from its approved note: the
//! formulas and definitions the formula sheet already extracts, plus the
//! lecture's approved concepts.

use crate::ai::draft;
use crate::commands::notes::{
    extract_callouts, extract_formulas, render_callout_block, render_formula_sheet,
    split_frontmatter,
};

/// The cheat sheet for `lecture` (the note's text), or an error unless that note is approved.
pub fn build(title: &str, lecture: &str, concepts: &[String]) -> anyhow::Result<String> {
    anyhow::ensure!(
        draft::status_of(lecture).as_deref() == Some("approved"),
        "a cheat sheet is only built from an approved lecture note"
    );
    let body = split_frontmatter(lecture).1;
    let formulas: Vec<_> = extract_formulas(body)
        .into_iter()
        .map(|f| (title.to_string(), f.heading, f.latex))
        .collect();
    let callouts: Vec<_> = extract_callouts(body)
        .iter()
        .map(|c| {
            (
                title.to_string(),
                c.heading.clone(),
                render_callout_block(c),
            )
        })
        .collect();
    let mut out = render_formula_sheet(title, &formulas, &callouts);
    if !concepts.is_empty() {
        out.push_str("\n## Concepts\n\n");
        for name in concepts {
            out.push_str(&format!("- [[{name}]]\n"));
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    const LECTURE: &str = "---\nlecture: 3\nstatus: approved\n---\n# L3\n\n$$a^2+b^2=c^2$$\n\n> [!DEFINITION 1] Group\n> A set with an operation.\n";

    #[test]
    fn an_approved_lecture_yields_its_formulas_definitions_and_concepts() {
        let sheet = build("L3 Cheat Sheet", LECTURE, &["Group".into()]).unwrap();
        assert!(sheet.starts_with("# L3 Cheat Sheet\n"));
        assert!(sheet.contains("a^2+b^2=c^2"));
        assert!(sheet.contains("> [!DEFINITION 1] Group"));
        assert!(sheet.contains("- [[Group]]"));
        assert!(!sheet.contains("status: approved"));
    }

    #[test]
    fn a_draft_or_plain_note_is_refused() {
        for text in [LECTURE.replace("approved", "draft"), "plain\n".into()] {
            assert!(build("T", &text, &[]).is_err());
        }
    }
}
