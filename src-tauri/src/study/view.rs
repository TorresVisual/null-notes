//! What the mastery view shows: each concept's state beside the attempts that
//! produced it, every score with the points it earned.

use super::mastery::{assess, weight, State, SUCCESS_SCORE};
use crate::study_attempts::Attempt;
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvidenceRow {
    pub id: String,
    pub t: String,
    pub kind: String,
    /// Course-relative `Study/File.md#id`, so the row can open its item.
    pub item: String,
    pub score: f64,
    pub by: String,
    /// Points earned: the kind's weight for a success, 0 for a miss.
    pub points: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConceptMastery {
    pub name: String,
    pub state: State,
    pub points: u32,
    pub success_days: usize,
    pub reasons: Vec<String>,
    pub evidence: Vec<EvidenceRow>,
}

/// One entry per concept name, in the order given.
pub fn build(names: &[String], attempts: &[Attempt]) -> Vec<ConceptMastery> {
    names
        .iter()
        .map(|name| {
            let m = assess(&format!("Concepts/{name}.md"), attempts);
            let evidence = m
                .evidence
                .iter()
                .filter_map(|id| attempts.iter().find(|a| &a.id == id))
                .map(|a| EvidenceRow {
                    id: a.id.clone(),
                    t: a.t.clone(),
                    kind: a.kind.clone(),
                    item: a.item.clone(),
                    score: a.result.score,
                    by: a.result.by.clone(),
                    points: if a.result.score >= SUCCESS_SCORE {
                        weight(&a.kind)
                    } else {
                        0
                    },
                })
                .collect();
            ConceptMastery {
                name: name.clone(),
                state: m.state,
                points: m.points,
                success_days: m.success_days,
                reasons: m.reasons,
                evidence,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::study_attempts::{AttemptResult, SCHEMA_VERSION};

    fn at(id: &str, kind: &str, day: u32, score: f64, by: &str) -> Attempt {
        Attempt {
            v: SCHEMA_VERSION,
            id: id.into(),
            t: format!("2026-12-{day:02}T10:00:00Z"),
            kind: kind.into(),
            item: format!("Study/X.md#{id}"),
            item_version: None,
            concepts: vec!["Concepts/Halting.md".into()],
            answer: String::new(),
            result: AttemptResult {
                score,
                by: by.into(),
                note: None,
            },
            hints_used: 0,
            supersedes: None,
        }
    }

    #[test]
    fn state_comes_with_the_rows_that_earned_it() {
        let attempts = [
            at("a", "exercise", 1, 1.0, "check"),
            at("b", "exercise", 2, 0.2, "check"),
            at("c", "recall", 3, 1.0, "ai"),
        ];
        let [m] = build(&["Halting".into()], &attempts).try_into().unwrap();
        assert_eq!(m.state, State::Developing);
        let ids: Vec<_> = m.evidence.iter().map(|e| e.id.as_str()).collect();
        assert_eq!(ids, ["a", "b"]);
        assert_eq!(
            m.evidence.iter().map(|e| e.points).sum::<u32>(),
            m.points,
            "the rows add up to the points"
        );
        assert_eq!(m.evidence[1].points, 0);
    }

    #[test]
    fn a_concept_without_attempts_is_unfamiliar_and_explained() {
        let [m] = build(&["Halting".into()], &[]).try_into().unwrap();
        assert_eq!(m.state, State::Unfamiliar);
        assert!(m.evidence.is_empty());
        assert!(!m.reasons.is_empty());
    }
}
