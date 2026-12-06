//! One note of definitions for a course, built from its approved concepts, each
//! entry linking back to the slides it came from.

use crate::course::Concept;

/// The glossary for `concepts`, each paired with its note body.
pub fn build(title: &str, concepts: &[(Concept, String)]) -> anyhow::Result<String> {
    anyhow::ensure!(
        !concepts.is_empty(),
        "there are no approved concepts to build a glossary from"
    );
    let mut sorted: Vec<_> = concepts.iter().collect();
    sorted.sort_by_key(|(c, _)| c.name.to_lowercase());
    let mut out = format!(
        "# {title}
"
    );
    for (concept, body) in sorted {
        let definition: Vec<_> = body
            .lines()
            .filter(|l| !l.starts_with("Needs first:"))
            .collect();
        out.push_str(&format!(
            "
## {}

{}
",
            concept.name,
            definition
                .join(
                    "
"
                )
                .trim()
        ));
        let mut links: Vec<String> = concept
            .sources
            .iter()
            .map(|s| match &s.anchor {
                Some(a) => format!("[[{}#{a}]]", s.note),
                None => format!("[[{}]]", s.note),
            })
            .collect();
        if links.is_empty() {
            links.extend(concept.lecture.iter().map(|l| format!("[[{l}]]")));
        }
        if !links.is_empty() {
            out.push_str(&format!(
                "
Sources: {}
",
                links.join(", ")
            ));
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::course::Source;

    fn concept(name: &str, lecture: Option<&str>, anchors: &[&str]) -> Concept {
        Concept {
            course_path: "/ws/Algebra".into(),
            name: name.into(),
            lecture: lecture.map(str::to_string),
            sources: anchors
                .iter()
                .map(|a| Source {
                    note: "L3".into(),
                    anchor: Some(a.to_string()),
                })
                .collect(),
            requires: Vec::new(),
        }
    }

    #[test]
    fn entries_are_alphabetical_and_link_to_their_sources() {
        let out = build(
            "Algebra Glossary",
            &[
                (concept("ring", Some("L3"), &[]), "Two operations.\n".into()),
                (
                    concept("Group", Some("L3"), &["s2", "s4"]),
                    "\nA set with an operation.\n\nNeeds first: [[Set]]\n".into(),
                ),
            ],
        )
        .unwrap();
        assert_eq!(
            out,
            "# Algebra Glossary\n\n## Group\n\nA set with an operation.\n\nSources: [[L3#s2]], [[L3#s4]]\n\n## ring\n\nTwo operations.\n\nSources: [[L3]]\n"
        );
    }

    #[test]
    fn a_course_without_approved_concepts_gets_no_glossary() {
        assert!(build("T", &[]).is_err());
    }
}
