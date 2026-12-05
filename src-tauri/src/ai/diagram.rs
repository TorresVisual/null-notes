//! Image to Mermaid: one vision run turns a figure into a draft diagram block
//! (ADR 0003: AI output is a draft). The image file is never touched; the block
//! embeds it, so the reviewer compares the redraw against the original.

use super::{Ai, AiError, Provider};
use serde_json::{json, Value};

const HEADERS: &[&str] = &[
    "flowchart",
    "graph",
    "sequenceDiagram",
    "classDiagram",
    "stateDiagram",
    "erDiagram",
    "mindmap",
    "gantt",
    "pie",
    "journey",
    "timeline",
    "gitGraph",
];

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": { "mermaid": { "type": "string" } },
        "required": ["mermaid"],
        "additionalProperties": false
    })
}

const PROMPT: &str = "Redraw the figure in the image as a Mermaid diagram. Keep every node, edge \
and label exactly as drawn, in the figure's own language. Answer with the Mermaid source only. If \
the figure is not a graph, flow, state machine, tree or similar (a ring, a number line, a circuit), \
answer with an empty string.";

/// A syntax check without a Mermaid parser: a known diagram header, no code
/// fence, balanced brackets outside quoted labels. The editor's renderer is
/// the full parser; this keeps obvious garbage out of the note.
pub fn validate(source: &str) -> Result<(), String> {
    let first = source
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty() && !l.starts_with("%%"))
        .ok_or("the model drew nothing: this figure does not fit Mermaid")?;
    if source.contains("```") {
        return Err("the model wrapped the diagram in a code fence".into());
    }
    if !HEADERS.iter().any(|h| first.starts_with(h)) {
        return Err(format!("not a Mermaid diagram: starts with `{first}`"));
    }
    let (mut stack, mut quoted) = (Vec::new(), false);
    for c in source.chars() {
        match c {
            '"' => quoted = !quoted,
            '(' | '[' | '{' if !quoted => stack.push(c),
            ')' | ']' | '}' if !quoted => {
                let open = match c {
                    ')' => '(',
                    ']' => '[',
                    _ => '{',
                };
                if stack.pop() != Some(open) {
                    return Err(format!("unbalanced `{c}`"));
                }
            }
            _ => {}
        }
    }
    if quoted || !stack.is_empty() {
        return Err("unclosed bracket or quote".into());
    }
    Ok(())
}

/// The Markdown block for `source` redrawn from the image at `image` (a
/// Markdown-ready path, already URL-encoded).
pub fn block(source: &str, image: &str) -> String {
    format!(
        "<!--src:ai-->\n```mermaid\n{}\n```\n\n> [!warning] Draft diagram\n> Redrawn by AI from ![]({image}). Check it against the image.\n",
        source.trim()
    )
}

/// Redraws the PNG `image` as a draft Mermaid block. An invalid result is an
/// error naming what is wrong; nothing is written.
pub async fn convert<P: Provider>(
    ai: &Ai<P>,
    image: &[u8],
    image_ref: &str,
) -> Result<String, AiError> {
    let out = ai
        .generate_with_images(PROMPT, &[image.to_vec()], &schema())
        .await?;
    let source = out["mermaid"]
        .as_str()
        .ok_or_else(|| AiError::Provider("the model returned no mermaid".into()))?;
    validate(source).map_err(AiError::Provider)?;
    Ok(block(source, image_ref))
}

/// `convert` with the real provider, for a course that has AI on.
pub async fn convert_for_course(
    course: &crate::course::Course,
    image: &[u8],
    image_ref: &str,
) -> Result<String, AiError> {
    let ai = Ai::for_course(course, super::claude::ClaudeCli::new(None))?;
    convert(&ai, image, image_ref).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::Evaluation;
    use crate::course::parse_marker;
    use std::path::Path;

    struct Fake(&'static str);

    impl Provider for Fake {
        async fn generate(&self, _: &str, _: &Value) -> Result<Value, AiError> {
            unreachable!()
        }
        async fn generate_with_images(
            &self,
            _: &str,
            images: &[Vec<u8>],
            _: &Value,
        ) -> Result<Value, AiError> {
            assert_eq!(images.len(), 1);
            Ok(json!({ "mermaid": self.0 }))
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!()
        }
    }

    async fn run(answer: &'static str) -> Result<String, AiError> {
        let course = parse_marker(Path::new("c"), r#"{"ai": true}"#);
        let ai = Ai::for_course(&course, Fake(answer)).unwrap();
        convert(&ai, b"png", "L.pdf/fig%201.png").await
    }

    #[tokio::test]
    async fn a_valid_answer_is_a_draft_block_that_keeps_the_image() {
        let block = run("flowchart TD\n  A[Start] --> B{Done?}\n")
            .await
            .unwrap();
        assert!(block.starts_with("<!--src:ai-->\n```mermaid\nflowchart TD"));
        assert!(block.contains("[!warning] Draft diagram"));
        assert!(block.contains("![](L.pdf/fig%201.png)"));
    }

    #[tokio::test]
    async fn invalid_mermaid_is_rejected_with_the_reason() {
        for (bad, why) in [
            ("", "does not fit"),
            ("Here is your diagram", "not a Mermaid diagram"),
            ("```mermaid\nflowchart TD\n```", "code fence"),
            ("flowchart TD\n A[Start] --> B]", "unbalanced"),
            ("flowchart TD\n A[\"Start] --> B", "unclosed"),
        ] {
            match run(bad).await {
                Err(AiError::Provider(m)) => assert!(m.contains(why), "{bad:?}: {m}"),
                other => panic!("{bad:?}: {other:?}"),
            }
        }
    }

    #[tokio::test]
    async fn a_course_without_ai_never_reaches_the_model() {
        let course = parse_marker(Path::new("c"), "{}");
        assert!(matches!(
            Ai::for_course(&course, Fake("x")),
            Err(AiError::Disabled)
        ));
    }
}
