//! Concept mastery from evidence, by rules anyone can read. Pure: it takes
//! attempts and returns a state with the evidence behind it; no I/O, no AI.
//!
//! An attempt counts only if `is_evidence` accepts it (the student's own grade
//! or a deterministic check, never an AI critique). It is a *success* when its
//! score is at least `SUCCESS_SCORE`. Only the first success on a question
//! counts, plus the first one on it in an exam; later ones earn no points and no
//! success day. A counted success earns the weight of its kind:
//!
//! | kind                      | weight |
//! |---------------------------|--------|
//! | `exam`                    | 3      |
//! | `exercise`, `coding`      | 3      |
//! | `predict`                 | 2      |
//! | `recall`, `flashcard`     | 1      |
//! | anything else             | 1      |
//!
//! Exercises, coding and exams are the *demonstrating* kinds: they show
//! understanding on unfamiliar ground, which recall and cards do not.
//!
//! | state      | needs                                                              |
//! |------------|--------------------------------------------------------------------|
//! | Unfamiliar | no evidence attempt                                                |
//! | Learning   | at least one evidence attempt                                      |
//! | Developing | weighted successes >= 2                                            |
//! | Strong     | >= 6, successes on >= 2 days, a demonstrating-kind success or a   |
//! |            | non-flashcard success, and the latest attempt is a success         |
//! | Mastered   | >= 12, demonstrating-kind successes on >= 2 days, latest a success |
//!
//! Flashcards alone cap at Developing (brief section 6). A single day never
//! reaches Strong: lasting understanding needs separate days (brief section 7).

use crate::study_attempts::{is_evidence, Attempt};
use serde::Serialize;
use std::collections::{BTreeSet, HashSet};

pub const SUCCESS_SCORE: f64 = 0.7;
pub const DEVELOPING_POINTS: u32 = 2;
pub const STRONG_POINTS: u32 = 6;
pub const MASTERED_POINTS: u32 = 12;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
pub enum State {
    Unfamiliar,
    Learning,
    Developing,
    Strong,
    Mastered,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Mastery {
    pub state: State,
    pub points: u32,
    pub success_days: usize,
    /// Ids of the attempts that counted, oldest first.
    pub evidence: Vec<String>,
    /// Ids of the successes that earned points and a success day.
    pub scored: Vec<String>,
    pub reasons: Vec<String>,
}

pub fn weight(kind: &str) -> u32 {
    match kind {
        "exam" | "exercise" | "coding" => 3,
        "predict" => 2,
        _ => 1,
    }
}

fn demonstrates(kind: &str) -> bool {
    matches!(kind, "exam" | "exercise" | "coding")
}

fn day(a: &Attempt) -> &str {
    a.t.get(..10).unwrap_or(&a.t)
}

/// `concept` is the concept's path as logged in `Attempt::concepts`.
pub fn assess(concept: &str, attempts: &[Attempt]) -> Mastery {
    let mut counted: Vec<&Attempt> = attempts
        .iter()
        .filter(|a| is_evidence(a) && a.concepts.iter().any(|c| c == concept))
        .collect();
    counted.sort_by(|a, b| (&a.t, &a.id).cmp(&(&b.t, &b.id)));

    let wins: Vec<&Attempt> = counted
        .iter()
        .copied()
        .filter(|a| a.result.score >= SUCCESS_SCORE)
        .collect();
    // A question counts the first time it is got right, and once more the
    // first time in an exam: repeating it shows memory of that question only.
    let mut met = HashSet::new();
    let fresh: Vec<&Attempt> = wins
        .iter()
        .copied()
        .filter(|a| met.insert((a.item.as_str(), a.kind == "exam")))
        .collect();
    let points: u32 = fresh.iter().map(|a| weight(&a.kind)).sum();
    let days: BTreeSet<&str> = fresh.iter().map(|a| day(a)).collect();
    let demo_days: BTreeSet<&str> = fresh
        .iter()
        .filter(|a| demonstrates(&a.kind))
        .map(|a| day(a))
        .collect();
    let beyond_cards = fresh.iter().any(|a| a.kind != "flashcard");
    let latest_won = counted
        .last()
        .is_some_and(|a| a.result.score >= SUCCESS_SCORE);

    let mut reasons = vec![format!(
        "{} evidence attempts, {} first-time successes worth {} points on {} days",
        counted.len(),
        fresh.len(),
        points,
        days.len()
    )];
    let state = if counted.is_empty() {
        reasons = vec!["no evidence yet".into()];
        State::Unfamiliar
    } else if points < DEVELOPING_POINTS {
        State::Learning
    } else if points < STRONG_POINTS {
        State::Developing
    } else if days.len() < 2 {
        reasons.push("all successes on one day: needs a second day for Strong".into());
        State::Developing
    } else if !beyond_cards {
        reasons.push("flashcards alone cap at Developing".into());
        State::Developing
    } else if !latest_won {
        reasons.push("the latest attempt failed: revisit to hold Strong".into());
        State::Developing
    } else if points >= MASTERED_POINTS && demo_days.len() >= 2 {
        State::Mastered
    } else {
        if points >= MASTERED_POINTS {
            reasons.push("Mastered needs exercise, coding or exam successes on 2 days".into());
        }
        State::Strong
    };

    Mastery {
        state,
        points,
        success_days: days.len(),
        evidence: counted.iter().map(|a| a.id.clone()).collect(),
        scored: fresh.iter().map(|a| a.id.clone()).collect(),
        reasons,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::study_attempts::{AttemptResult, SCHEMA_VERSION};

    const C: &str = "Concepts/Halting.md";

    fn at(n: usize, kind: &str, t: &str, score: f64, by: &str) -> Attempt {
        Attempt {
            v: SCHEMA_VERSION,
            id: format!("a{n}"),
            t: t.into(),
            kind: kind.into(),
            item: format!("i{n}"),
            item_version: None,
            concepts: vec![C.into()],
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

    fn day_n(d: usize) -> String {
        format!("2026-12-{:02}T10:00:00Z", d + 1)
    }

    struct Rng(u64);
    impl Rng {
        fn next(&mut self) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            self.0
        }
        fn below(&mut self, n: u64) -> u64 {
            self.next() % n
        }
    }

    fn random_attempts(rng: &mut Rng, kinds: &[&str], days: u64) -> Vec<Attempt> {
        (0..rng.below(40) as usize)
            .map(|n| {
                let kind = kinds[rng.below(kinds.len() as u64) as usize];
                let by = ["self", "check", "ai"][rng.below(3) as usize];
                let score = rng.below(11) as f64 / 10.0;
                at(n, kind, &day_n(rng.below(days) as usize), score, by)
            })
            .collect()
    }

    #[test]
    fn no_evidence_is_unfamiliar() {
        let m = assess(C, &[]);
        assert_eq!(m.state, State::Unfamiliar);
        assert!(!m.reasons.is_empty());
    }

    #[test]
    fn one_attempt_is_learning_even_when_wrong() {
        let m = assess(C, &[at(0, "exercise", &day_n(0), 0.0, "check")]);
        assert_eq!(m.state, State::Learning);
    }

    #[test]
    fn many_flashcards_over_many_days_stay_developing() {
        let cards: Vec<_> = (0..50)
            .map(|n| at(n, "flashcard", &day_n(n % 10), 1.0, "self"))
            .collect();
        let m = assess(C, &cards);
        assert_eq!(m.state, State::Developing);
        assert!(m.reasons.iter().any(|r| r.contains("flashcards alone")));
    }

    #[test]
    fn one_day_of_exercises_never_reaches_strong() {
        let work: Vec<_> = (0..20)
            .map(|n| at(n, "exercise", &day_n(0), 1.0, "check"))
            .collect();
        assert_eq!(assess(C, &work).state, State::Developing);
    }

    #[test]
    fn exercises_on_two_days_are_strong() {
        let work = [
            at(0, "exercise", &day_n(0), 1.0, "check"),
            at(1, "exercise", &day_n(1), 0.9, "check"),
        ];
        assert_eq!(assess(C, &work).state, State::Strong);
    }

    #[test]
    fn exam_and_exercise_successes_over_days_master_it() {
        let work = [
            at(0, "exercise", &day_n(0), 1.0, "check"),
            at(1, "exam", &day_n(1), 1.0, "self"),
            at(2, "coding", &day_n(2), 1.0, "check"),
            at(3, "exercise", &day_n(3), 1.0, "check"),
        ];
        assert_eq!(assess(C, &work).state, State::Mastered);
    }

    #[test]
    fn a_failure_after_success_drops_below_strong() {
        let work = [
            at(0, "exercise", &day_n(0), 1.0, "check"),
            at(1, "exercise", &day_n(1), 1.0, "check"),
            at(2, "exam", &day_n(2), 0.2, "self"),
        ];
        assert_eq!(assess(C, &work).state, State::Developing);
    }

    #[test]
    fn repeating_one_question_counts_once_in_practice_and_once_in_an_exam() {
        let same = |n, kind, d, score| {
            let mut a = at(n, kind, &day_n(d), score, "self");
            a.item = "Study/a.md#q1".into();
            a
        };
        let mut work: Vec<_> = (0..4).map(|n| same(n, "exercise", n % 2, 1.0)).collect();
        let m = assess(C, &work);
        assert_eq!(
            (m.points, m.success_days, m.state),
            (3, 1, State::Developing)
        );
        assert_eq!(m.scored, ["a0"]);

        work.push(same(4, "exam", 2, 1.0));
        work.push(same(5, "exam", 3, 1.0));
        let m = assess(C, &work);
        assert_eq!((m.points, m.success_days, m.state), (6, 2, State::Strong));

        work.push(same(6, "exercise", 4, 0.0));
        assert_eq!(assess(C, &work).state, State::Developing);
    }

    #[test]
    fn heavier_kinds_outweigh_cards() {
        assert!(weight("exercise") > weight("flashcard"));
        assert!(weight("exam") > weight("recall"));
        assert!(weight("coding") > weight("flashcard"));
    }

    #[test]
    fn ai_graded_and_other_concept_attempts_are_ignored() {
        let mut other = at(1, "exercise", &day_n(0), 1.0, "check");
        other.concepts = vec!["Concepts/Other.md".into()];
        let work = [at(0, "exercise", &day_n(0), 1.0, "ai"), other];
        assert_eq!(assess(C, &work).state, State::Unfamiliar);
    }

    #[test]
    fn evidence_lists_exactly_the_counted_attempts() {
        let work = [
            at(1, "exercise", &day_n(1), 1.0, "check"),
            at(0, "recall", &day_n(0), 0.0, "self"),
            at(2, "recall", &day_n(2), 1.0, "ai"),
        ];
        assert_eq!(assess(C, &work).evidence, ["a0", "a1"]);
    }

    #[test]
    fn property_flashcard_only_never_exceeds_developing() {
        let mut rng = Rng(0x9E37_79B9_7F4A_7C15);
        for _ in 0..500 {
            let a = random_attempts(&mut rng, &["flashcard"], 12);
            assert!(assess(C, &a).state <= State::Developing, "{a:?}");
        }
    }

    #[test]
    fn property_single_day_never_reaches_strong() {
        let mut rng = Rng(0xD1B5_4A32_D192_ED03);
        for _ in 0..500 {
            let a = random_attempts(&mut rng, &["exam", "exercise", "coding", "recall"], 1);
            assert!(assess(C, &a).state <= State::Developing, "{a:?}");
        }
    }

    #[test]
    fn property_order_does_not_matter_and_ai_never_counts() {
        let mut rng = Rng(0x2545_F491_4F6C_DD1D);
        for _ in 0..300 {
            let a = random_attempts(&mut rng, &["exam", "exercise", "recall", "flashcard"], 6);
            let mut shuffled = a.clone();
            shuffled.reverse();
            assert_eq!(assess(C, &a), assess(C, &shuffled));
            let without_ai: Vec<_> = a.iter().filter(|x| x.result.by != "ai").cloned().collect();
            assert_eq!(assess(C, &a), assess(C, &without_ai));
        }
    }

    #[test]
    fn property_every_state_is_explained_by_listed_evidence() {
        let mut rng = Rng(0x1234_5678_9ABC_DEF1);
        for _ in 0..300 {
            let a = random_attempts(&mut rng, &["exam", "exercise", "recall", "flashcard"], 6);
            let m = assess(C, &a);
            assert!(!m.reasons.is_empty());
            assert_eq!(m.state == State::Unfamiliar, m.evidence.is_empty());
            let recomputed: u32 = a
                .iter()
                .filter(|x| m.scored.contains(&x.id) && x.result.score >= SUCCESS_SCORE)
                .map(|x| weight(&x.kind))
                .sum();
            assert_eq!(recomputed, m.points);
        }
    }

    #[test]
    fn module_has_no_io_or_ai_imports() {
        let src = include_str!("mastery.rs");
        let code = src.split("#[cfg(test)]").next().unwrap_or_default();
        for banned in [
            "tokio",
            "std::fs",
            "std::net",
            "crate::ai",
            "crate::db",
            "reqwest",
        ] {
            assert!(!code.contains(banned), "mastery.rs mentions {banned}");
        }
    }
}
