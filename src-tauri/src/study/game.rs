//! The engagement layer: XP, a level, a streak and daily quests, all computed
//! from the attempt log by the mastery rules. Nothing is stored.
//!
//! - XP: each item's first success on evidence earns its kind's weight;
//!   repeating an item earns nothing. Every gain names its attempt.
//! - Level: 1 + the number of Mastered concepts. XP never raises it, so
//!   flashcards alone cannot pass the mastery cap.
//! - Streak: days with an evidence success. A missed day pauses it, never
//!   resets it.
//! - Quests: the top of the recommendation queue.
//! - Boss fights: one per lecture, unlocked once every one of its concepts is
//!   at least Developing. The fight is an exam, so its grades are evidence.

use super::mastery::{weight, State, SUCCESS_SCORE};
use super::queue::{recommend, Recommendation};
use super::view::build as build_view;
use crate::study_attempts::{is_evidence, Attempt};
use chrono::NaiveDate;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashSet};

pub const QUESTS_PER_DAY: usize = 3;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct XpGain {
    pub attempt: String,
    pub t: String,
    pub kind: String,
    pub item: String,
    pub xp: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Boss {
    pub lecture: String,
    /// 1 + the lecture's Mastered concepts.
    pub level: u32,
    pub unlocked: bool,
    /// Concepts still below Developing.
    pub waiting: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub xp: u32,
    pub level: u32,
    pub streak_days: usize,
    pub gains: Vec<XpGain>,
    pub quests: Vec<Recommendation>,
    pub bosses: Vec<Boss>,
}

fn successes(attempts: &[Attempt]) -> Vec<&Attempt> {
    let mut wins: Vec<&Attempt> = attempts
        .iter()
        .filter(|a| is_evidence(a) && a.result.score >= SUCCESS_SCORE)
        .collect();
    wins.sort_by(|a, b| (&a.t, &a.id).cmp(&(&b.t, &b.id)));
    wins
}

pub fn xp_gains(attempts: &[Attempt]) -> Vec<XpGain> {
    let mut seen = HashSet::new();
    successes(attempts)
        .into_iter()
        .filter(|a| seen.insert(a.item.as_str()))
        .map(|a| XpGain {
            attempt: a.id.clone(),
            t: a.t.clone(),
            kind: a.kind.clone(),
            item: a.item.clone(),
            xp: weight(&a.kind),
        })
        .collect()
}

/// `homes` pairs each approved concept with the lecture it belongs to.
pub fn bosses(homes: &[(String, String)], attempts: &[Attempt]) -> Vec<Boss> {
    let names: Vec<String> = homes.iter().map(|(_, c)| c.clone()).collect();
    let states: BTreeMap<String, State> = build_view(&names, attempts)
        .into_iter()
        .map(|c| (c.name, c.state))
        .collect();
    let mut by_lecture: BTreeMap<&str, (u32, Vec<String>)> = BTreeMap::new();
    for (lecture, concept) in homes {
        let state = states.get(concept).copied();
        let (mastered, waiting) = by_lecture.entry(lecture).or_default();
        *mastered += u32::from(state == Some(State::Mastered));
        if state.is_none_or(|s| s < State::Developing) {
            waiting.push(concept.clone());
        }
    }
    by_lecture
        .into_iter()
        .map(|(lecture, (mastered, waiting))| Boss {
            lecture: lecture.to_string(),
            level: 1 + mastered,
            unlocked: waiting.is_empty(),
            waiting,
        })
        .collect()
}

pub fn build(
    names: &[String],
    homes: &[(String, String)],
    attempts: &[Attempt],
    today: NaiveDate,
    exam: Option<NaiveDate>,
) -> Game {
    let gains = xp_gains(attempts);
    let mastered = build_view(names, attempts)
        .iter()
        .filter(|c| c.state == State::Mastered)
        .count();
    let days: BTreeSet<&str> = successes(attempts)
        .iter()
        .map(|a| a.t.get(..10).unwrap_or(&a.t))
        .collect();
    let mut quests = recommend(names, attempts, today, exam);
    quests.truncate(QUESTS_PER_DAY);
    Game {
        xp: gains.iter().map(|g| g.xp).sum(),
        level: 1 + mastered as u32,
        streak_days: days.len(),
        gains,
        quests,
        bosses: bosses(homes, attempts),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::study_attempts::{AttemptResult, SCHEMA_VERSION};

    const C: &str = "Concepts/Halting.md";
    const NAME: &str = "Halting";

    fn at(id: &str, kind: &str, item: &str, day: usize, score: f64, by: &str) -> Attempt {
        Attempt {
            v: SCHEMA_VERSION,
            id: id.into(),
            t: format!("2026-12-{:02}T10:00:00Z", day + 1),
            kind: kind.into(),
            item: item.into(),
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

    fn today() -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, 12, 20).unwrap()
    }

    fn game(attempts: &[Attempt]) -> Game {
        build(&[NAME.to_string()], &[], attempts, today(), None)
    }

    #[test]
    fn an_exercise_earns_more_than_a_card() {
        let g = game(&[
            at("a1", "exercise", "E.md#1", 0, 1.0, "check"),
            at("a2", "flashcard", "F.md#1", 0, 1.0, "self"),
        ]);
        assert_eq!(g.xp, 4);
    }

    #[test]
    fn repeating_an_item_earns_nothing_extra() {
        let g = game(&[
            at("a1", "flashcard", "F.md#1", 0, 1.0, "self"),
            at("a2", "flashcard", "F.md#1", 1, 1.0, "self"),
            at("a3", "flashcard", "F.md#1", 2, 1.0, "self"),
        ]);
        assert_eq!(g.xp, 1);
        assert_eq!(g.gains.len(), 1);
    }

    #[test]
    fn misses_and_ai_critiques_earn_nothing() {
        let g = game(&[
            at("a1", "exercise", "E.md#1", 0, 0.4, "check"),
            at("a2", "exercise", "E.md#2", 0, 1.0, "ai"),
        ]);
        assert_eq!(g.xp, 0);
    }

    #[test]
    fn every_gain_names_its_evidence_attempt() {
        let g = game(&[at("a1", "exam", "X.md#1", 0, 0.9, "self")]);
        assert_eq!(g.gains[0].attempt, "a1");
        assert_eq!(g.gains[0].xp, 3);
    }

    #[test]
    fn flashcards_alone_never_raise_the_level() {
        let cards: Vec<Attempt> = (0..60)
            .map(|n| {
                at(
                    &format!("a{n}"),
                    "flashcard",
                    &format!("F.md#{n}"),
                    n % 20,
                    1.0,
                    "self",
                )
            })
            .collect();
        let g = game(&cards);
        assert_eq!(g.xp, 60);
        assert_eq!(g.level, 1);
    }

    #[test]
    fn a_mastered_concept_raises_the_level() {
        let attempts: Vec<Attempt> = (0..4)
            .map(|n| {
                at(
                    &format!("a{n}"),
                    "exercise",
                    &format!("E.md#{n}"),
                    n,
                    1.0,
                    "check",
                )
            })
            .collect();
        assert_eq!(game(&attempts).level, 2);
    }

    #[test]
    fn a_missed_day_pauses_the_streak() {
        let g = game(&[
            at("a1", "exercise", "E.md#1", 0, 1.0, "check"),
            at("a2", "exercise", "E.md#2", 5, 1.0, "check"),
        ]);
        assert_eq!(g.streak_days, 2);
    }

    #[test]
    fn quests_are_the_top_of_the_queue() {
        let names: Vec<String> = (0..5).map(|n| format!("C{n}")).collect();
        let g = build(&names, &[], &[], today(), None);
        assert_eq!(g.quests.len(), QUESTS_PER_DAY);
    }

    fn homes() -> Vec<(String, String)> {
        vec![
            ("Lecture 01".into(), "Halting".into()),
            ("Lecture 01".into(), "Other".into()),
        ]
    }

    fn two_exercises(concept: &str) -> Vec<Attempt> {
        (0..2)
            .map(|n| {
                let mut a = at(
                    &format!("{concept}{n}"),
                    "exercise",
                    &format!("{concept}.md#{n}"),
                    n,
                    1.0,
                    "check",
                );
                a.concepts = vec![format!("Concepts/{concept}.md")];
                a
            })
            .collect()
    }

    #[test]
    fn a_boss_stays_locked_until_every_concept_is_developing() {
        let mut attempts = two_exercises("Halting");
        let boss = &bosses(&homes(), &attempts)[0];
        assert!(!boss.unlocked);
        assert_eq!(boss.waiting, vec!["Other".to_string()]);
        attempts.extend(two_exercises("Other"));
        assert!(bosses(&homes(), &attempts)[0].unlocked);
    }

    #[test]
    fn a_lecture_levels_up_only_with_its_own_mastered_concepts() {
        let mut homes = homes();
        homes.push(("Lecture 02".into(), "Third".into()));
        let mut attempts = two_exercises("Halting");
        attempts.extend((2..4).map(|n| {
            let mut a = at(
                &format!("m{n}"),
                "exercise",
                &format!("M.md#{n}"),
                n,
                1.0,
                "check",
            );
            a.concepts = vec![C.into()];
            a
        }));
        let areas = bosses(&homes, &attempts);
        assert_eq!((areas[0].level, areas[1].level), (2, 1));
    }

    #[test]
    fn flashcards_alone_do_not_unlock_a_boss_beyond_developing() {
        let cards: Vec<Attempt> = (0..2)
            .map(|n| {
                at(
                    &format!("c{n}"),
                    "flashcard",
                    &format!("F.md#{n}"),
                    n,
                    1.0,
                    "self",
                )
            })
            .collect();
        let homes = vec![("Lecture 01".to_string(), NAME.to_string())];
        assert!(bosses(&homes, &cards)[0].unlocked);
    }
}
