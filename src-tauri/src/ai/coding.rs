//! Coding-challenge generation (ADR 0003: AI output is a draft). From an
//! approved lecture note the model writes comprehension, implementation,
//! debugging, output-prediction and complexity tasks as `coding` items with
//! `status: draft`. A course in a real language gets real code; a pseudocode
//! course gets pseudocode tasks whose `tests` are required constructs, checked
//! as text and never run. An implementation task ships
//! deterministic tests, and its reference solution must pass them before the
//! item is written: the one run of model-written code, done once here, in a
//! no-shell subprocess with a timeout. Practice runs the tests only for
//! approved items.

use super::claude::ClaudeCli;
use super::concepts::Report;
use super::recall::{approved_concepts, cited_slides, traced};
use super::{draft, Ai, AiError, Provider};
use crate::commands::code_run::{detect_python_command, python_argv};
use crate::commands::notes::split_frontmatter;
use crate::course::Course;
use crate::study_item::{source_hash, Content, Item, Kind, Question, STUDY_DIR};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::future::Future;
use std::path::Path;
use std::time::{Duration, Instant};

const KINDS: [&str; 5] = [
    "comprehension",
    "implementation",
    "debugging",
    "output",
    "complexity",
];

const PSEUDOCODE: &str = "pseudocode";
/// Written by the last line of the script, so a solution that exits early cannot pass.
const PASSED: &str = "passed.flag";
const RUN_LIMIT: Duration = Duration::from_secs(10);

/// Tests that depend on the clock, randomness, the network or input are not deterministic.
const NONDETERMINISTIC: [&str; 9] = [
    "import random",
    "from random",
    "import time",
    "from time",
    "datetime",
    "uuid",
    "socket",
    "urllib",
    "input(",
];

const PROMPT: &str = "Write coding challenges from these lecture notes. Kinds: \
`comprehension` (explain what given code does), `implementation` (write a function; `starter` is a stub, `solution` a complete \
reference solution, `tests` a script of plain `assert` statements that calls the solution by the stub's name), \
`debugging` (`starter` is code with one bug, `solution` the fixed code and a sentence on the bug), \
`output` (predict what given code prints; the answer is the exact output) and \
`complexity` (state the time or space complexity of given code and why). \
Put code a task shows in `starter`; `prompt` says what to do. Tests must be deterministic: \
no randomness, time, input, files or network. Use only what the notes support. \
Each challenge needs the slide numbers it builds on (the notes cite slides as `<!--sN-->`; N is the slide number) \
and the names of the listed concepts it exercises, spelled exactly as listed.";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Challenge {
    pub kind: String,
    pub prompt: String,
    pub starter: Option<String>,
    pub solution: String,
    pub tests: Option<String>,
    pub concepts: Vec<String>,
    pub slides: Vec<String>,
}

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "challenges": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "kind": { "type": "string", "enum": KINDS },
                        "prompt": { "type": "string" },
                        "starter": { "type": "string" },
                        "solution": { "type": "string" },
                        "tests": { "type": "string" },
                        "concepts": { "type": "array", "items": { "type": "string" } },
                        "slides": { "type": "array", "items": { "type": "integer" } }
                    },
                    "required": ["kind", "prompt", "starter", "solution", "tests", "concepts", "slides"]
                }
            }
        },
        "required": ["challenges"],
        "additionalProperties": false
    })
}

/// Keeps what can be traced and is complete. In a real language an
/// implementation task also needs a starter and deterministic tests; elsewhere
/// the tests are dropped, since nothing could run them.
fn parse(
    out: &Value,
    cited: &HashSet<String>,
    known: &[String],
    language: &str,
) -> Result<Vec<Challenge>, AiError> {
    let items = out["challenges"]
        .as_array()
        .ok_or_else(|| AiError::Provider("the model returned no challenge list".into()))?;
    let text = |v: &Value| v.as_str().unwrap_or("").trim().to_string();
    let optional = |v: &Value| Some(text(v)).filter(|t| !t.is_empty());
    let real = language != PSEUDOCODE;
    let challenges: Vec<Challenge> = items
        .iter()
        .filter_map(|item| {
            let kind = text(&item["kind"]);
            let (prompt, solution) = (text(&item["prompt"]), text(&item["solution"]));
            let (slides, concepts) = traced(item, cited, known)?;
            let starter = optional(&item["starter"]);
            let tests = optional(&item["tests"]).filter(|_| kind == "implementation");
            let testable =
                kind != "implementation" || !real || (starter.is_some() && tests.is_some());
            let deterministic = tests.as_deref().is_none_or(|t| {
                if !real {
                    return true;
                }
                let lower = t.to_lowercase();
                !NONDETERMINISTIC.iter().any(|p| lower.contains(p))
            });
            (KINDS.contains(&kind.as_str())
                && !prompt.is_empty()
                && !solution.is_empty()
                && testable
                && deterministic)
                .then_some(Challenge {
                    kind,
                    prompt,
                    starter,
                    solution,
                    tests,
                    concepts,
                    slides,
                })
        })
        .collect();
    if challenges.is_empty() {
        return Err(AiError::Provider(
            "the model returned no challenge that cites the notes".into(),
        ));
    }
    Ok(challenges)
}

/// Runs `solution` followed by `tests` as one Python script: `Some(true)` when
/// it exits 0, `Some(false)` when it fails or overruns, `None` for a language
/// that cannot be run here or an interpreter that will not start.
pub async fn run_tests(language: String, solution: String, tests: String) -> Option<bool> {
    if language != "python" {
        return None;
    }
    tokio::task::spawn_blocking(move || {
        let dir = tempfile::tempdir().ok()?;
        let script = dir.path().join("main.py");
        let source = format!("{solution}\n\n{tests}\nopen({PASSED:?}, \"w\").close()\n");
        std::fs::write(&script, source).ok()?;
        let (program, args) = python_argv(&detect_python_command(), "main.py");
        let mut child = std::process::Command::new(program)
            .args(args)
            .current_dir(dir.path())
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .ok()?;
        let start = Instant::now();
        loop {
            if let Some(status) = child.try_wait().ok()? {
                return Some(status.success() && dir.path().join(PASSED).exists());
            }
            if start.elapsed() >= RUN_LIMIT {
                let _ = child.kill();
                let _ = child.wait();
                return Some(false);
            }
            std::thread::sleep(Duration::from_millis(20));
        }
    })
    .await
    .ok()
    .flatten()
}

/// The constructs in `required` (one per line) that `code` does not contain:
/// a case-insensitive, whole-word text match. Nothing is run, so it says a
/// construct is absent, never that the answer is right.
pub fn missing_constructs(code: &str, required: &str) -> Vec<String> {
    let code = code.to_lowercase();
    required
        .lines()
        .map(str::trim)
        .filter(|c| !c.is_empty() && !has_construct(&code, &c.to_lowercase()))
        .map(str::to_string)
        .collect()
}

fn has_construct(code: &str, construct: &str) -> bool {
    let word = |c: char| c.is_alphanumeric() || c == '_';
    let (first, last) = (construct.chars().next(), construct.chars().next_back());
    let mut from = 0;
    while let Some(at) = code[from..].find(construct) {
        let (start, end) = (from + at, from + at + construct.len());
        let clear_before =
            !first.is_some_and(word) || !code[..start].chars().next_back().is_some_and(word);
        let clear_after = !last.is_some_and(word) || !code[end..].chars().next().is_some_and(word);
        if clear_before && clear_after {
            return true;
        }
        from = start + first.map_or(1, char::len_utf8);
    }
    false
}

/// Generates challenges from `note`, which must be approved, about the approved
/// `concepts` of that lecture. An implementation task is kept only when `run`
/// says its solution passes its tests. Nothing is written.
pub async fn generate<P, R, F>(
    ai: &Ai<P>,
    course: &Course,
    note: &str,
    concepts: &[String],
    run: R,
) -> Result<Vec<Challenge>, AiError>
where
    P: Provider,
    R: Fn(String, String, String) -> F,
    F: Future<Output = Option<bool>>,
{
    if draft::status_of(note).as_deref() != Some("approved") {
        return Err(AiError::Provider(
            "challenges are only generated from an approved note".into(),
        ));
    }
    if concepts.is_empty() {
        return Err(AiError::Provider(
            "approve this lecture's concepts first".into(),
        ));
    }
    let body = split_frontmatter(note).1.trim();
    let language = &course.code_language;
    let code = if language == PSEUDOCODE {
        "All code is pseudocode and is never run. For an implementation task `tests` lists the constructs a correct answer must use (such as `while`, `if`, `return`), one per line; otherwise it stays empty."
            .to_string()
    } else {
        format!("All code is {language}.")
    };
    let prompt = format!(
        "{PROMPT} {code} Write prompts and explanations in {}.\n\nConcepts: {}\n\n{body}",
        course.language,
        concepts.join("; ")
    );
    let drafted = parse(
        &ai.generate(&prompt, &schema()).await?,
        &cited_slides(body),
        concepts,
        language,
    )?;
    let mut passing = Vec::new();
    for c in drafted {
        if let Some(tests) = c.tests.as_ref().filter(|_| language != PSEUDOCODE) {
            if run(language.clone(), c.solution.clone(), tests.clone()).await != Some(true) {
                continue;
            }
        }
        passing.push(c);
    }
    if passing.is_empty() {
        return Err(AiError::Provider(
            "no generated solution passed its tests".into(),
        ));
    }
    Ok(passing)
}

fn item_of(c: &Challenge, lecture: &str, note: &str, language: &str) -> Item {
    Item {
        kind: Kind::Coding,
        concepts: c.concepts.clone(),
        source: format!("[[{lecture}#{}]]", c.slides[0]),
        version: 1,
        source_hash: Some(source_hash(note)),
        difficulty: None,
        verified: c
            .tests
            .as_ref()
            .filter(|_| language != PSEUDOCODE)
            .map(|_| true),
        content: Content::Questions(vec![Question {
            id: "q1".into(),
            prompt: c.prompt.clone(),
            answer: c.solution.clone(),
            hints: Vec::new(),
            language: Some(language.to_string()),
            starter: c.starter.clone(),
            tests: c.tests.clone(),
        }]),
    }
}

/// Writes each challenge as a draft item in `<course_dir>/Study/`.
pub async fn write(
    course_dir: &Path,
    lecture: &str,
    note: &str,
    language: &str,
    challenges: &[Challenge],
) -> anyhow::Result<Report> {
    let dir = course_dir.join(STUDY_DIR);
    tokio::fs::create_dir_all(&dir).await?;
    let mut report = Report {
        written: 0,
        kept: 0,
    };
    for (n, c) in challenges.iter().enumerate() {
        let path = dir.join(format!("{lecture} coding {}.md", n + 1));
        match draft::submit_item(&path, item_of(c, lecture, note, language)).await? {
            draft::Outcome::Written => report.written += 1,
            draft::Outcome::Kept => report.kept += 1,
        }
    }
    Ok(report)
}

/// Generates from the approved lecture note at `lecture` and writes the drafts.
pub async fn run<P, R, F>(
    ai: &Ai<P>,
    course: &Course,
    lecture: &Path,
    runner: R,
) -> anyhow::Result<Report>
where
    P: Provider,
    R: Fn(String, String, String) -> F,
    F: Future<Output = Option<bool>>,
{
    let course_dir = Path::new(&course.path);
    let note = tokio::fs::read_to_string(lecture).await?;
    let name = lecture.file_stem().unwrap_or_default().to_string_lossy();
    let concepts = approved_concepts(course_dir, &name).await;
    let challenges = generate(ai, course, &note, &concepts, runner).await?;
    tracing::info!(
        pack = super::pack::version(),
        items = challenges.len(),
        "coding drafts"
    );
    write(course_dir, &name, &note, &course.code_language, &challenges).await
}

pub async fn run_for_course(course: &Course, lecture: &Path) -> anyhow::Result<Report> {
    let ai = Ai::for_course(course, ClaudeCli::new(None))?;
    run(&ai, course, lecture, run_tests).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::items;
    use crate::ai::Evaluation;
    use crate::course::{parse_marker, CONCEPTS_DIR};
    use crate::study_item::parse_item;
    use std::path::PathBuf;
    use std::sync::Mutex;

    struct Fake(Value, Mutex<Vec<String>>);

    impl Provider for Fake {
        async fn generate(&self, prompt: &str, _: &Value) -> Result<Value, AiError> {
            self.1.lock().unwrap().push(prompt.to_string());
            Ok(self.0.clone())
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!()
        }
    }

    const LECTURE: &str = "---\nlecture: 3\nstatus: approved\n---\n# L3\n<!--s1-->\nSorting.\n\n<!--s2-->\nBinary search halves the range.\n";

    fn setup(marker: &str) -> (tempfile::TempDir, Course, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("Algo");
        std::fs::create_dir_all(dir.join(CONCEPTS_DIR)).unwrap();
        let note = dir.join("L3.md");
        std::fs::write(&note, LECTURE).unwrap();
        let text = "---\nstatus: approved\nconcept: Binary search\nlecture: \"[[L3]]\"\n---\nDefinition.\n";
        std::fs::write(dir.join(CONCEPTS_DIR).join("Binary search.md"), text).unwrap();
        (tmp, parse_marker(&dir, marker), note)
    }

    fn challenge(kind: &str, prompt: &str, tests: &str) -> Value {
        json!({ "kind": kind, "prompt": prompt, "starter": "def f(x):\n    pass",
                "solution": "def f(x):\n    return x", "tests": tests,
                "concepts": ["Binary search"], "slides": [2] })
    }

    fn fake(answer: Value, course: &Course) -> Ai<Fake> {
        Ai::for_course(course, Fake(answer, Mutex::default())).unwrap()
    }

    async fn passes(_: String, solution: String, _: String) -> Option<bool> {
        Some(!solution.contains("BROKEN"))
    }

    const PY: &str = r#"{"ai": true, "codeLanguage": "python"}"#;

    #[tokio::test]
    async fn a_solution_that_fails_its_tests_is_never_offered() {
        let (_tmp, course, note) = setup(PY);
        let mut broken = challenge("implementation", "Broken one", "assert f(1) == 1");
        broken["solution"] = json!("BROKEN");
        let answer = json!({ "challenges": [
            challenge("implementation", "Good one", "assert f(1) == 1"), broken ] });
        let report = run(&fake(answer, &course), &course, &note, passes)
            .await
            .unwrap();
        assert_eq!(report.written, 1);
        let drafts = items::drafts(Path::new(&course.path)).await.unwrap();
        assert!(drafts[0].text.contains("Good one") && !drafts[0].text.contains("Broken one"));
    }

    #[tokio::test]
    async fn the_review_text_shows_the_tests_and_practice_cannot_see_the_draft() {
        let (_tmp, course, note) = setup(PY);
        let answer =
            json!({ "challenges": [challenge("implementation", "Good one", "assert f(1) == 1")] });
        run(&fake(answer, &course), &course, &note, passes)
            .await
            .unwrap();
        let dir = Path::new(&course.path);
        let drafts = items::drafts(dir).await.unwrap();
        assert!(drafts[0]
            .text
            .contains("```python tests\nassert f(1) == 1\n```"));
        let item = parse_item(&drafts[0].text).unwrap();
        assert_eq!((item.kind, item.verified), (Kind::Coding, Some(true)));
        assert!(items::practicable(dir).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn the_tests_do_not_run_for_kinds_without_them() {
        let (_tmp, course, note) = setup(PY);
        let answer = json!({ "challenges": [challenge("output", "What prints?", "")] });
        let never = |_: String, _: String, _: String| async { panic!("nothing to run") };
        let report = run(&fake(answer, &course), &course, &note, never)
            .await
            .unwrap();
        assert_eq!(report.written, 1);
    }

    #[tokio::test]
    async fn an_implementation_task_needs_deterministic_tests() {
        let (_tmp, course, note) = setup(PY);
        let answer = json!({ "challenges": [
            challenge("implementation", "No tests", ""),
            challenge("implementation", "Random tests", "import random\nassert f(random.random()) >= 0"),
            challenge("implementation", "Fine", "assert f(2) == 2"),
        ] });
        let report = run(&fake(answer, &course), &course, &note, passes)
            .await
            .unwrap();
        assert_eq!(report.written, 1);
    }

    #[tokio::test]
    async fn the_challenge_type_follows_the_course_language() {
        let (_tmp, course, note) = setup(r#"{"ai": true}"#);
        let answer = json!({ "challenges": [
            challenge("implementation", "Write it", "assert f(1) == 1"),
            challenge("complexity", "How fast?", "") ] });
        let ai = fake(answer, &course);
        let never = |_: String, _: String, _: String| async { panic!("pseudocode has no tests") };
        run(&ai, &course, &note, never).await.unwrap();
        assert!(ai.0 .1.lock().unwrap()[0].contains("All code is pseudocode"));
        let drafts = items::drafts(Path::new(&course.path)).await.unwrap();
        assert_eq!(drafts.len(), 2);
        for d in &drafts {
            assert!(d.text.contains("pseudocode starter"));
        }
        let implementation = drafts.iter().find(|d| d.text.contains("Write it")).unwrap();
        assert!(implementation
            .text
            .contains("```pseudocode tests\nassert f(1) == 1\n```"));
        assert_eq!(parse_item(&implementation.text).unwrap().verified, None);
        assert_eq!(
            drafts
                .iter()
                .filter(|d| d.text.contains(" tests\n"))
                .count(),
            1
        );

        let (_tmp, course, _) = setup(PY);
        let ai = fake(json!({ "challenges": [] }), &course);
        let _ = run(&ai, &course, &note, passes).await;
        assert!(ai.0 .1.lock().unwrap()[0].contains("All code is python"));
    }

    #[test]
    fn missing_constructs_are_whole_words_and_case_insensitive() {
        let code = "WHILE i < n do\n  A[i] ← 0\n  return total";
        assert!(missing_constructs(code, "while\nreturn\n←").is_empty());
        assert_eq!(
            missing_constructs(code, "for\n if \nto\n\ntotal"),
            ["for", "if", "to"]
        );
        assert_eq!(missing_constructs("format x", "for"), ["for"]);
    }

    #[tokio::test]
    async fn a_language_that_cannot_be_run_yields_no_implementation_task() {
        let (_tmp, course, note) = setup(r#"{"ai": true, "codeLanguage": "rust"}"#);
        let answer = json!({ "challenges": [
            challenge("implementation", "Write it", "assert!(f(1) == 1);"),
            challenge("output", "What prints?", "") ] });
        let report = run(&fake(answer, &course), &course, &note, run_tests)
            .await
            .unwrap();
        assert_eq!(report.written, 1);
    }

    #[tokio::test]
    async fn the_python_runner_tells_pass_from_fail_and_overrun() {
        if !crate::commands::editor_launch::is_on_path(&detect_python_command()) {
            return;
        }
        let run = |s: &str, t: &str| run_tests("python".into(), s.into(), t.into());
        let sol = "def f(x):\n    return x";
        assert_eq!(run(sol, "assert f(1) == 1").await, Some(true));
        assert_eq!(run(sol, "assert f(1) == 2").await, Some(false));
        assert_eq!(run("syntax error here", "").await, Some(false));
        assert_eq!(
            run(
                "import sys
sys.exit(0)",
                "assert False"
            )
            .await,
            Some(false)
        );
        assert_eq!(
            run_tests("rust".into(), sol.into(), String::new()).await,
            None
        );
    }

    #[tokio::test]
    async fn an_unapproved_note_never_reaches_the_model() {
        let (_tmp, course, note) = setup(PY);
        std::fs::write(&note, LECTURE.replace("approved", "draft")).unwrap();
        let ai = fake(json!({}), &course);
        assert!(run(&ai, &course, &note, passes).await.is_err());
        assert!(ai.0 .1.lock().unwrap().is_empty());
    }
}
