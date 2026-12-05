//! Which item to practise a concept with next. Pure: the concept's mastery
//! state sets the target difficulty (Unfamiliar and Learning easy, Developing
//! medium, Strong and Mastered hard), so difficulty rises as successes
//! accumulate. An item attempted within the concept's last `WINDOW` attempts
//! is never offered again; `None` means nothing fresh is left, which is the
//! moment to generate a variant.

use super::mastery::{assess, State};
use crate::study_attempts::Attempt;

pub const WINDOW: usize = 5;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Candidate {
    /// As logged in `Attempt::item`, e.g. `Study/Halting.md#q1`.
    pub item: String,
    /// `easy`, `medium` or `hard`; ungraded counts as medium.
    pub difficulty: Option<String>,
}

fn rank(difficulty: Option<&str>) -> i32 {
    match difficulty {
        Some("easy") => 0,
        Some("hard") => 2,
        _ => 1,
    }
}

fn target(state: State) -> i32 {
    match state {
        State::Unfamiliar | State::Learning => 0,
        State::Developing => 1,
        State::Strong | State::Mastered => 2,
    }
}

/// `concept` is the concept's path as logged in `Attempt::concepts`;
/// `candidates` are the practicable items for it.
pub fn next<'a>(
    concept: &str,
    candidates: &'a [Candidate],
    attempts: &[Attempt],
) -> Option<&'a Candidate> {
    let mut mine: Vec<&Attempt> = attempts
        .iter()
        .filter(|a| a.concepts.iter().any(|c| c == concept))
        .collect();
    mine.sort_by(|a, b| (&a.t, &a.id).cmp(&(&b.t, &b.id)));
    let recent: Vec<&str> = mine
        .iter()
        .rev()
        .take(WINDOW)
        .map(|a| a.item.as_str())
        .collect();
    let goal = target(assess(concept, attempts).state);
    candidates
        .iter()
        .filter(|c| !recent.contains(&c.item.as_str()))
        .min_by_key(|c| {
            let seen = mine.iter().any(|a| a.item == c.item);
            (
                (rank(c.difficulty.as_deref()) - goal).abs(),
                seen,
                c.item.clone(),
            )
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::study_attempts::{AttemptResult, SCHEMA_VERSION};

    const C: &str = "Concepts/Halting.md";

    fn at(id: &str, day: u32, item: &str, score: f64) -> Attempt {
        Attempt {
            v: SCHEMA_VERSION,
            id: id.into(),
            t: format!("2026-12-{day:02}T10:00:00Z"),
            kind: "exercise".into(),
            item: item.into(),
            item_version: None,
            concepts: vec![C.into()],
            answer: String::new(),
            result: AttemptResult {
                score,
                by: "check".into(),
                note: None,
            },
            hints_used: 0,
            supersedes: None,
        }
    }

    fn cand(item: &str, difficulty: &str) -> Candidate {
        Candidate {
            item: item.into(),
            difficulty: Some(difficulty.into()),
        }
    }

    fn pool() -> Vec<Candidate> {
        vec![
            cand("Study/a.md#q1", "easy"),
            cand("Study/b.md#q1", "medium"),
            cand("Study/c.md#q1", "hard"),
        ]
    }

    #[test]
    fn a_new_concept_starts_easy() {
        assert_eq!(next(C, &pool(), &[]).unwrap().item, "Study/a.md#q1");
    }

    #[test]
    fn difficulty_rises_after_success() {
        let more = [
            cand("Study/a.md#q1", "easy"),
            cand("Study/a2.md#q1", "easy"),
            cand("Study/b.md#q1", "medium"),
            cand("Study/c.md#q1", "hard"),
        ];
        let mut win = at("1", 1, "Study/a.md#q1", 1.0);
        win.kind = "flashcard".into();
        let mut win2 = at("2", 2, "Study/a2.md#q1", 1.0);
        win2.kind = "flashcard".into();
        let developing = [win, win2];
        assert_eq!(assess(C, &developing).state, State::Developing);
        assert_eq!(next(C, &more, &developing).unwrap().item, "Study/b.md#q1");

        let strong: Vec<Attempt> = (1..=6)
            .map(|d| at(&d.to_string(), d, &format!("Study/old{d}.md#q1"), 1.0))
            .collect();
        assert!(assess(C, &strong).state >= State::Strong);
        assert_eq!(next(C, &more, &strong).unwrap().item, "Study/c.md#q1");
    }

    #[test]
    fn an_item_in_the_window_is_not_repeated() {
        let attempts = [at("1", 1, "Study/a.md#q1", 0.0)];
        assert_eq!(next(C, &pool(), &attempts).unwrap().item, "Study/b.md#q1");
    }

    #[test]
    fn an_item_leaves_the_window_after_enough_other_attempts() {
        let mut attempts = vec![at("0", 1, "Study/a.md#q1", 0.0)];
        for d in 2..=(WINDOW as u32 + 1) {
            attempts.push(at(&d.to_string(), d, "Study/x.md#q1", 0.0));
        }
        assert_eq!(next(C, &pool(), &attempts).unwrap().item, "Study/a.md#q1");
    }

    #[test]
    fn nothing_fresh_means_none() {
        let attempts = [
            at("1", 1, "Study/a.md#q1", 0.0),
            at("2", 2, "Study/b.md#q1", 0.0),
            at("3", 3, "Study/c.md#q1", 0.0),
        ];
        assert_eq!(next(C, &pool(), &attempts), None);
    }

    #[test]
    fn other_concepts_attempts_do_not_block() {
        let mut other = at("1", 1, "Study/a.md#q1", 1.0);
        other.concepts = vec!["Concepts/Sorting.md".into()];
        assert_eq!(next(C, &pool(), &[other]).unwrap().item, "Study/a.md#q1");
    }
}
