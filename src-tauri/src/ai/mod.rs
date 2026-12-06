//! The only seam between study code and a language model (ADR 0003). Study
//! code takes an [`Ai`], never a concrete provider, and an `Ai` can only be
//! built for a course that has opted in.

pub mod claude;
pub mod coding;
pub mod concepts;
pub mod critique;
pub mod diagram;
pub mod diagram_eval;
pub mod draft;
pub mod eval;
pub mod exam;
pub mod exercise;
pub mod fidelity;
pub mod flags;
pub mod flashcard;
pub mod items;
pub mod judge;
pub mod lecture;
pub mod pack;
pub mod past_exam;
pub mod practice;
pub mod process;
pub mod recall;
pub mod trace;
pub mod variant;

use crate::course::Course;
use serde_json::Value;
use std::future::Future;

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum AiError {
    #[error("AI is off for this course. Turn it on in the course settings.")]
    Disabled,
    #[error("{0}")]
    Provider(String),
}

pub struct Evaluation {
    pub score: f32,
    pub feedback: String,
}

/// A language model behind a fixed contract. Output is untrusted: callers
/// validate it before use.
pub trait Provider {
    /// Structured output for `prompt`, shaped by `schema`.
    fn generate(
        &self,
        prompt: &str,
        schema: &Value,
    ) -> impl Future<Output = Result<Value, AiError>> + Send;
    /// Like `generate`, with PNG `images` shown to the model after the prompt.
    fn generate_with_images(
        &self,
        _prompt: &str,
        _images: &[Vec<u8>],
        _schema: &Value,
    ) -> impl Future<Output = Result<Value, AiError>> + Send {
        async { Err(AiError::Provider("this provider cannot read images".into())) }
    }
    /// What this provider has billed so far, where it reports it.
    fn cost_usd(&self) -> f64 {
        0.0
    }
    /// Judge the user's `answer` to a study `item`.
    fn evaluate(
        &self,
        item: &str,
        answer: &str,
    ) -> impl Future<Output = Result<Evaluation, AiError>> + Send;
}

/// A provider bound to a course that opted in; the only way to call one.
pub struct Ai<P: Provider>(P);

impl<P: Provider> Ai<P> {
    pub fn for_course(course: &Course, provider: P) -> Result<Self, AiError> {
        if course.ai {
            Ok(Self(provider))
        } else {
            Err(AiError::Disabled)
        }
    }

    pub async fn generate(&self, prompt: &str, schema: &Value) -> Result<Value, AiError> {
        self.0.generate(prompt, schema).await
    }

    pub async fn generate_with_images(
        &self,
        prompt: &str,
        images: &[Vec<u8>],
        schema: &Value,
    ) -> Result<Value, AiError> {
        self.0.generate_with_images(prompt, images, schema).await
    }

    pub fn cost_usd(&self) -> f64 {
        self.0.cost_usd()
    }

    pub async fn evaluate(&self, item: &str, answer: &str) -> Result<Evaluation, AiError> {
        self.0.evaluate(item, answer).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::course::parse_marker;
    use std::path::Path;

    struct Fake;

    impl Provider for Fake {
        async fn generate(&self, prompt: &str, _: &Value) -> Result<Value, AiError> {
            Ok(serde_json::json!({ "echo": prompt }))
        }
        async fn evaluate(&self, _: &str, answer: &str) -> Result<Evaluation, AiError> {
            if answer.is_empty() {
                return Err(AiError::Provider("empty answer".into()));
            }
            Ok(Evaluation {
                score: 1.0,
                feedback: answer.into(),
            })
        }
    }

    fn course(marker: &str) -> Course {
        parse_marker(Path::new("c"), marker)
    }

    #[test]
    fn off_unless_the_course_opts_in() {
        for marker in ["", "{}", r#"{"ai": false}"#, r#"{"ai": "yes"}"#] {
            assert!(matches!(
                Ai::for_course(&course(marker), Fake),
                Err(AiError::Disabled)
            ));
        }
        assert!(Ai::for_course(&course(r#"{"ai": true}"#), Fake).is_ok());
    }

    #[tokio::test]
    async fn opted_in_course_reaches_the_provider() {
        let ai = Ai::for_course(&course(r#"{"ai": true}"#), Fake).unwrap();
        let out = ai.generate("hi", &Value::Null).await.unwrap();
        assert_eq!(out["echo"], "hi");
        assert_eq!(ai.evaluate("q", "a").await.unwrap().feedback, "a");
        assert_eq!(
            ai.evaluate("q", "").await.err(),
            Some(AiError::Provider("empty answer".into()))
        );
    }

    #[test]
    fn nothing_outside_ai_names_a_concrete_provider() {
        let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let mut stack = vec![src.clone()];
        while let Some(dir) = stack.pop() {
            for entry in std::fs::read_dir(&dir).unwrap() {
                let path = entry.unwrap().path();
                if path.is_dir() {
                    if path != src.join("ai") {
                        stack.push(path);
                    }
                } else if path.extension().is_some_and(|e| e == "rs") {
                    let text = std::fs::read_to_string(&path).unwrap();
                    assert!(!text.contains("ai::claude"), "{}", path.display());
                }
            }
        }
    }
}
