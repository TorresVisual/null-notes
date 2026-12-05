//! Accuracy gate for image to Mermaid (docs/wiki/testing/diagram-eval.md): a
//! figure with its expected nodes and edges, the redraw's nodes and edges read
//! back out of the Mermaid source, and a score from how well they match. The
//! runner (`tests/diagram_eval.rs`) calls the real model and is never in CI.

use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Deserialize)]
pub struct Expected {
    pub nodes: Vec<String>,
    /// Pairs of node labels, from then to. Edge labels are not scored.
    pub edges: Vec<(String, String)>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Baseline {
    /// Points a case's accuracy may fall below its baseline before it fails.
    pub tolerance: u32,
    pub cases: BTreeMap<String, u32>,
}

fn norm(label: &str) -> String {
    label
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

/// A node as written in an edge chain: `A`, `A[Label]`, `A{"Label?"}`.
fn node(segment: &str) -> (String, Option<String>) {
    let s = segment.trim();
    let id: String = s
        .chars()
        .take_while(|c| c.is_alphanumeric() || *c == '_')
        .collect();
    let label = s[id.len()..].trim_matches(|c: char| "([{<>)]}\" ".contains(c));
    (id, (!label.is_empty()).then(|| norm(label)))
}

/// The scored items of a Mermaid flowchart: `n:<label>` per node and
/// `e:<from>><to>` per edge, by label. Not a Mermaid parser: it reads node
/// shapes and the arrow kinds a redraw uses, which is what the eval compares.
#[allow(clippy::expect_used)]
fn items(mermaid: &str) -> BTreeSet<String> {
    let arrow =
        Regex::new(r"\s*(?:--\s[^>]*?\s-->|<?-->|<?---|-\.->|==>|--[ox])\s*(?:\|[^|]*\|\s*)?")
            .expect("static pattern");
    let mut labels: BTreeMap<String, String> = BTreeMap::new();
    let mut edges = Vec::new();
    for line in mermaid.lines().skip(1) {
        let line = line.trim();
        let skip = [
            "%%",
            "subgraph",
            "end",
            "classDef",
            "class ",
            "style",
            "direction",
        ];
        if line.is_empty() || skip.iter().any(|p| line.starts_with(p)) {
            continue;
        }
        let chain: Vec<_> = arrow.split(line).map(node).collect();
        for (id, label) in &chain {
            if id.is_empty() {
                continue;
            }
            let entry = labels.entry(id.clone()).or_insert_with(|| norm(id));
            if let Some(l) = label {
                *entry = l.clone();
            }
        }
        edges.extend(chain.windows(2).map(|w| (w[0].0.clone(), w[1].0.clone())));
    }
    let name = |id: &String| labels.get(id).cloned().unwrap_or_else(|| norm(id));
    let mut out: BTreeSet<String> = labels.values().map(|l| format!("n:{l}")).collect();
    out.extend(
        edges
            .iter()
            .filter(|(a, b)| !a.is_empty() && !b.is_empty())
            .map(|(a, b)| format!("e:{}>{}", name(a), name(b))),
    );
    out
}

/// 0 to 100: the F1 of the redraw's nodes and edges against the expected ones,
/// so a missing item and an invented one cost the same.
pub fn score(mermaid: &str, expected: &Expected) -> u32 {
    let want: BTreeSet<String> = expected
        .nodes
        .iter()
        .map(|n| format!("n:{}", norm(n)))
        .chain(
            expected
                .edges
                .iter()
                .map(|(a, b)| format!("e:{}>{}", norm(a), norm(b))),
        )
        .collect();
    let got = items(mermaid);
    if want.is_empty() && got.is_empty() {
        return 100;
    }
    let hit = want.intersection(&got).count();
    (200.0 * hit as f64 / (want.len() + got.len()) as f64).round() as u32
}

/// One line per case that fell more than the tolerance below its baseline. A
/// case with no baseline is reported, so a new case is recorded on purpose.
pub fn regressions(baseline: &Baseline, run: &BTreeMap<String, u32>) -> Vec<String> {
    let mut out = Vec::new();
    for (name, now) in run {
        match baseline.cases.get(name) {
            None => out.push(format!("{name}: no baseline recorded")),
            Some(base) if *now + baseline.tolerance < *base => out.push(format!(
                "{name}: accuracy {base} -> {now} (tolerance {})",
                baseline.tolerance
            )),
            Some(_) => {}
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn expected() -> Expected {
        Expected {
            nodes: vec!["Start".into(), "Valid?".into(), "Done".into()],
            edges: vec![
                ("Start".into(), "Valid?".into()),
                ("Valid?".into(), "Done".into()),
            ],
        }
    }

    #[test]
    fn an_exact_redraw_scores_100_whatever_the_ids_and_shapes() {
        let m = "flowchart TD\n  s([Start]) --> v{\"Valid?\"}\n  v -->|yes| d[done]\n";
        assert_eq!(score(m, &expected()), 100);
    }

    #[test]
    fn a_missing_and_an_invented_item_both_lower_the_score() {
        let missing = "flowchart TD\n  A[Start] --> B{Valid?}\n";
        let invented =
            "flowchart TD\n  A[Start] --> B{Valid?}\n  B --> C[Done]\n  B --> D[Retry]\n";
        assert_eq!(score(missing, &expected()), 75);
        assert_eq!(score(invented, &expected()), 83);
        assert_eq!(score("flowchart TD\n  X --> Y\n", &expected()), 0);
    }

    #[test]
    fn a_reversed_edge_is_wrong() {
        let m = "flowchart TD\n  A[Start] --> B{Valid?}\n  C[Done] --> B\n";
        assert!(score(m, &expected()) < 100);
    }

    #[test]
    fn chains_and_arrow_kinds_are_read() {
        let m = "graph LR\n  A[Start] -.-> B{Valid?} ==> C[Done]\n";
        assert_eq!(score(m, &expected()), 100);
    }

    #[test]
    fn an_edge_label_inside_the_arrow_is_not_a_node() {
        let m = "flowchart TD
  A[Start] -- yes --> B{Valid?}
  B -- no --> C[Done]
";
        assert_eq!(score(m, &expected()), 100);
    }

    #[test]
    fn only_a_fall_beyond_the_tolerance_fails() {
        let base = Baseline {
            tolerance: 10,
            cases: [("a".to_string(), 90)].into(),
        };
        let run = |n| -> BTreeMap<String, u32> { [("a".to_string(), n)].into() };
        assert!(regressions(&base, &run(80)).is_empty());
        assert_eq!(regressions(&base, &run(79)).len(), 1);
        assert_eq!(
            regressions(&Baseline::default(), &run(0)),
            ["a: no baseline recorded"]
        );
    }
}
