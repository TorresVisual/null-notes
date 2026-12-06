//! The answer evaluator: a model critiques a free-text answer. Its output is
//! advice for the student to read, never evidence. A `Critique` has no way to
//! become an attempt, and `study_attempts::is_evidence` refuses `by: "ai"`, so
//! mastery only moves from the student's own grade or a deterministic check.
//! Feedback and solution reveals carry links to the concepts' source slides.

use super::{Ai, AiError, Provider};
use crate::course::{Concept, Source};
use crate::study_item::{Item, Question};
use serde_json::{json, Value};

const PROMPT: &str = "Critique the student's answer to this question against the model answer. \
Say what is right, what is missing or wrong, and what to look at again. Be short and concrete. \
Do not reveal the model answer in full. `advice` is how complete the answer is, 0 (wrong) to 1 (complete); \
the student decides their own grade. \
When the answer is incomplete, `follow_up` is one short question that probes the missing part without giving it away.";

#[derive(Debug, Clone, PartialEq)]
pub struct Critique {
    /// The model's feedback, ending in a Sources line when the concepts have sources.
    pub feedback: String,
    /// Advisory only, 0 to 1.
    pub advice: f64,
    /// `[[Lecture 03#s12]]` links to where the item's concepts come from.
    pub sources: Vec<String>,
    /// A narrower question that probes what an incomplete answer left out.
    pub follow_up: Option<String>,
}

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "feedback": { "type": "string" },
            "advice": { "type": "number", "minimum": 0, "maximum": 1 },
            "follow_up": { "type": "string" }
        },
        "required": ["feedback", "advice"],
        "additionalProperties": false
    })
}

fn link(s: &Source) -> String {
    match &s.anchor {
        Some(a) => format!("[[{}#{a}]]", s.note),
        None => format!("[[{}]]", s.note),
    }
}

/// The source links of the item's concepts, each once, in concept order.
pub fn source_links(item: &Item, concepts: &[Concept]) -> Vec<String> {
    let mut links: Vec<String> = Vec::new();
    for c in concepts.iter().filter(|c| item.concepts.contains(&c.name)) {
        for l in c.sources.iter().map(link) {
            if !links.contains(&l) {
                links.push(l);
            }
        }
    }
    links
}

/// `text` followed by a Sources line; unchanged when there are no links. Used
/// for the model's feedback and for a revealed solution alike.
pub fn with_sources(text: &str, links: &[String]) -> String {
    if links.is_empty() {
        return text.to_string();
    }
    format!("{text}\n\nSources: {}", links.join(", "))
}

pub async fn critique<P: Provider>(
    ai: &Ai<P>,
    item: &Item,
    question: &Question,
    answer: &str,
    concepts: &[Concept],
) -> Result<Critique, AiError> {
    let prompt = format!(
        "{PROMPT}\n\nQuestion:\n{}\n\nModel answer:\n{}\n\nStudent's answer:\n{answer}",
        question.prompt, question.answer
    );
    let out = ai.generate(&prompt, &schema()).await?;
    let (Some(feedback), Some(advice)) = (
        out["feedback"]
            .as_str()
            .map(str::trim)
            .filter(|f| !f.is_empty()),
        out["advice"].as_f64().filter(|a| (0.0..=1.0).contains(a)),
    ) else {
        return Err(AiError::Provider(
            "the model returned a critique of the wrong shape".into(),
        ));
    };
    let sources = source_links(item, concepts);
    Ok(Critique {
        feedback: with_sources(feedback, &sources),
        advice,
        sources,
        follow_up: out["follow_up"]
            .as_str()
            .map(str::trim)
            .filter(|f| !f.is_empty())
            .map(str::to_string),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::Evaluation;
    use crate::course::parse_marker;
    use crate::study_item::{Content, Kind};
    use std::path::Path;
    use std::sync::Mutex;

    struct Fake(Value, Mutex<Vec<String>>);

    impl Provider for Fake {
        async fn generate(&self, prompt: &str, _: &Value) -> Result<Value, AiError> {
            self.1.lock().unwrap().push(prompt.to_string());
            Ok(self.0.clone())
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!("the critique has its own interface")
        }
    }

    fn question() -> Question {
        Question {
            id: "q1".into(),
            prompt: "Why is halting undecidable?".into(),
            answer: "Diagonal argument.".into(),
            hints: Vec::new(),
            language: None,
            starter: None,
            tests: None,
        }
    }

    fn item() -> Item {
        Item {
            kind: Kind::Recall,
            concepts: vec!["Halting problem".into(), "Diagonalisation".into()],
            source: "[[L3#s1]]".into(),
            version: 1,
            source_hash: None,
            difficulty: None,
            verified: None,
            content: Content::Questions(vec![question()]),
        }
    }

    fn concept(name: &str, sources: &[(&str, Option<&str>)]) -> Concept {
        Concept {
            course_path: "Logic".into(),
            name: name.into(),
            lecture: None,
            requires: Vec::new(),
            sources: sources
                .iter()
                .map(|(note, a)| Source {
                    note: note.to_string(),
                    anchor: a.map(str::to_string),
                })
                .collect(),
        }
    }

    fn concepts() -> Vec<Concept> {
        vec![
            concept("Halting problem", &[("L3", Some("s1")), ("L3", Some("s2"))]),
            concept("Diagonalisation", &[("L3", Some("s2")), ("L4", None)]),
            concept("Unrelated", &[("L9", Some("s9"))]),
        ]
    }

    fn fake(out: Value) -> Ai<Fake> {
        let course = parse_marker(Path::new("c"), r#"{"ai": true}"#);
        Ai::for_course(&course, Fake(out, Mutex::default())).unwrap()
    }

    #[test]
    fn links_come_from_the_items_concepts_once_each() {
        assert_eq!(
            source_links(&item(), &concepts()),
            ["[[L3#s1]]", "[[L3#s2]]", "[[L4]]"]
        );
        assert_eq!(with_sources("Model answer.", &[]), "Model answer.");
        assert_eq!(
            with_sources("Model answer.", &["[[L3#s1]]".into()]),
            "Model answer.\n\nSources: [[L3#s1]]"
        );
    }

    #[tokio::test]
    async fn feedback_links_the_sources_and_the_advice_stays_advice() {
        let ai = fake(json!({ "feedback": "Mention the diagonal.", "advice": 0.4 }));
        let c = critique(&ai, &item(), &question(), "It loops.", &concepts())
            .await
            .unwrap();
        assert_eq!(
            c.feedback,
            "Mention the diagonal.\n\nSources: [[L3#s1]], [[L3#s2]], [[L4]]"
        );
        assert_eq!(c.advice, 0.4);
        assert_eq!(c.follow_up, None);
        let prompt = ai.0 .1.lock().unwrap()[0].clone();
        assert!(prompt.contains("Student's answer:\nIt loops."));
        assert!(prompt.contains("Diagonal argument."));
    }

    #[tokio::test]
    async fn an_incomplete_answer_may_carry_a_follow_up() {
        let ai = fake(
            json!({ "feedback": "f", "advice": 0.3, "follow_up": " What breaks if H(H) halts? " }),
        );
        let c = critique(&ai, &item(), &question(), "It loops.", &[])
            .await
            .unwrap();
        assert_eq!(c.follow_up.as_deref(), Some("What breaks if H(H) halts?"));
    }

    #[tokio::test]
    async fn a_malformed_critique_is_refused() {
        for bad in [
            json!({ "feedback": "x", "advice": 1.5 }),
            json!({ "feedback": " ", "advice": 0.5 }),
            json!({ "advice": 0.5 }),
        ] {
            assert!(critique(&fake(bad), &item(), &question(), "a", &[])
                .await
                .is_err());
        }
    }
}
