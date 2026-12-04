//! Note generation eval and regression gate (docs/wiki/testing/note-eval.md).
//! Generates a note for every case with the real Claude CLI, scores it with
//! both fidelity layers and fails on a regression against `baseline.json`.
//! It costs money, so it is ignored and never runs in CI:
//!
//!   cargo test --release --test note_eval -- --ignored --nocapture
//!   NULL_NOTES_EVAL_RECORD=1 ...   writes the run as the new baseline

use null_notes_lib::ai::claude::ClaudeCli;
use null_notes_lib::ai::eval::{judge_score, regressions, Baseline, Scores};
use null_notes_lib::ai::{flags, judge, lecture, Ai};
use null_notes_lib::course::parse_marker;
use std::collections::{BTreeMap, HashMap};
use std::path::Path;

const TOLERANCE: u32 = 2;

#[tokio::test]
#[ignore = "calls the real model and costs money"]
async fn note_eval() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/note_eval");
    let course = parse_marker(&root, r#"{"ai": true}"#);
    let ai = Ai::for_course(&course, ClaudeCli::new(None)).unwrap();
    let mut run = BTreeMap::new();
    let mut cases: Vec<_> = std::fs::read_dir(root.join("cases"))
        .map(|d| d.flatten().map(|e| e.path()).collect())
        .unwrap_or_default();
    cases.sort();
    assert!(
        !cases.is_empty(),
        "no cases in tests/note_eval/cases; save candidates from Review draft"
    );
    for case in cases {
        let name = case.file_name().unwrap().to_string_lossy().into_owned();
        let slides = std::fs::read_to_string(case.join("slides.md")).unwrap();
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join(format!("{name}.md"));
        lecture::generate(
            &ai,
            &course,
            &slides,
            &[],
            "slides",
            &note,
            std::future::pending(),
            |_| {},
        )
        .await
        .unwrap();
        let text = std::fs::read_to_string(&note).unwrap();
        let found = judge::judge(&ai, &slides, &text, &[], &HashMap::new())
            .await
            .unwrap();
        let scores = Scores {
            deterministic: flags::deterministic(&slides, &text).len() as u32,
            judge: judge_score(&found),
        };
        println!("{name}: {scores:?}");
        run.insert(name, scores);
    }
    println!("cost: ${:.4}", ai.cost_usd());

    let path = root.join("baseline.json");
    if std::env::var_os("NULL_NOTES_EVAL_RECORD").is_some() {
        let baseline = Baseline {
            tolerance: TOLERANCE,
            cases: run,
        };
        std::fs::write(&path, serde_json::to_string_pretty(&baseline).unwrap()).unwrap();
        return;
    }
    let baseline: Baseline = serde_json::from_str(
        &std::fs::read_to_string(&path)
            .expect("no baseline.json; run once with NULL_NOTES_EVAL_RECORD=1"),
    )
    .unwrap();
    let failed = regressions(&baseline, &run);
    assert!(failed.is_empty(), "regressions:\n{}", failed.join("\n"));
}
