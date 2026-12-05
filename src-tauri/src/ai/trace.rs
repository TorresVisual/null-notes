//! Pseudocode to a trace draft (ADR 0003: AI output is a draft). The model
//! translates a lecture's pseudocode into a step-language program plus a test
//! input and the invariants its result must satisfy; it never produces the
//! trace itself. The program is run by the frontend's own interpreter
//! (`stepLang.ts`), so no model-written code ever executes, and the trace is
//! offered for approval only if `traceInvariants.ts` passes it.

use super::{Ai, AiError, Provider};
use serde_json::{json, Value};

const KINDS: &[&str] = &["permutation", "sorted", "visited", "bst", "reference"];

const PROMPT: &str = "Translate the pseudocode below into a step-language program that runs it \
on one small input.

Language: Python-like blocks, 1-based lists, `proc name(a, b):`, `if/elif/else`, `while`, \
`for i = a to b:`, `for x in list:`, `return`, `global x`. Builtins: len floor min max argmin \
argmax copy newlist swap append enqueue dequeue. `argmin(a, skip)` / `argmax` give the 1-based \
index of the smallest / largest entry whose `skip[i]` is false (0 if none). Every statement ends \
with `# N`, N being the 1-based line of the pseudocode it carries out; a statement with no \
pseudocode line of its own gets no comment. No input, output, imports or anything else.

Answer with: `program` (the source), `entry` (a call such as `bubble(A)`), `input` (an object \
binding every name the entry uses, a small realistic example), and `checks`: invariants the \
result must satisfy, from `permutation` (list keeps its values), `sorted` (list ends ascending), \
`visited` (a visited list never loses an entry), `bst` (a tree stays ordered) or `reference` \
(`expected` is the final value of `var`, computed by hand). Use only checks that hold for this \
algorithm. Keep the pseudocode's own names.

Pseudocode:
";

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "program": { "type": "string" },
            "entry": { "type": "string" },
            "input": { "type": "object" },
            "checks": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "kind": { "type": "string", "enum": KINDS },
                        "var": { "type": "string" },
                        "expected": {}
                    },
                    "required": ["kind", "var"]
                }
            }
        },
        "required": ["program", "entry", "input", "checks"],
        "additionalProperties": false
    })
}

/// Checks the answer has the shape the frontend needs to run it. Whether the
/// program is correct is decided later, by running it against the invariants.
pub fn validate(draft: &Value) -> Result<(), String> {
    let program = draft["program"].as_str().unwrap_or("").trim();
    if program.is_empty() {
        return Err("the model returned no program".into());
    }
    if program.contains("```") {
        return Err("the model wrapped the program in a code fence".into());
    }
    if !draft["entry"].as_str().is_some_and(|e| e.contains('(')) {
        return Err("the entry is not a call such as main()".into());
    }
    if !draft["input"].is_object() {
        return Err("the input is not an object".into());
    }
    let checks = draft["checks"]
        .as_array()
        .ok_or("the checks are not a list")?;
    for c in checks {
        let kind = c["kind"].as_str().unwrap_or("");
        if !KINDS.contains(&kind) || !c["var"].is_string() {
            return Err(format!("unknown check `{kind}`"));
        }
    }
    Ok(())
}

/// Asks the model to translate `pseudocode` (written in `language`) into a
/// step-language draft. The answer is untrusted data; nothing is run here.
pub async fn draft<P: Provider>(
    ai: &Ai<P>,
    pseudocode: &str,
    language: &str,
) -> Result<Value, AiError> {
    let prompt = format!(
        "{PROMPT}{}\n\nThe pseudocode is in {language}; keep its names as written.",
        pseudocode.trim()
    );
    let out = ai.generate(&prompt, &schema()).await?;
    validate(&out).map_err(AiError::Provider)?;
    Ok(out)
}

/// `draft` with the real provider, for a course that has AI on.
pub async fn draft_for_course(
    course: &crate::course::Course,
    pseudocode: &str,
) -> Result<Value, AiError> {
    let ai = Ai::for_course(course, super::claude::ClaudeCli::new(None))?;
    draft(&ai, pseudocode, &course.language).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::Evaluation;
    use crate::course::parse_marker;
    use std::path::Path;
    use std::sync::Mutex;

    struct Fake(Value, Mutex<String>);

    impl Provider for Fake {
        async fn generate(&self, prompt: &str, _: &Value) -> Result<Value, AiError> {
            *self.1.lock().unwrap() = prompt.to_string();
            Ok(self.0.clone())
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!()
        }
    }

    fn good() -> Value {
        json!({
            "program": "proc main(A):\n    swap(A, 1, 2)  # 1",
            "entry": "main(A)",
            "input": { "A": [2, 1] },
            "checks": [{ "kind": "sorted", "var": "A" }]
        })
    }

    async fn run(answer: Value) -> Result<Value, AiError> {
        let course = parse_marker(Path::new("c"), r#"{"ai": true, "language": "de"}"#);
        let ai = Ai::for_course(&course, Fake(answer, Mutex::default())).unwrap();
        draft(&ai, "1 tausche A[1], A[2]", &course.language).await
    }

    #[tokio::test]
    async fn a_well_formed_answer_passes_through() {
        assert_eq!(run(good()).await.unwrap(), good());
    }

    #[tokio::test]
    async fn the_prompt_carries_the_pseudocode_and_its_language() {
        let course = parse_marker(Path::new("c"), r#"{"ai": true, "language": "de"}"#);
        let ai = Ai::for_course(&course, Fake(good(), Mutex::default())).unwrap();
        draft(&ai, "1 tausche A[1], A[2]", "de").await.unwrap();
        let seen = ai.0 .1.lock().unwrap().clone();
        assert!(seen.contains("1 tausche A[1], A[2]") && seen.contains("in de"));
    }

    #[tokio::test]
    async fn a_malformed_answer_is_rejected_with_the_reason() {
        let with = |key: &str, v: Value| {
            let mut d = good();
            d[key] = v;
            d
        };
        for (bad, why) in [
            (with("program", json!("  ")), "no program"),
            (with("program", json!("```\nx\n```")), "code fence"),
            (with("entry", json!("main")), "not a call"),
            (with("input", json!([1])), "not an object"),
            (with("checks", json!("sorted")), "not a list"),
            (
                with("checks", json!([{ "kind": "magic", "var": "A" }])),
                "unknown check",
            ),
        ] {
            match run(bad.clone()).await {
                Err(AiError::Provider(m)) => assert!(m.contains(why), "{bad}: {m}"),
                other => panic!("{bad}: {other:?}"),
            }
        }
    }

    #[tokio::test]
    async fn a_course_without_ai_never_reaches_the_model() {
        let course = parse_marker(Path::new("c"), "{}");
        assert!(matches!(
            Ai::for_course(&course, Fake(good(), Mutex::default())),
            Err(AiError::Disabled)
        ));
    }
}
