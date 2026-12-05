//! Flashcard generation (ADR 0003: AI output is a draft). From an approved
//! lecture note the model writes cards that ask for production, never
//! recognition (`Q :: A` and cloze, no multiple choice), in varied forms. Each
//! answer is then checked against the note: one it contradicts is dropped, one
//! the model cannot check keeps `verified: false` so review flags it. A card
//! that repeats one already in the lecture note or `Study/`, or one written
//! earlier in the same run, is skipped.

use super::claude::ClaudeCli;
use super::concepts::Report;
use super::recall::{approved_concepts, cited_slides, traced};
use super::{draft, Ai, AiError, Provider};
use crate::commands::notes::{extract_cards, split_frontmatter};
use crate::course::Course;
use crate::models::CardKind;
use crate::study_item::{parse_item, render_item, source_hash, Content, Item, Kind, STUDY_DIR};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::Path;

const FORMS: [&str; 2] = ["qa", "cloze"];

/// Cards whose question opens with the same two words beyond this are skipped.
const MAX_SAME_STEM: usize = 2;
/// Word overlap (Jaccard) from which two cards count as the same.
const NEAR_DUPLICATE: f32 = 0.7;

const PROMPT: &str = "Write flashcards from these lecture notes. \
Every card must make the student produce the answer, never pick it: no multiple choice, no yes/no questions, \
no \"which of these\". Forms: `qa` (`front` is the question, `back` the short answer) and \
`cloze` (`front` is one sentence from the notes with the key term wrapped in {{double braces}}; `back` is empty). \
Mix definitions, applications (a small situation or example the student must work out) and \"why\" questions, \
and vary how questions open: do not start many with the same words. \
Each card tests one fact, uses only what the notes say, and must not repeat another card. \
Each card needs the slide numbers it comes from (the notes cite slides as `<!--sN-->`; N is the slide number) \
and the names of the listed concepts it tests, spelled exactly as listed.";

const CHECK_PROMPT: &str = "Check this flashcard against the lecture notes. \
`checkable` is false when the notes do not settle it; otherwise `correct` says whether the answer \
(for a cloze, the sentence with its braces removed) is stated by the notes and not contradicted by them.";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Card {
    /// The card in the existing syntax: `Q :: A`, or a cloze sentence.
    pub line: String,
    pub concepts: Vec<String>,
    pub slides: Vec<String>,
    /// `false` when the answer could not be checked against the note.
    pub verified: bool,
}

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "cards": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "form": { "type": "string", "enum": FORMS },
                        "front": { "type": "string" },
                        "back": { "type": "string" },
                        "concepts": { "type": "array", "items": { "type": "string" } },
                        "slides": { "type": "array", "items": { "type": "integer" } }
                    },
                    "required": ["form", "front", "back", "concepts", "slides"]
                }
            }
        },
        "required": ["cards"],
        "additionalProperties": false
    })
}

fn check_schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "checkable": { "type": "boolean" },
            "correct": { "type": "boolean" }
        },
        "required": ["checkable", "correct"],
        "additionalProperties": false
    })
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The card as one line of the existing syntax, or `None` when it would not
/// read back as the card it was meant to be.
fn card_line(form: &str, front: &str, back: &str) -> Option<String> {
    let (front, back) = (one_line(front), one_line(back));
    let line = match form {
        "qa" if !front.is_empty() && !back.is_empty() => format!("{front} :: {back}"),
        "cloze" if front.contains("{{") => front.clone(),
        _ => return None,
    };
    let read = extract_cards(&line);
    let intended = form == "cloze" || read.first().is_some_and(|c| c.front == front);
    (read.len() == 1 && intended).then_some(line)
}

fn words(text: &str) -> HashSet<String> {
    text.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_string)
        .collect()
}

/// What a card says (its words, front and back read back) and how its question opens.
type Signature = (HashSet<String>, Option<String>);

fn signatures(text: &str) -> Vec<Signature> {
    extract_cards(text)
        .iter()
        .map(|c| {
            let stem = (c.kind == CardKind::Qa)
                .then(|| {
                    let first: Vec<String> = c
                        .front
                        .split_whitespace()
                        .take(2)
                        .map(str::to_lowercase)
                        .collect();
                    (first.len() == 2).then(|| first.join(" "))
                })
                .flatten();
            (words(&format!("{} {}", c.front, c.back)), stem)
        })
        .collect()
}

fn same_card(a: &HashSet<String>, b: &HashSet<String>) -> bool {
    let union = a.union(b).count();
    union > 0 && a.intersection(b).count() as f32 / union as f32 >= NEAR_DUPLICATE
}

/// Keeps cards that are new: not a near-duplicate of an `existing` card or an
/// earlier one of this set, and not one more question opening like two others.
fn varied(cards: Vec<Card>, existing: Vec<Signature>) -> Vec<Card> {
    let mut seen = existing;
    let mut kept = Vec::new();
    for card in cards {
        let Some((words, stem)) = signatures(&card.line).pop() else {
            continue;
        };
        let crowded = stem.as_ref().is_some_and(|s| {
            seen.iter().filter(|(_, t)| t.as_ref() == Some(s)).count() >= MAX_SAME_STEM
        });
        if crowded || seen.iter().any(|(w, _)| same_card(w, &words)) {
            continue;
        }
        seen.push((words, stem));
        kept.push(card);
    }
    kept
}

/// Keeps what can be traced: a known form, a card that reads back as one, only
/// slides the note cites and only listed concepts.
fn parse(out: &Value, cited: &HashSet<String>, known: &[String]) -> Result<Vec<Card>, AiError> {
    let items = out["cards"]
        .as_array()
        .ok_or_else(|| AiError::Provider("the model returned no card list".into()))?;
    let text = |v: &Value| v.as_str().unwrap_or("").trim().to_string();
    let cards: Vec<Card> = items
        .iter()
        .filter_map(|item| {
            let (slides, concepts) = traced(item, cited, known)?;
            let line = card_line(
                &text(&item["form"]),
                &text(&item["front"]),
                &text(&item["back"]),
            )?;
            Some(Card {
                line,
                concepts,
                slides,
                verified: false,
            })
        })
        .collect();
    if cards.is_empty() {
        return Err(AiError::Provider(
            "the model returned no card that cites the notes".into(),
        ));
    }
    Ok(cards)
}

/// The second run: `Some(true)` the note states the answer, `Some(false)` it
/// does not, `None` the model could not tell (or could not be asked).
async fn check<P: Provider>(ai: &Ai<P>, body: &str, card: &Card) -> Option<bool> {
    let prompt = format!("{CHECK_PROMPT}\n\nCard:\n{}\n\nNotes:\n{body}", card.line);
    let out = ai.generate(&prompt, &check_schema()).await.ok()?;
    out["checkable"]
        .as_bool()?
        .then(|| out["correct"].as_bool())
        .flatten()
}

/// The cards of every flashcard item in `Study/`, whatever its status.
async fn study_cards(course_dir: &Path) -> Vec<String> {
    let mut found = Vec::new();
    if let Ok(mut entries) = tokio::fs::read_dir(course_dir.join(STUDY_DIR)).await {
        while let Ok(Some(entry)) = entries.next_entry().await {
            let Ok(text) = tokio::fs::read_to_string(entry.path()).await else {
                continue;
            };
            if let Ok(Item {
                content: Content::Cards(cards),
                ..
            }) = parse_item(&text)
            {
                found.push(cards);
            }
        }
    }
    found
}

/// Generates cards from `note`, which must be approved, about the approved
/// `concepts` of that lecture. `existing` is text that already holds cards (the
/// lecture note, `Study/` items); duplicates of them are skipped. Each answer is
/// checked against the note. Nothing is written.
pub async fn generate<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    note: &str,
    concepts: &[String],
    existing: &[String],
) -> Result<Vec<Card>, AiError> {
    if draft::status_of(note).as_deref() != Some("approved") {
        return Err(AiError::Provider(
            "flashcards are only generated from an approved note".into(),
        ));
    }
    if concepts.is_empty() {
        return Err(AiError::Provider(
            "approve this lecture's concepts first".into(),
        ));
    }
    let body = split_frontmatter(note).1.trim();
    let prompt = format!(
        "{PROMPT} Write the cards in {}.\n\nConcepts: {}\n\n{body}",
        course.language,
        concepts.join("; ")
    );
    let drafted = parse(
        &ai.generate(&prompt, &schema()).await?,
        &cited_slides(body),
        concepts,
    )?;
    let known: Vec<Signature> = existing.iter().flat_map(|t| signatures(t)).collect();
    let mut checked = Vec::new();
    for mut card in varied(drafted, known) {
        match check(ai, body, &card).await {
            Some(false) => continue,
            verdict => card.verified = verdict == Some(true),
        }
        checked.push(card);
    }
    if checked.is_empty() {
        return Err(AiError::Provider("no new card passed its check".into()));
    }
    Ok(checked)
}

fn item_of(c: &Card, lecture: &str, note: &str) -> Item {
    Item {
        kind: Kind::Flashcard,
        concepts: c.concepts.clone(),
        source: format!("[[{lecture}#{}]]", c.slides[0]),
        version: 1,
        source_hash: Some(source_hash(note)),
        difficulty: None,
        verified: Some(c.verified),
        content: Content::Cards(format!("{}\n", c.line)),
    }
}

/// Writes each card as a draft item in `<course_dir>/Study/`, numbered after
/// the cards already there so an earlier one is never overwritten.
pub async fn write(
    course_dir: &Path,
    lecture: &str,
    note: &str,
    cards: &[Card],
) -> anyhow::Result<Report> {
    let dir = course_dir.join(STUDY_DIR);
    tokio::fs::create_dir_all(&dir).await?;
    let mut report = Report {
        written: 0,
        kept: 0,
    };
    let mut n = 0;
    for c in cards {
        let path = loop {
            n += 1;
            let path = dir.join(format!("{lecture} card {n}.md"));
            if !path.exists() {
                break path;
            }
        };
        match draft::submit(&path, &render_item(&item_of(c, lecture, note))).await? {
            draft::Outcome::Written => report.written += 1,
            draft::Outcome::Kept => report.kept += 1,
        }
    }
    Ok(report)
}

/// Generates from the approved lecture note at `lecture` and writes the drafts.
pub async fn run<P: Provider>(
    ai: &Ai<P>,
    course: &Course,
    lecture: &Path,
) -> anyhow::Result<Report> {
    let course_dir = Path::new(&course.path);
    let note = tokio::fs::read_to_string(lecture).await?;
    let name = lecture.file_stem().unwrap_or_default().to_string_lossy();
    let concepts = approved_concepts(course_dir, &name).await;
    let mut existing = study_cards(course_dir).await;
    existing.push(split_frontmatter(&note).1.to_string());
    let cards = generate(ai, course, &note, &concepts, &existing).await?;
    tracing::info!(
        pack = super::pack::version(),
        items = cards.len(),
        "flashcard drafts"
    );
    write(course_dir, &name, &note, &cards).await
}

pub async fn run_for_course(course: &Course, lecture: &Path) -> anyhow::Result<Report> {
    let ai = Ai::for_course(course, ClaudeCli::new(None))?;
    run(&ai, course, lecture).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::items;
    use crate::ai::Evaluation;
    use crate::course::{parse_marker, CONCEPTS_DIR};
    use std::path::PathBuf;
    use std::sync::Mutex;

    /// Answers the generation call with `.0` and each check call with the next of `.1`.
    struct Fake(Value, Mutex<Vec<Value>>, Mutex<Vec<String>>);

    impl Provider for Fake {
        async fn generate(&self, prompt: &str, schema: &Value) -> Result<Value, AiError> {
            self.2.lock().unwrap().push(prompt.to_string());
            if schema["properties"]["cards"].is_object() {
                return Ok(self.0.clone());
            }
            self.1
                .lock()
                .unwrap()
                .pop()
                .ok_or_else(|| AiError::Provider("no check".into()))
        }
        async fn evaluate(&self, _: &str, _: &str) -> Result<Evaluation, AiError> {
            unreachable!()
        }
    }

    const LECTURE: &str = "---\nlecture: 3\nstatus: approved\n---\n# L3\n<!--s1-->\nThe Halting problem is undecidable.\n\n<!--s2-->\nDiagonalisation proves it.\n\nWhat is a decider :: A total Turing machine\n";

    fn setup() -> (tempfile::TempDir, Course, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("Logic");
        std::fs::create_dir_all(dir.join(CONCEPTS_DIR)).unwrap();
        let note = dir.join("L3.md");
        std::fs::write(&note, LECTURE).unwrap();
        for name in ["Halting problem", "Diagonalisation"] {
            let text = format!(
                "---\nstatus: approved\nconcept: {name}\nlecture: \"[[L3]]\"\n---\nDefinition.\n"
            );
            std::fs::write(dir.join(CONCEPTS_DIR).join(format!("{name}.md")), text).unwrap();
        }
        let course = parse_marker(&dir, r#"{"ai": true, "language": "de"}"#);
        (tmp, course, note)
    }

    fn card(form: &str, front: &str, back: &str) -> Value {
        json!({ "form": form, "front": front, "back": back,
                "concepts": ["Halting problem"], "slides": [1] })
    }

    fn answer() -> Value {
        let mut uncited = card("qa", "Why uncited?", "x");
        uncited["slides"] = json!([9]);
        json!({ "cards": [
            card("qa", "Why can no program decide halting?", "A diagonal argument defeats any decider."),
            card("cloze", "Halting is {{undecidable}} in general.", ""),
            card("qa", "A program asks if it halts on itself. What follows?", "Contradiction, so no decider exists."),
            card("qa", "Why can no program decide halting in general?", "A diagonal argument defeats every decider."),
            card("qa", "What is a decider?", "A total Turing machine."),
            card("qa", "What is halting?", "Stopping on every input."),
            card("qa", "What is diagonalisation?", "A proof technique."),
            card("qa", "What is a reduction?", "A mapping between problems."),
            card("mc", "Which one?", "x"),
            card("qa", "No answer", ""),
            card("qa", "Has :: inside", "x"),
            card("cloze", "No braces here", ""),
            uncited,
        ] })
    }

    /// Checks are popped from the end, so the last entry answers the first card kept.
    fn fake(course: &Course, checks: Vec<Value>) -> Ai<Fake> {
        Ai::for_course(course, Fake(answer(), Mutex::new(checks), Mutex::default())).unwrap()
    }

    fn verdict(checkable: bool, correct: bool) -> Value {
        json!({ "checkable": checkable, "correct": correct })
    }

    async fn drafts_text(course: &Course) -> Vec<String> {
        let dir = Path::new(&course.path);
        items::drafts(dir)
            .await
            .unwrap()
            .into_iter()
            .map(|d| d.text)
            .collect()
    }

    #[tokio::test]
    async fn cards_use_the_card_syntax_and_ask_for_production() {
        let (_tmp, course, note) = setup();
        let ai = fake(&course, vec![verdict(true, true); 6]);
        let report = run(&ai, &course, &note).await.unwrap();
        let texts = drafts_text(&course).await;
        assert_eq!(report.written as usize, texts.len());

        let prompt = ai.0 .2.lock().unwrap()[0].clone();
        assert!(prompt.contains("never pick it") && prompt.contains("in de"));

        let all = texts.join("\n");
        assert!(all.contains("Halting is {{undecidable}} in general."));
        assert!(all.contains(
            "Why can no program decide halting? :: A diagonal argument defeats any decider."
        ));
        assert!(
            !all.contains("Which one?")
                && !all.contains("No answer")
                && !all.contains("Has :: inside")
        );
        assert!(!all.contains("No braces") && !all.contains("Why uncited"));
        for text in &texts {
            let item = parse_item(text).unwrap();
            assert_eq!(item.kind, Kind::Flashcard);
            assert_eq!(item.source, "[[L3#s1]]");
            assert_eq!(item.source_hash, Some(source_hash(LECTURE)));
            let Content::Cards(cards) = item.content else {
                panic!("not cards")
            };
            assert_eq!(extract_cards(&cards).len(), 1);
        }
    }

    #[tokio::test]
    async fn duplicates_and_cards_repeating_a_stem_are_skipped() {
        let (_tmp, course, note) = setup();
        run(&fake(&course, vec![verdict(true, true); 6]), &course, &note)
            .await
            .unwrap();
        let all = drafts_text(&course).await.join("\n");
        // near-duplicate of the first card, and of a card already in the lecture note
        assert!(!all.contains("in general? ::") && !all.contains("every decider"));
        assert!(!all.contains("What is a decider?"));
        // "What is ..." may open at most twice
        let stems = all.matches("What is ").count();
        assert!(
            stems <= MAX_SAME_STEM,
            "{stems} cards open with the same words"
        );
    }

    #[tokio::test]
    async fn running_again_skips_what_is_already_in_study_and_numbers_after_it() {
        let (_tmp, course, note) = setup();
        run(&fake(&course, vec![verdict(true, true); 6]), &course, &note)
            .await
            .unwrap();
        let first = drafts_text(&course).await.len();
        let again = run(&fake(&course, vec![verdict(true, true); 6]), &course, &note).await;
        assert!(again.is_err(), "every card repeats one already drafted");
        assert_eq!(drafts_text(&course).await.len(), first);
    }

    #[tokio::test]
    async fn a_wrong_answer_is_dropped_and_an_unchecked_one_is_flagged() {
        let (_tmp, course, note) = setup();
        let kept = [
            "Why can no program decide halting?",
            "Halting is {{undecidable}}",
            "A program asks",
        ];
        // answers the five cards kept, in order: wrong, unverifiable, then correct
        let ai = fake(
            &course,
            vec![
                verdict(true, true),
                verdict(true, true),
                verdict(true, true),
                verdict(false, false),
                verdict(true, false),
            ],
        );
        run(&ai, &course, &note).await.unwrap();
        let texts = drafts_text(&course).await;
        assert!(!texts.iter().any(|t| t.contains(kept[0])));
        let unverified = items::drafts(Path::new(&course.path)).await.unwrap();
        let flagged: Vec<_> = unverified.iter().filter(|d| d.unverified).collect();
        assert_eq!(flagged.len(), 1);
        assert!(flagged[0].text.contains(kept[1]));
        assert!(texts.iter().any(|t| t.contains(kept[2])));
    }

    #[tokio::test]
    async fn an_unapproved_note_or_malformed_answer_is_refused() {
        let (_tmp, course, note) = setup();
        std::fs::write(&note, LECTURE.replace("approved", "draft")).unwrap();
        let ai = fake(&course, vec![]);
        assert!(run(&ai, &course, &note).await.is_err());
        assert!(ai.0 .1.lock().unwrap().is_empty() && ai.0 .2.lock().unwrap().is_empty());

        std::fs::write(&note, LECTURE).unwrap();
        for bad in [json!({}), json!({ "cards": [] })] {
            let ai =
                Ai::for_course(&course, Fake(bad, Mutex::default(), Mutex::default())).unwrap();
            assert!(run(&ai, &course, &note).await.is_err());
        }
    }
}
