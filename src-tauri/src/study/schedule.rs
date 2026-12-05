//! When each concept is next due for review. Pure: replays the attempt log
//! through the workspace scheduler, so nothing extra is stored.
//!
//! A concept's evidence attempts, oldest first, are graded by score: below
//! `SUCCESS_SCORE` is Again (back to tomorrow under SM-2, a small stability
//! under FSRS), below 0.85 Hard, below 0.95 Good, else Easy.
//!
//! Scheduler switch rule (docs/wiki/study/schedulers.md): SM-2 state carries
//! into FSRS through `from_sm2`. History is always replayed under SM-2; under
//! FSRS only the latest attempt is graded by FSRS, from that carried state.

use super::mastery::SUCCESS_SCORE;
use crate::commands::scheduler::Scheduler;
use crate::fsrs::{self, FsrsState};
use crate::sm2::{self, CardState, Grade};
use crate::study_attempts::{is_evidence, Attempt};
use chrono::NaiveDate;
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Review {
    pub name: String,
    /// `YYYY-MM-DD`.
    pub due: String,
    pub interval: i64,
}

fn grade(score: f64) -> Grade {
    if score < SUCCESS_SCORE {
        Grade::Again
    } else if score < 0.85 {
        Grade::Hard
    } else if score < 0.95 {
        Grade::Good
    } else {
        Grade::Easy
    }
}

fn date(a: &Attempt) -> Option<NaiveDate> {
    a.t.get(..10)
        .and_then(|d| NaiveDate::parse_from_str(d, "%Y-%m-%d").ok())
}

pub fn review(concept: &str, attempts: &[Attempt], scheduler: Scheduler) -> Option<Review> {
    let mut mine: Vec<(NaiveDate, &Attempt)> = attempts
        .iter()
        .filter(|a| is_evidence(a) && a.concepts.iter().any(|c| c == concept))
        .filter_map(|a| date(a).map(|d| (d, a)))
        .collect();
    mine.sort_by(|a, b| (a.0, &a.1.id).cmp(&(b.0, &b.1.id)));
    let (&(last_day, last), earlier) = mine.split_last()?;

    let mut card = CardState::default();
    let mut prev_day = None;
    for &(day, a) in earlier {
        let s = sm2::next_state(card, grade(a.result.score), day);
        card = CardState {
            ease: s.ease,
            interval: s.interval,
            reps: s.reps,
        };
        prev_day = Some(day);
    }
    let g = grade(last.result.score);
    let (interval, due) = match scheduler {
        Scheduler::Sm2 => {
            let s = sm2::next_state(card, g, last_day);
            (s.interval, s.due)
        }
        Scheduler::Fsrs { retention } => {
            let state = prev_day.map(|_| fsrs::from_sm2(card.ease, card.interval));
            let elapsed = prev_day.map_or(0, |p| (last_day - p).num_days());
            let (_, s): (FsrsState, _) = fsrs::next_state(state, elapsed, g, retention, last_day);
            (s.interval, s.due)
        }
    };
    Some(Review {
        name: concept.into(),
        due: due.to_string(),
        interval,
    })
}

/// Concepts with evidence whose review is due on or before `today`, most overdue first.
pub fn due(
    names: &[String],
    attempts: &[Attempt],
    scheduler: Scheduler,
    today: NaiveDate,
) -> Vec<Review> {
    let mut out: Vec<Review> = names
        .iter()
        .filter_map(|n| review(n, attempts, scheduler))
        .filter(|r| r.due <= today.to_string())
        .collect();
    out.sort_by(|a, b| a.due.cmp(&b.due).then_with(|| a.name.cmp(&b.name)));
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::study_attempts::{AttemptResult, SCHEMA_VERSION};

    const C: &str = "Concepts/Halting.md";

    fn at(id: &str, day: u32, score: f64) -> Attempt {
        Attempt {
            v: SCHEMA_VERSION,
            id: id.into(),
            t: format!("2026-12-{day:02}T10:00:00Z"),
            kind: "exercise".into(),
            item: "x".into(),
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

    const FSRS: Scheduler = Scheduler::Fsrs { retention: 0.9 };

    #[test]
    fn test_failed_attempt_reschedules_sooner_under_both_schedulers() {
        for s in [Scheduler::Sm2, FSRS] {
            let passes = [at("a", 1, 1.0), at("b", 2, 1.0), at("c", 8, 1.0)];
            let fail = [at("a", 1, 1.0), at("b", 2, 1.0), at("c", 8, 0.2)];
            let good = review(C, &passes, s).unwrap();
            let bad = review(C, &fail, s).unwrap();
            assert!(bad.interval < good.interval, "{s:?}");
            assert!(bad.due < good.due, "{s:?}");
        }
    }

    #[test]
    fn test_sm2_failure_is_due_next_day() {
        let r = review(C, &[at("a", 1, 0.0)], Scheduler::Sm2).unwrap();
        assert_eq!((r.interval, r.due), (1, "2026-12-02".into()));
    }

    #[test]
    fn test_switch_carries_sm2_history_into_fsrs() {
        let h = [at("a", 1, 0.9), at("b", 2, 0.9), at("c", 8, 0.9)];
        let sm2 = review(C, &h, Scheduler::Sm2).unwrap();
        let fsrs = review(C, &h, FSRS).unwrap();
        assert_eq!(sm2.interval, 15);
        assert!(fsrs.interval > 1);
        let again = review(C, &h, FSRS).unwrap();
        assert_eq!(fsrs, again);
    }

    #[test]
    fn test_no_evidence_means_no_review() {
        let mut a = at("a", 1, 1.0);
        a.result.by = "ai".into();
        assert_eq!(review(C, &[a], Scheduler::Sm2), None);
        assert_eq!(review("Concepts/Other.md", &[at("a", 1, 1.0)], FSRS), None);
    }

    #[test]
    fn test_due_lists_only_overdue_oldest_first() {
        let names = vec![C.to_string()];
        let h = [at("a", 1, 0.0)];
        let today = |d| NaiveDate::from_ymd_opt(2026, 12, d).unwrap();
        assert_eq!(due(&names, &h, Scheduler::Sm2, today(1)).len(), 0);
        assert_eq!(due(&names, &h, Scheduler::Sm2, today(2)).len(), 1);
    }
}
