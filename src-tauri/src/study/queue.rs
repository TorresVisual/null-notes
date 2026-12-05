//! What to study next: concepts ranked by rule, each with the reasons it is
//! there. Pure; `today` and the exam date come from the caller.
//!
//! score = weakness x exam urgency + 3 if the latest attempt failed + 1 per
//! full week since the last attempt (max 3)
//!
//! Weakness is 4 for Unfamiliar down to 0 for Mastered. Urgency is
//! `1 + 14 / (days left + 1)`, so it is 15 on exam day and 1 with no exam
//! date or once the date has passed. Concepts that score 0 are left out.

use super::mastery::SUCCESS_SCORE;
use super::view::build;
use crate::study_attempts::Attempt;
use chrono::NaiveDate;
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Recommendation {
    pub name: String,
    pub score: f64,
    pub reasons: Vec<String>,
}

pub fn recommend(
    names: &[String],
    attempts: &[Attempt],
    today: NaiveDate,
    exam: Option<NaiveDate>,
) -> Vec<Recommendation> {
    let days_left = exam.map(|e| (e - today).num_days()).filter(|d| *d >= 0);
    let urgency = days_left.map_or(1.0, |d| 1.0 + 14.0 / (d as f64 + 1.0));
    let mut out: Vec<Recommendation> = build(names, attempts)
        .into_iter()
        .filter_map(|c| {
            let weakness = 4 - c.state as u32;
            let mut score = weakness as f64 * urgency;
            let mut reasons = Vec::new();
            if weakness > 0 {
                reasons.push(format!("{:?}: {}", c.state, c.reasons.join("; ")));
                if let Some(d) = days_left {
                    reasons.push(format!("exam in {d} days raises its weight"));
                }
            }
            if let Some(last) = c.evidence.last() {
                if last.score < SUCCESS_SCORE {
                    score += 3.0;
                    reasons.push("the latest attempt failed".into());
                }
                let idle = last
                    .t
                    .get(..10)
                    .and_then(|d| NaiveDate::parse_from_str(d, "%Y-%m-%d").ok())
                    .map_or(0, |d| (today - d).num_days().max(0));
                let weeks = (idle / 7).min(3);
                if weeks > 0 {
                    score += weeks as f64;
                    reasons.push(format!("last practised {idle} days ago"));
                }
            }
            (score > 0.0).then_some(Recommendation {
                name: c.name,
                score,
                reasons,
            })
        })
        .collect();
    out.sort_by(|a, b| {
        b.score
            .total_cmp(&a.score)
            .then_with(|| a.name.cmp(&b.name))
    });
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::study_attempts::{AttemptResult, SCHEMA_VERSION};

    fn at(concept: &str, id: &str, day: u32, score: f64) -> Attempt {
        Attempt {
            v: SCHEMA_VERSION,
            id: id.into(),
            t: format!("2026-12-{day:02}T10:00:00Z"),
            kind: "exercise".into(),
            item: format!("Study/X.md#{id}"),
            item_version: None,
            concepts: vec![format!("Concepts/{concept}.md")],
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

    fn d(day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, 12, day).unwrap()
    }

    fn names(n: &[&str]) -> Vec<String> {
        n.iter().map(|s| s.to_string()).collect()
    }

    /// Halting: one success (Learning). Sorting: two successes on 2 days (Developing).
    fn attempts() -> Vec<Attempt> {
        vec![
            at("Halting", "h1", 10, 1.0),
            at("Sorting", "s1", 9, 1.0),
            at("Sorting", "s2", 10, 1.0),
        ]
    }

    fn score(r: &[Recommendation], name: &str) -> f64 {
        r.iter().find(|r| r.name == name).unwrap().score
    }

    #[test]
    fn weak_concepts_rank_higher_as_the_exam_nears() {
        let n = names(&["Halting", "Sorting"]);
        let far = recommend(&n, &attempts(), d(10), Some(d(31)));
        let near = recommend(&n, &attempts(), d(10), Some(d(12)));
        assert!(score(&near, "Halting") > score(&far, "Halting"));
        assert!(
            score(&far, "Halting") > score(&recommend(&n, &attempts(), d(10), None), "Halting")
        );
    }

    #[test]
    fn a_failed_concept_outranks_a_weaker_one_only_without_an_exam() {
        let mut a = attempts();
        a.push(at("Sorting", "s3", 10, 0.0));
        let n = names(&["Never", "Sorting"]);
        let none = recommend(&n, &a, d(10), None);
        assert_eq!(none[0].name, "Sorting");
        assert!(none[0].reasons.iter().any(|r| r.contains("failed")));
        let near = recommend(&n, &a, d(10), Some(d(10)));
        assert_eq!(near[0].name, "Never");
    }

    #[test]
    fn every_recommendation_says_why() {
        let n = names(&["Halting", "Sorting", "Never"]);
        let r = recommend(&n, &attempts(), d(30), Some(d(31)));
        assert_eq!(r.len(), 3);
        assert!(r.iter().all(|r| !r.reasons.is_empty()));
        assert_eq!(r[0].name, "Never", "no evidence is the weakest");
        assert!(r[0].reasons.iter().any(|x| x.contains("exam in 1 days")));
        assert!(r
            .iter()
            .any(|r| r.reasons.iter().any(|x| x.contains("20 days ago"))));
    }

    #[test]
    fn a_past_exam_date_counts_as_none() {
        let n = names(&["Halting"]);
        assert_eq!(
            recommend(&n, &attempts(), d(10), Some(d(1))),
            recommend(&n, &attempts(), d(10), None)
        );
    }
}
