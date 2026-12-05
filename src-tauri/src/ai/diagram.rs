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

const SVG_PROMPT: &str =
    "Redraw the figure in the image as one self-contained SVG with a viewBox. \
Keep every shape, label and position as drawn, in the figure's own language. Use plain shapes and \
text only: no script, no external references. Answer with the SVG source only.";

fn svg_schema() -> Value {
    json!({
        "type": "object",
        "properties": { "svg": { "type": "string" } },
        "required": ["svg"],
        "additionalProperties": false
    })
}

/// The SVG is shown as an `<img>`, where script never runs, but it is a file
/// in the workspace that other tools open, so active content is refused.
pub fn validate_svg(source: &str) -> Result<(), String> {
    let s = source.trim();
    if !s.starts_with("<svg") || !s.ends_with("</svg>") {
        return Err("not an SVG document".into());
    }
    let lower = s.to_ascii_lowercase();
    for banned in ["<script", "<foreignobject", "javascript:", "<!entity"] {
        if lower.contains(banned) {
            return Err(format!("the SVG contains `{banned}`"));
        }
    }
    if lower
        .split(|c: char| c.is_whitespace() || c == '"' || c == '\'')
        .any(|w| w.starts_with("on") && w.contains('='))
    {
        return Err("the SVG contains an event handler".into());
    }
    Ok(())
}

/// The Markdown block embedding the redrawn SVG at `svg` and the original at
/// `image` (both Markdown-ready paths).
pub fn svg_block(svg: &str, image: &str) -> String {
    format!(
        "<!--src:ai-->\n![]({svg})\n\n> [!warning] Draft diagram\n> Redrawn by AI as SVG from ![]({image}). Check it against the image.\n"
    )
}

/// Redraws the PNG `image` as SVG source, for figures Mermaid cannot express
/// (rings, number lines). An invalid result is an error; nothing is written.
pub async fn convert_svg<P: Provider>(ai: &Ai<P>, image: &[u8]) -> Result<String, AiError> {
    let out = ai
        .generate_with_images(SVG_PROMPT, &[image.to_vec()], &svg_schema())
        .await?;
    let svg = out["svg"]
        .as_str()
        .ok_or_else(|| AiError::Provider("the model returned no svg".into()))?;
    validate_svg(svg).map_err(AiError::Provider)?;
    Ok(svg.trim().to_string())
}

/// `convert_svg` with the real provider, for a course that has AI on.
pub async fn convert_svg_for_course(
    course: &crate::course::Course,
    image: &[u8],
) -> Result<String, AiError> {
    let ai = Ai::for_course(course, super::claude::ClaudeCli::new(None))?;
    convert_svg(&ai, image).await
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
            Ok(json!({ "mermaid": self.0, "svg": self.0 }))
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
    async fn a_figure_mermaid_cannot_express_becomes_a_checked_svg() {
        let course = parse_marker(Path::new("c"), r#"{"ai": true}"#);
        let ok = "<svg viewBox=\"0 0 9 9\"><circle r=\"4\"/></svg>";
        let ai = Ai::for_course(&course, Fake(ok)).unwrap();
        assert_eq!(convert_svg(&ai, b"png").await.unwrap(), ok);

        for (bad, why) in [
            ("", "not an SVG"),
            ("<svg><script>x</script></svg>", "<script"),
            ("<svg onload=\"x()\"></svg>", "event handler"),
            ("<svg><a href=\"javascript:x\"/></svg>", "javascript:"),
        ] {
            let ai = Ai::for_course(&course, Fake(bad)).unwrap();
            match convert_svg(&ai, b"png").await {
                Err(AiError::Provider(m)) => assert!(m.contains(why), "{bad:?}: {m}"),
                other => panic!("{bad:?}: {other:?}"),
            }
        }
    }

    #[test]
    fn the_svg_block_is_a_draft_embedding_both_images() {
        let b = svg_block("L.assets/fig-redraw.svg", "L.pdf/fig%201.png");
        assert!(b.starts_with("<!--src:ai-->\n![](L.assets/fig-redraw.svg)"));
        assert!(b.contains("[!warning] Draft diagram"));
        assert!(b.contains("![](L.pdf/fig%201.png)"));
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
