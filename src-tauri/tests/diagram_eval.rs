//! Image to Mermaid eval and accuracy gate (docs/wiki/testing/diagram-eval.md).
//! Redraws every case's figure with the real Claude CLI, scores the nodes and
//! edges against `expected.json` and fails when a case falls below its
//! baseline. It costs money, so it is ignored and never runs in CI:
//!
//!   cargo test --release --test diagram_eval -- --ignored --nocapture
//!   NULL_NOTES_EVAL_RECORD=1 ...   writes the run as the new baseline

use null_notes_lib::ai::claude::ClaudeCli;
use null_notes_lib::ai::diagram::convert;
use null_notes_lib::ai::diagram_eval::{regressions, score, Baseline, Expected};
use null_notes_lib::ai::Ai;
use null_notes_lib::course::parse_marker;
use std::collections::BTreeMap;
use std::path::Path;

const TOLERANCE: u32 = 15;

#[tokio::test]
#[ignore = "calls the real model and costs money"]
async fn diagram_eval() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/diagram_eval");
    let course = parse_marker(&root, r#"{"ai": true}"#);
    let ai = Ai::for_course(&course, ClaudeCli::new(None)).unwrap();
    let mut cases: Vec<_> = std::fs::read_dir(root.join("cases"))
        .map(|d| d.flatten().map(|e| e.path()).collect())
        .unwrap_or_default();
    cases.sort();
    assert!(!cases.is_empty(), "no cases in tests/diagram_eval/cases");
    let mut run = BTreeMap::new();
    for case in cases {
        let name = case.file_name().unwrap().to_string_lossy().into_owned();
        let png = std::fs::read(case.join("figure.png")).unwrap();
        let expected: Expected =
            serde_json::from_str(&std::fs::read_to_string(case.join("expected.json")).unwrap())
                .unwrap();
        let accuracy = match convert(&ai, &png, "figure.png").await {
            Ok(block) => {
                let source = block.split("```mermaid\n").nth(1).unwrap_or("");
                let source = source.split("```").next().unwrap_or("");
                println!("{source}");
                score(source, &expected)
            }
            Err(e) => {
                println!("{name}: rejected: {e}");
                0
            }
        };
        println!("{name}: accuracy {accuracy}");
        run.insert(name, accuracy);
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
