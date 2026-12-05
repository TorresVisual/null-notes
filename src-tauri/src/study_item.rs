use crate::note_text::split_frontmatter;
use crate::properties::{frontmatter_for, parse_properties, Properties};

pub const STUDY_DIR: &str = "Study";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Flashcard,
    Recall,
    Exercise,
    Coding,
}

impl Kind {
    pub fn name(self) -> &'static str {
        match self {
            Kind::Flashcard => "flashcard",
            Kind::Recall => "recall",
            Kind::Exercise => "exercise",
            Kind::Coding => "coding",
        }
    }

    fn from_name(name: &str) -> Option<Kind> {
        [Kind::Flashcard, Kind::Recall, Kind::Exercise, Kind::Coding]
            .into_iter()
            .find(|k| k.name() == name)
    }
}

/// One question of a recall, exercise or coding item: the `## qN` section, whose
/// `qN` is the anchor an attempt cites.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Question {
    pub id: String,
    pub prompt: String,
    pub answer: String,
    /// Nudges toward the answer, gentlest first; each is a `> [!hint]` callout.
    pub hints: Vec<String>,
    pub language: Option<String>,
    pub starter: Option<String>,
    pub tests: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Content {
    /// A flashcard item's body is the existing card syntax, kept verbatim.
    Cards(String),
    Questions(Vec<Question>),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Item {
    pub kind: Kind,
    pub concepts: Vec<String>,
    pub source: String,
    pub version: u32,
    /// `source_hash` of the source note when the item was made; `None` for items with no source note.
    pub source_hash: Option<String>,
    /// `easy`, `medium` or `hard`; `None` when not graded.
    pub difficulty: Option<String>,
    /// `Some(false)` when a generated solution could not be checked; `None` for items never checked.
    pub verified: Option<bool>,
    pub content: Content,
}

impl Item {
    /// The note a `[[Lecture 03#s12]]` source names; `None` for `user`, `ai` or anything not a link.
    pub fn source_note(&self) -> Option<String> {
        link_name(&self.source)
    }
}

/// A fixed-algorithm (FNV-1a) hash of a note's body, frontmatter excluded, so
/// the stored value means the same on every machine and Rust version.
pub fn source_hash(note: &str) -> String {
    let body = split_frontmatter(note).1;
    let hash = body.bytes().fold(0xcbf29ce484222325u64, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x100000001b3)
    });
    format!("{hash:016x}")
}

fn link_name(text: &str) -> Option<String> {
    let inner = text.trim().strip_prefix("[[")?.strip_suffix("]]")?;
    let name = inner.split(['|', '#']).next()?;
    (!name.is_empty()).then(|| name.to_string())
}

fn fence_open(line: &str) -> Option<(&str, &str)> {
    let info = line.strip_prefix("```")?;
    let mut words = info.split_whitespace();
    let (first, second) = (words.next()?, words.next()?);
    matches!(second, "starter" | "tests").then_some((first, second))
}

fn parse_question(id: &str, lines: &[&str]) -> Question {
    let mut q = Question {
        id: id.to_string(),
        prompt: String::new(),
        answer: String::new(),
        hints: Vec::new(),
        language: None,
        starter: None,
        tests: None,
    };
    let (mut prompt, mut answer) = (Vec::new(), Vec::new());
    let mut hints: Vec<Vec<&str>> = Vec::new();
    let (mut in_answer, mut in_hint) = (false, false);
    let mut block: Option<(&str, Vec<&str>)> = None;
    let mut plain_fence = false;
    for line in lines {
        if let Some((role, code)) = block.as_mut() {
            if *line == "```" {
                let text = code.join("\n");
                if *role == "starter" {
                    q.starter = Some(text);
                } else {
                    q.tests = Some(text);
                }
                block = None;
            } else {
                code.push(line);
            }
        } else if plain_fence {
            plain_fence = *line != "```";
            prompt.push(*line);
        } else if let Some((language, role)) = fence_open(line) {
            q.language = Some(language.to_string());
            block = Some((role, Vec::new()));
        } else if line.starts_with("> [!hint]") {
            (in_hint, in_answer) = (true, false);
            hints.push(Vec::new());
        } else if line.starts_with("> [!answer]") {
            (in_hint, in_answer) = (false, true);
        } else if (in_answer || in_hint) && line.starts_with('>') {
            let rest = &line[1..];
            let rest = rest.strip_prefix(' ').unwrap_or(rest);
            match hints.last_mut() {
                Some(hint) if in_hint => hint.push(rest),
                _ => answer.push(rest),
            }
        } else {
            plain_fence = line.starts_with("```");
            prompt.push(*line);
        }
    }
    q.prompt = prompt.join("\n").trim().to_string();
    q.answer = answer.join("\n");
    q.hints = hints.iter().map(|h| h.join("\n")).collect();
    q
}

fn parse_questions(body: &str) -> Vec<Question> {
    let mut sections: Vec<(String, Vec<&str>)> = Vec::new();
    let mut fenced = false;
    for line in body.lines() {
        if line.starts_with("```") {
            fenced = !fenced;
        }
        let id = (!fenced)
            .then(|| line.strip_prefix("## "))
            .flatten()
            .map(str::trim)
            .filter(|id| id.starts_with('q') && id[1..].chars().all(|c| c.is_ascii_digit()));
        match (id, sections.last_mut()) {
            (Some(id), _) => sections.push((id.to_string(), Vec::new())),
            (None, Some((_, lines))) => lines.push(line),
            (None, None) => {}
        }
    }
    sections
        .iter()
        .map(|(id, lines)| parse_question(id, lines))
        .collect()
}

/// Reads a note in a course's `Study/` folder. Fails when `type` is missing or
/// not one of the four kinds; a missing `version` is 1 and a missing `source` is `user`.
pub fn parse_item(text: &str) -> Result<Item, String> {
    let (front, body) = split_frontmatter(text);
    let props = parse_properties(front)?;
    let kind = props
        .get("type")
        .and_then(|t| t.as_str())
        .and_then(Kind::from_name)
        .ok_or("type must be flashcard, recall, exercise or coding")?;
    let concepts = match props.get("concepts") {
        Some(serde_json::Value::Array(items)) => items
            .iter()
            .filter_map(|i| link_name(i.as_str()?))
            .collect(),
        _ => Vec::new(),
    };
    let content = if kind == Kind::Flashcard {
        Content::Cards(body.strip_prefix('\n').unwrap_or(body).to_string())
    } else {
        Content::Questions(parse_questions(body))
    };
    Ok(Item {
        kind,
        concepts,
        source: props
            .get("source")
            .and_then(|s| s.as_str())
            .unwrap_or("user")
            .to_string(),
        version: props.get("version").and_then(|v| v.as_u64()).unwrap_or(1) as u32,
        source_hash: props
            .get("source_hash")
            .and_then(|h| h.as_str())
            .map(str::to_string),
        difficulty: props
            .get("difficulty")
            .and_then(|d| d.as_str())
            .map(str::to_string),
        verified: props.get("verified").and_then(|v| v.as_bool()),
        content,
    })
}

fn render_question(q: &Question) -> String {
    let mut out = format!("## {}\n\n{}\n\n", q.id, q.prompt);
    let language = q.language.as_deref().unwrap_or("text");
    for (role, code) in [("starter", &q.starter), ("tests", &q.tests)] {
        if let Some(code) = code {
            out.push_str(&format!("```{language} {role}\n{code}\n```\n\n"));
        }
    }
    for hint in &q.hints {
        out.push_str(&callout("hint", hint));
        out.push('\n');
    }
    out.push_str(&callout("answer", &q.answer));
    out
}

fn callout(name: &str, text: &str) -> String {
    let mut out = format!("> [!{name}]\n");
    for line in text.lines() {
        out.push_str(&if line.is_empty() {
            ">\n".to_string()
        } else {
            format!("> {line}\n")
        });
    }
    out
}

/// The note text for an item; `parse_item` reads it back unchanged.
pub fn render_item(item: &Item) -> String {
    let mut props = Properties::new();
    props.insert("type".into(), item.kind.name().into());
    let links: Vec<String> = item.concepts.iter().map(|c| format!("[[{c}]]")).collect();
    props.insert("concepts".into(), links.into());
    props.insert("source".into(), item.source.clone().into());
    props.insert("version".into(), item.version.into());
    if let Some(hash) = &item.source_hash {
        props.insert("source_hash".into(), hash.clone().into());
    }
    if let Some(difficulty) = &item.difficulty {
        props.insert("difficulty".into(), difficulty.clone().into());
    }
    if let Some(verified) = item.verified {
        props.insert("verified".into(), verified.into());
    }
    let body = match &item.content {
        Content::Cards(text) => text.clone(),
        Content::Questions(qs) => qs
            .iter()
            .map(render_question)
            .collect::<Vec<_>>()
            .join("\n"),
    };
    format!("{}\n{body}", frontmatter_for(&props))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn question(id: &str) -> Question {
        Question {
            id: id.into(),
            prompt: "Why is the halting problem undecidable?".into(),
            answer: "A diagonal argument.\n\nNo decider can survive it.".into(),
            hints: Vec::new(),
            language: None,
            starter: None,
            tests: None,
        }
    }

    fn item(kind: Kind, content: Content) -> Item {
        Item {
            kind,
            concepts: vec!["Halting Problem".into(), "Reductions".into()],
            source: "[[Lecture 03#s12]]".into(),
            version: 3,
            source_hash: Some("00ff00ff00ff00ff".into()),
            difficulty: None,
            verified: None,
            content,
        }
    }

    fn round_trips(item: Item) {
        assert_eq!(parse_item(&render_item(&item)).unwrap(), item);
    }

    #[test]
    fn recall_round_trips() {
        round_trips(item(
            Kind::Recall,
            Content::Questions(vec![question("q1"), question("q2")]),
        ));
    }

    #[test]
    fn exercise_with_a_code_fence_in_the_prompt_round_trips() {
        let mut q = question("q1");
        q.prompt = "Trace this:\n\n```python\n## q9\nx = 1\n```\n\nWhat is x?".into();
        round_trips(item(Kind::Exercise, Content::Questions(vec![q])));
    }

    #[test]
    fn exercise_round_trips_with_hints_difficulty_and_verification() {
        let mut q = question("q1");
        q.hints = vec![
            "Think of a table.".into(),
            "Flip the diagonal.

Then compare."
                .into(),
        ];
        let mut it = item(Kind::Exercise, Content::Questions(vec![q, question("q2")]));
        it.difficulty = Some("hard".into());
        it.verified = Some(false);
        round_trips(it);
    }

    #[test]
    fn coding_round_trips_with_starter_and_tests() {
        let mut q = question("q1");
        q.language = Some("python".into());
        q.starter = Some("def f(x):\n    pass".into());
        q.tests = Some("assert f(1) == 1".into());
        round_trips(item(Kind::Coding, Content::Questions(vec![q])));
    }

    #[test]
    fn a_flashcard_item_keeps_existing_card_syntax_verbatim() {
        let cards = "What is P? :: Decidable in polynomial time\n\nThe {{halting}} problem\n";
        let rendered = render_item(&item(Kind::Flashcard, Content::Cards(cards.into())));
        assert!(rendered.ends_with(cards));
        round_trips(item(Kind::Flashcard, Content::Cards(cards.into())));
    }

    #[test]
    fn source_and_version_default_and_an_unknown_type_is_refused() {
        let plain = parse_item("---\ntype: recall\n---\n## q1\n\nWhy?\n").unwrap();
        assert_eq!((plain.source.as_str(), plain.version), ("user", 1));
        assert!(parse_item("---\ntype: exam\n---\n").is_err());
        assert!(parse_item("no frontmatter").is_err());
    }
}
