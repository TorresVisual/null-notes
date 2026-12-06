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
    pub repeated: Vec<RepeatedMistake>,
    /// Concepts to learn first; the caller fills it from the concept notes.
    pub requires: Vec<String>,
}

/// An item the student has missed more than once; `kind` is its tag.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepeatedMistake {
    pub item: String,
    pub kind: String,
    pub misses: usize,
    pub last: String,
}

fn repeated(evidence: &[EvidenceRow]) -> Vec<RepeatedMistake> {
    let mut by_item: Vec<RepeatedMistake> = Vec::new();
    for row in evidence.iter().filter(|r| r.score < SUCCESS_SCORE) {
        match by_item.iter_mut().find(|m| m.item == row.item) {
            Some(m) => {
                m.misses += 1;
                m.last = row.t.clone();
            }
            None => by_item.push(RepeatedMistake {
                item: row.item.clone(),
                kind: row.kind.clone(),
                misses: 1,
                last: row.t.clone(),
            }),
        }
    }
    by_item.retain(|m| m.misses > 1);
    by_item.sort_by_key(|m| std::cmp::Reverse(m.misses));
    by_item
}

/// One entry per concept name, in the order given.
pub fn build(names: &[String], attempts: &[Attempt]) -> Vec<ConceptMastery> {
    names
        .iter()
        .map(|name| {
            let m = assess(&format!("Concepts/{name}.md"), attempts);
            let evidence: Vec<EvidenceRow> = m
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
                repeated: repeated(&evidence),
                name: name.clone(),
                state: m.state,
                points: m.points,
                success_days: m.success_days,
                reasons: m.reasons,
                evidence,
                requires: Vec::new(),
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

    #[test]
    fn an_item_missed_twice_is_a_repeated_mistake() {
        let attempts = [
            at("a", "exercise", 1, 0.2, "check"),
            at("b", "exercise", 2, 0.4, "check"),
            at("c", "recall", 3, 0.0, "self"),
            at("d", "exercise", 4, 0.1, "ai"),
        ];
        let mut attempts = attempts.to_vec();
        attempts[1].item = attempts[0].item.clone();
        let [m] = build(&["Halting".into()], &attempts).try_into().unwrap();
        assert_eq!(
            m.repeated,
            [RepeatedMistake {
                item: "Study/X.md#a".into(),
                kind: "exercise".into(),
                misses: 2,
                last: "2026-12-02T10:00:00Z".into(),
            }]
        );
    }

    #[test]
    fn one_miss_then_a_pass_is_not_repeated() {
        let mut attempts = [
            at("a", "exercise", 1, 0.2, "check"),
            at("b", "exercise", 2, 1.0, "check"),
        ]
        .to_vec();
        attempts[1].item = attempts[0].item.clone();
        let [m] = build(&["Halting".into()], &attempts).try_into().unwrap();
        assert!(m.repeated.is_empty());
    }
}
