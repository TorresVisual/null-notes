//! Flashcards as an Anki text import file (tab-separated with `#` headers, which
//! Anki 2.1.54+ reads), so no `.apkg` has to be built. Anki keeps each note's
//! scheduling; ours is not exported.

use crate::commands::notes::extract_cards;
use crate::models::CardKind;
use regex::{Captures, Regex};

// ponytail: the English stock notetype names. A collection first created in
// another language names them differently and has to map them in the import dialog.
const BASIC: &str = "Basic";
const CLOZE: &str = "Cloze";

const HEADER: &str =
    "#separator:tab\n#html:true\n#notetype column:1\n#deck column:2\n#tags column:5\n";

pub struct Deck {
    pub text: String,
    pub cards: usize,
    pub skipped: usize,
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// One card side as HTML: everything from the note is escaped; maths, code,
/// bold and wiki-links become what Anki can show.
fn html(markup: &Regex, text: &str) -> String {
    let mut out = String::new();
    let mut end = 0;
    for found in markup.captures_iter(text) {
        let Some(whole) = found.get(0) else { continue };
        out.push_str(&escape(&text[end..whole.start()]));
        out.push_str(&element(markup, &found));
        end = whole.end();
    }
    out.push_str(&escape(&text[end..]));
    out
}

fn element(markup: &Regex, found: &Captures) -> String {
    let part = |i| found.get(i).map(|m| escape(m.as_str()));
    if let Some(math) = part(1) {
        format!(r"\[{math}\]")
    } else if let Some(math) = part(2) {
        format!(r"\({math}\)")
    } else if let Some(code) = part(3) {
        format!("<code>{code}</code>")
    } else if let Some(bold) = found.get(4) {
        format!("<b>{}</b>", html(markup, bold.as_str()))
    } else {
        part(5).or_else(|| part(6)).unwrap_or_default()
    }
}

fn row(fields: [&str; 5]) -> String {
    let quoted: Vec<String> = fields
        .iter()
        .map(|f| format!("\"{}\"", f.replace('"', "\"\"")))
        .collect();
    format!("{}\n", quoted.join("\t"))
}

/// The import file for the card `items`, each the body and concept links of one
/// flashcard item. Cards with an image are counted, not exported: the file
/// carries no media.
pub fn build(deck_name: &str, items: &[(String, Vec<String>)]) -> anyhow::Result<Deck> {
    // Display maths, inline maths (no space inside the dollars, so prices stay
    // text), code, bold, wiki-link (its alias, else its target), Markdown escape.
    let markup = Regex::new(
        r"\$\$(.+?)\$\$|\$([^$\s](?:[^$]*[^$\s])?)\$|`([^`]+)`|\*\*(.+?)\*\*|\[\[(?:[^\]|]*\|)?([^\]]+)\]\]|\\([[:punct:]])",
    )?;
    let span = Regex::new(r"\{\{([^{}]+)\}\}")?;
    let mut text = HEADER.to_string();
    let (mut cards, mut skipped) = (0, 0);
    for (body, concepts) in items {
        let tags: Vec<String> = concepts
            .iter()
            .map(|c| c.trim_matches(['[', ']']).replace(char::is_whitespace, "_"))
            .collect();
        let tags = tags.join(" ");
        let lines: Vec<&str> = body.lines().collect();
        for card in extract_cards(body) {
            let pictured = std::iter::once(&card.front)
                .chain([&card.back])
                .chain(&card.options)
                .any(|s| s.contains("!["));
            if pictured {
                skipped += 1;
                continue;
            }
            let side = |s: &str| html(&markup, s.strip_prefix("- ").unwrap_or(s));
            let (notetype, front, back) = match card.kind {
                CardKind::Qa => (BASIC, side(&card.front), side(&card.back)),
                CardKind::Cloze => {
                    let line = lines.get(card.position as usize).map_or("", |l| l.trim());
                    // Anki reads `::` inside a deletion as the start of a hint.
                    let marked = span.replace_all(line, |found: &Captures| {
                        format!("{{{{c1::{}}}}}", found[1].replace("::", "\u{1}"))
                    });
                    let front = side(&marked).replace('\u{1}', ":<!---->:");
                    (CLOZE, front, String::new())
                }
                CardKind::Mc => {
                    let list: String = card
                        .options
                        .iter()
                        .map(|o| format!("<li>{}</li>", side(o)))
                        .collect();
                    let right: Vec<String> = card
                        .correct
                        .iter()
                        .filter_map(|&i| card.options.get(i))
                        .map(|o| side(o))
                        .collect();
                    let front = format!("{}<ul>{list}</ul>", side(&card.front));
                    (BASIC, front, right.join("<br>"))
                }
                // Its front is an image, so it was skipped above.
                CardKind::Occlusion => continue,
            };
            text.push_str(&row([notetype, deck_name, &front, &back, &tags]));
            cards += 1;
        }
    }
    anyhow::ensure!(
        cards > 0,
        "there are no approved flashcards to export ({skipped} with an image cannot be)"
    );
    Ok(Deck {
        text,
        cards,
        skipped,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(body: &str) -> (String, Vec<String>) {
        (body.into(), vec!["[[Halting Problem]]".into()])
    }

    fn rows(body: &str) -> String {
        let deck = build("Logic", &[item(body)]).unwrap();
        deck.text.strip_prefix(HEADER).unwrap().to_string()
    }

    #[test]
    fn a_question_card_is_a_basic_note_in_the_course_deck() {
        assert_eq!(
            rows("What is \"P\"? :: A class\n<!--SR:!2026-01-01,3,250-->\n"),
            "\"Basic\"\t\"Logic\"\t\"What is \"\"P\"\"?\"\t\"A class\"\t\"Halting_Problem\"\n"
        );
    }

    #[test]
    fn a_cloze_card_reveals_all_its_spans_together() {
        assert_eq!(
            rows("{{BFS}} uses a {{queue}}.\n"),
            "\"Cloze\"\t\"Logic\"\t\"{{c1::BFS}} uses a {{c1::queue}}.\"\t\"\"\t\"Halting_Problem\"\n"
        );
    }

    #[test]
    fn markup_becomes_html_and_mathjax_without_letting_note_html_through() {
        let out =
            rows("Is $a<b$ in `Vec<u8>` **<img>**? :: $$x_1$$ costs $5 or $6, see [[Sets|set]]\n");
        assert!(out.contains(r"Is \(a&lt;b\) in <code>Vec&lt;u8&gt;</code> <b>&lt;img&gt;</b>?"));
        assert!(out.contains(r"\[x_1\] costs $5 or $6, see set"));
    }

    #[test]
    fn multiple_choice_lists_the_options_and_answers_with_the_right_ones() {
        assert!(rows("Which are stable? ::\n- [x] merge\n- [ ] heap\n")
            .contains("\"Which are stable?<ul><li>merge</li><li>heap</li></ul>\"\t\"merge\""));
    }

    #[test]
    fn image_cards_are_counted_as_skipped() {
        let deck = build(
            "Logic",
            &[item("![d](a.png \"occlude=0,0,1,1\")\n"), item("Q :: A\n")],
        )
        .unwrap();
        assert_eq!((deck.cards, deck.skipped), (1, 1));
    }

    #[test]
    fn double_colons_in_a_cloze_span_are_not_read_as_a_hint() {
        assert!(rows("Use {{std::vec}} here.\n").contains("{{c1::std:<!---->:vec}}"));
    }

    #[test]
    fn markup_inside_bold_and_escaped_characters_are_converted() {
        let out = rows("**$x$ and `f`** :: \\$5 and \\$6, a\\_b\n");
        assert!(out.contains(r"<b>\(x\) and <code>f</code></b>"));
        assert!(out.contains("$5 and $6, a_b"));
    }

    #[test]
    fn a_card_that_needs_a_picture_is_skipped_and_the_error_says_so() {
        let error = build("Logic", &[item("What is ![[x.png]]? :: A\n")])
            .err()
            .unwrap();
        assert!(error.to_string().contains("1 with an image"));
    }

    #[test]
    fn nothing_to_export_is_an_error() {
        assert!(build("Logic", &[]).is_err());
    }
}
