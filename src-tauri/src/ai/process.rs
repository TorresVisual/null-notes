//! One action over a lecture: draft the notes, check them against the slides,
//! and extract concepts, each step stopping where a person must review. It
//! never approves anything, so a draft ends the chain until someone approves it
//! and the action is run again.

use super::flags::{self, Flag};
use super::lecture::split_slides;
use super::{concepts, draft, fidelity, judge, lecture, Ai, Provider};
use crate::course::Course;
use serde::Serialize;
use std::collections::HashMap;
use std::future::Future;
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Step {
    Draft,
    Check,
    Concepts,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Planned {
    pub step: Step,
    pub runs: usize,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Plan {
    pub steps: Vec<Planned>,
    /// Model runs the whole chain will make: the number the cost note shows.
    pub runs: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub step: Step,
    pub done: usize,
    pub total: usize,
    pub cost_usd: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Stop {
    /// Everything planned ran; the last step's result waits for review.
    Review,
    /// Stopped by the user; what was produced stays a draft.
    Cancelled,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub stop: Stop,
    pub steps: Vec<Step>,
    pub flags: Vec<Flag>,
    pub concepts: Option<concepts::Report>,
    /// The notes note, set when a draft of it was written this run.
    pub notes_path: Option<String>,
    pub cost_usd: f64,
}

/// What `run` will do for `slides` given the notes already on disk: missing
/// notes are drafted and checked, a draft is checked, approved notes yield
/// concepts. Anything else waits on a person.
pub fn plan(slides: &str, notes: Option<&str>) -> Plan {
    let flagged = flags::flagged_slides(slides);
    let usable: Vec<String> = split_slides(slides)
        .into_iter()
        .map(|s| s.anchor)
        .filter(|a| !flagged.contains(a))
        .collect();
    let steps = match notes {
        None => {
            let runs = usable.len().min(1);
            vec![(Step::Draft, runs), (Step::Check, runs)]
        }
        Some(note) => match draft::status_of(note).as_deref() {
            Some("draft") => {
                let judged = fidelity::sections(note)
                    .iter()
                    .filter(|(anchors, _)| anchors.iter().any(|a| usable.contains(a)))
                    .count();
                vec![(Step::Check, judged.min(1))]
            }
            Some("approved") => vec![(Step::Concepts, 1)],
            _ => Vec::new(),
        },
    };
    Plan {
        runs: steps.iter().map(|s| s.1).sum(),
        steps: steps
            .into_iter()
            .map(|(step, runs)| Planned { step, runs })
            .collect(),
    }
}

/// Runs the plan. When `cancel` completes the running model call is dropped;
/// notes already drafted stay a draft, and an error leaves the same.
pub async fn run<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    slides_path: &Path,
    notes_path: &Path,
    cancel: impl Future<Output = ()>,
    on_event: impl Fn(Event),
) -> anyhow::Result<Outcome> {
    let slides = tokio::fs::read_to_string(slides_path).await?;
    if split_slides(&slides).is_empty() {
        anyhow::bail!("this lecture has no slides to work from: import the slides first");
    }
    let existing = tokio::fs::read_to_string(notes_path).await.ok();
    let planned = plan(&slides, existing.as_deref());
    let mut out = Outcome {
        stop: Stop::Review,
        steps: Vec::new(),
        flags: Vec::new(),
        concepts: None,
        notes_path: None,
        cost_usd: 0.0,
    };
    let event = |step, done, total| {
        on_event(Event {
            step,
            done,
            total,
            cost_usd: ai.cost_usd(),
        })
    };
    tokio::pin!(cancel);
    for Planned { step, runs } in planned.steps {
        event(step, 0, runs);
        match step {
            Step::Draft => {
                let flagged = flags::flagged_slides(&slides);
                let source = slides_path
                    .file_stem()
                    .unwrap_or_default()
                    .to_string_lossy();
                let report = lecture::generate(
                    ai,
                    course,
                    &slides,
                    &flagged,
                    &source,
                    notes_path,
                    &mut cancel,
                )
                .await?;
                if report.outcome.is_some() {
                    out.notes_path = Some(notes_path.to_string_lossy().into_owned());
                }
                if report.cancelled {
                    out.stop = Stop::Cancelled;
                    break;
                }
            }
            Step::Check => {
                let notes = tokio::fs::read_to_string(notes_path).await?;
                let flagged = flags::flagged_slides(&slides);
                let no_images = HashMap::new();
                let found = tokio::select! {
                    biased;
                    () = &mut cancel => {
                        out.stop = Stop::Cancelled;
                        break;
                    }
                    found = judge::judge(ai, &slides, &notes, &flagged, &no_images) => found?,
                };
                out.flags = flags::deterministic(&slides, &notes);
                out.flags.extend(flags::from_judge(&found));
            }
            Step::Concepts => {
                let report = tokio::select! {
                    biased;
                    () = &mut cancel => {
                        out.stop = Stop::Cancelled;
                        break;
                    }
                    report = concepts::run(ai, course, notes_path) => report?,
                };
                out.concepts = Some(report);
            }
        }
        event(step, runs, runs);
        out.steps.push(step);
    }
    out.cost_usd = ai.cost_usd();
    Ok(out)
}

pub async fn run_for_course(
    course: &Course,
    slides_path: &Path,
    notes_path: &Path,
    cancel: impl Future<Output = ()>,
    on_event: impl Fn(Event),
    on_said: impl Fn(super::claude::Said, &str) + Send + Sync + 'static,
) -> anyhow::Result<Outcome> {
    let cli = super::claude::ClaudeCli::new(None).with_listener(on_said);
    let ai = Ai::for_course(course, cli)?;
    run(&ai, course, slides_path, notes_path, cancel, on_event).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::{AiError, Evaluation};
    use crate::course::parse_marker;
    use serde_json::{json, Value};
    use std::future::pending;
    use std::sync::Mutex;

    #[derive(Default)]
    struct Fake {
        runs: Mutex<usize>,
    }

    impl Provider for Fake {
        async fn generate(&self, prompt: &str, schema: &Value) -> Result<Value, AiError> {
            *self.runs.lock().unwrap() += 1;
            if schema["properties"].get("concepts").is_some() {
                return Ok(json!({ "concepts": [{
                    "name": "Halting", "definition": "It stops.", "slides": [3], "requires": []
                }] }));
            }
            let anchors: Vec<&str> = prompt
                .lines()
                .filter(|l| lecture::anchor_of(l).is_some())
                .collect();
            Ok(json!({
                "markdown": format!("{}\nSummary.", anchors.join("\n")),
                "ambiguities": []
            }))
        }
        async fn generate_with_images(
            &self,
            _: &str,
            _: &[Vec<u8>],
            _: &Value,
        ) -> Result<Value, AiError> {
            *self.runs.lock().unwrap() += 1;
            Ok(json!({ "findings": [] }))
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!()
        }
    }

    fn course(ai: bool) -> Course {
        parse_marker(Path::new("c"), &format!(r#"{{"ai": {ai}}}"#))
    }

    fn fake() -> Ai<Fake> {
        Ai::for_course(&course(true), Fake::default()).unwrap()
    }

    const SLIDES: &str =
        "<!--s1-->\nIntro\n\n<!--s2-->\nBig-O\n\n<!--s3-->\nHalting\n\n<!--s4-->\nDiagonal\n";

    async fn lecture_dir() -> (tempfile::TempDir, std::path::PathBuf, std::path::PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let slides = tmp.path().join("L3.md");
        tokio::fs::write(&slides, SLIDES).await.unwrap();
        let notes = tmp.path().join("L3 Notes.md");
        (tmp, slides, notes)
    }

    #[test]
    fn the_plan_counts_model_runs_before_anything_starts() {
        let fresh = plan(SLIDES, None);
        assert_eq!(
            fresh.steps,
            [
                Planned {
                    step: Step::Draft,
                    runs: 1
                },
                Planned {
                    step: Step::Check,
                    runs: 1
                },
            ]
        );
        assert_eq!(fresh.runs, 2);
        let approved = plan(SLIDES, Some("---\nstatus: approved\n---\n<!--s1-->\nx\n"));
        assert_eq!((approved.runs, approved.steps[0].step), (1, Step::Concepts));
        let drafted = plan(
            SLIDES,
            Some("---\nstatus: draft\n---\n<!--s1-->\nx\n\n<!--s3-->\ny\n"),
        );
        assert_eq!((drafted.runs, drafted.steps[0].step), (1, Step::Check));
        assert_eq!(plan(SLIDES, Some("plain note")).runs, 0);
    }

    #[tokio::test]
    async fn drafts_and_checks_then_stops_at_the_review_without_approving() {
        let (_tmp, slides, notes) = lecture_dir().await;
        let ai = fake();
        let seen = Mutex::new(Vec::new());
        let out = run(&ai, &course(true), &slides, &notes, pending(), |e| {
            seen.lock().unwrap().push((e.step, e.done, e.total))
        })
        .await
        .unwrap();
        assert_eq!(
            (out.stop, out.steps),
            (Stop::Review, vec![Step::Draft, Step::Check])
        );
        assert!(out.concepts.is_none());
        let text = tokio::fs::read_to_string(&notes).await.unwrap();
        assert_eq!(draft::status_of(&text).as_deref(), Some("draft"));
        assert_eq!(*ai.0.runs.lock().unwrap(), 2);
        let seen = seen.lock().unwrap();
        assert!(seen.contains(&(Step::Draft, 1, 1)) && seen.contains(&(Step::Check, 1, 1)));
    }

    #[tokio::test]
    async fn an_approved_note_gets_concept_drafts_and_nothing_is_approved() {
        let (tmp, slides, notes) = lecture_dir().await;
        tokio::fs::write(&notes, "---\nstatus: approved\n---\n<!--s3-->\nHalting.\n")
            .await
            .unwrap();
        let mut course = course(true);
        course.path = tmp.path().to_string_lossy().into_owned();
        let out = run(&fake(), &course, &slides, &notes, pending(), |_| {})
            .await
            .unwrap();
        assert_eq!(out.steps, vec![Step::Concepts]);
        assert_eq!(out.concepts.unwrap().written, 1);
        let concept = tokio::fs::read_to_string(tmp.path().join("Concepts/Halting.md"))
            .await
            .unwrap();
        assert_eq!(draft::status_of(&concept).as_deref(), Some("draft"));
    }

    #[tokio::test]
    async fn cancel_during_the_check_keeps_the_draft() {
        let (_tmp, slides, notes) = lecture_dir().await;
        let stop = tokio::sync::Notify::new();
        let out = run(
            &fake(),
            &course(true),
            &slides,
            &notes,
            stop.notified(),
            |e| {
                if e.step == Step::Check && e.done == 0 {
                    stop.notify_one()
                }
            },
        )
        .await
        .unwrap();
        assert_eq!((out.stop, out.steps), (Stop::Cancelled, vec![Step::Draft]));
        assert_eq!(out.notes_path, Some(notes.to_string_lossy().into_owned()));
        let text = tokio::fs::read_to_string(&notes).await.unwrap();
        assert_eq!(draft::status_of(&text).as_deref(), Some("draft"));
        assert!(text.contains("<!--s1-->") && text.contains("<!--s4-->"));
    }

    #[tokio::test]
    async fn cancelling_before_the_draft_reports_no_notes() {
        let (_tmp, slides, notes) = lecture_dir().await;
        let out = run(
            &fake(),
            &course(true),
            &slides,
            &notes,
            std::future::ready(()),
            |_| {},
        )
        .await
        .unwrap();
        assert_eq!(out.stop, Stop::Cancelled);
        assert!(out.notes_path.is_none() && !notes.exists());
    }

    #[tokio::test]
    async fn a_course_without_ai_is_refused_before_any_run() {
        let err = Ai::for_course(&course(false), Fake::default()).err();
        assert_eq!(err, Some(AiError::Disabled));
    }

    #[tokio::test]
    async fn a_lecture_without_slides_asks_for_the_import_first() {
        let tmp = tempfile::tempdir().unwrap();
        let slides = tmp.path().join("L3.md");
        tokio::fs::write(&slides, "no anchors").await.unwrap();
        let err = run(
            &fake(),
            &course(true),
            &slides,
            &tmp.path().join("n.md"),
            pending(),
            |_| {},
        )
        .await
        .unwrap_err();
        assert!(err.to_string().contains("import the slides"));
    }
}
