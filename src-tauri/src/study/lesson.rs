//! A lesson held in an outside chat: the prompt to paste there, and the result
//! lines brought back. No model is called here.

use crate::ai::recall;
use crate::note_text::split_frontmatter;
use crate::study::mastery::SUCCESS_SCORE;
use crate::study_attempts::{self, is_evidence, Attempt, AttemptResult, SCHEMA_VERSION};
use serde::{Deserialize, Serialize};
use std::path::Path;

/// A note of this name in the course folder replaces `RULES`.
const RULES_FILE: &str = "Lesson prompt.md";

const RULES: &str = "Go through this note one idea at a time.
First ask me one question that needs me to apply the idea to a case I haven't seen.
If I solve it and can justify it (where there is a real reason), mark it known and move on.
Otherwise teach it: explain what it means and why, work one example step by step,
let me try a similar one with your help, then give me a different one to solve alone.
Mark it known only if I solve that last one alone.
Use only the note; say so if it is missing something.";

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Known,
    Shaky,
    New,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Entry {
    pub concept: String,
    pub status: Status,
    pub wrong: String,
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Parsed {
    pub entries: Vec<Entry>,
    /// Lines that are not a status of one of the lecture's concepts.
    pub rejected: Vec<String>,
}

fn stem(path: &Path) -> String {
    path.file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

/// The approved concepts of the lecture or of the notes drafted from it.
async fn concepts_of(course_dir: &Path, lecture: &Path) -> anyhow::Result<Vec<String>> {
    let name = stem(lecture);
    let mut names = recall::approved_concepts(course_dir, &format!("{name} Notes")).await;
    names.extend(recall::approved_concepts(course_dir, &name).await);
    names.sort();
    names.dedup();
    anyhow::ensure!(
        !names.is_empty(),
        "no approved concepts yet. Extract concepts from this lecture and approve them first"
    );
    Ok(names)
}

pub async fn prompt(course_dir: &Path, lecture: &Path) -> anyhow::Result<String> {
    let concepts = concepts_of(course_dir, lecture).await?;
    let notes = lecture.with_file_name(format!("{} Notes.md", stem(lecture)));
    let note = match tokio::fs::read_to_string(&notes).await {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            tokio::fs::read_to_string(lecture).await?
        }
        Err(e) => return Err(e.into()),
    };
    let rules = match tokio::fs::read_to_string(course_dir.join(RULES_FILE)).await {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => RULES.to_string(),
        Err(e) => return Err(e.into()),
    };

    let mut attempts = study_attempts::read_all(course_dir).await?;
    attempts.retain(is_evidence);
    attempts.sort_by(|a, b| (&a.t, &a.id).cmp(&(&b.t, &b.id)));
    let (mut shaky, mut new, mut known) = (String::new(), String::new(), String::new());
    for name in &concepts {
        let path = format!("Concepts/{name}.md");
        match attempts.iter().rev().find(|a| a.concepts.contains(&path)) {
            None => new.push_str(&format!("- {name}\n")),
            Some(a) if a.result.score >= SUCCESS_SCORE => known.push_str(&format!("- {name}\n")),
            Some(a) => match &a.result.note {
                Some(wrong) => shaky.push_str(&format!("- {name} (last time: {wrong})\n")),
                None => shaky.push_str(&format!("- {name}\n")),
            },
        }
    }

    let mut out = format!("{}\n\nThe concepts of this lecture.\n", rules.trim());
    for (title, list) in [
        ("Shaky, start with these", shaky),
        ("New", new),
        ("Known, skip these", known),
    ] {
        if !list.is_empty() {
            out.push_str(&format!("\n{title}:\n{list}"));
        }
    }
    out.push_str(
        "\nWhen we stop, finish with a code block holding one line per concept we covered, \
         using its name exactly as above:\n\
         <concept> | known, shaky or new | <what I got wrong, if anything>\n",
    );
    out.push_str(&format!(
        "\n--- Lecture note ---\n{}\n",
        split_frontmatter(&note).1.trim()
    ));
    Ok(out)
}

/// One result line, whether piped, a Markdown table row or tab-separated.
fn entry_of(line: &str, concepts: &[String]) -> Option<Entry> {
    let line = line.strip_prefix('|').unwrap_or(line);
    let line = line.trim_start().trim_start_matches("- ");
    let mut cells = line.splitn(3, ['|', '\t']);
    let bare = |cell: &str| cell.trim().trim_matches(['*', '`']).to_lowercase();
    let name = bare(cells.next()?);
    let status = match bare(cells.next()?).as_str() {
        "known" => Status::Known,
        "shaky" => Status::Shaky,
        "new" => Status::New,
        _ => return None,
    };
    let concept = concepts.iter().find(|c| c.to_lowercase() == name)?.clone();
    let wrong = cells.next().unwrap_or_default().trim();
    Some(Entry {
        concept,
        status,
        wrong: wrong.trim_end_matches('|').trim_end().to_string(),
    })
}

/// Reads the pasted lines; a concept named twice keeps its last status.
pub fn parse(text: &str, concepts: &[String]) -> Parsed {
    let mut parsed = Parsed::default();
    for line in text.lines().map(str::trim) {
        let table_rule = line.chars().all(|c| "|-: ".contains(c));
        if table_rule || line.starts_with("```") {
            continue;
        }
        let Some(entry) = entry_of(line, concepts) else {
            parsed.rejected.push(line.to_string());
            continue;
        };
        match parsed
            .entries
            .iter_mut()
            .find(|e| e.concept == entry.concept)
        {
            Some(earlier) => *earlier = entry,
            None => parsed.entries.push(entry),
        }
    }
    parsed
}

pub async fn read_result(course_dir: &Path, lecture: &Path, text: &str) -> anyhow::Result<Parsed> {
    Ok(parse(text, &concepts_of(course_dir, lecture).await?))
}

/// Logs the confirmed statuses as the student's own grades: known 1, shaky 0.5,
/// new nothing. The item is one per concept, so mastery counts a lesson once.
pub async fn record(
    course_dir: &Path,
    device_id: &str,
    lecture: &Path,
    entries: &[Entry],
) -> anyhow::Result<()> {
    let concepts = concepts_of(course_dir, lecture).await?;
    anyhow::ensure!(
        entries.iter().all(|e| concepts.contains(&e.concept)),
        "a concept that is not this lecture's"
    );
    let log = study_attempts::device_file(course_dir, device_id);
    for entry in entries {
        let score = match entry.status {
            Status::Known => 1.0,
            Status::Shaky => 0.5,
            Status::New => continue,
        };
        let path = format!("Concepts/{}.md", entry.concept);
        let attempt = Attempt {
            v: SCHEMA_VERSION,
            id: uuid::Uuid::new_v4().to_string(),
            t: chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string(),
            kind: "lesson".into(),
            item: format!("{path}#lesson"),
            item_version: None,
            concepts: vec![path],
            answer: String::new(),
            result: AttemptResult {
                score,
                by: "self".into(),
                note: Some(entry.wrong.clone()).filter(|w| !w.is_empty()),
            },
            hints_used: 0,
            supersedes: None,
        };
        study_attempts::append(&log, &attempt).await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn course() -> (tempfile::TempDir, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().to_path_buf();
        std::fs::create_dir(dir.join("Concepts")).unwrap();
        for (name, status) in [
            ("Atoms", "approved"),
            ("Entailment", "approved"),
            ("Models", "approved"),
            ("Draft idea", "draft"),
        ] {
            std::fs::write(
                dir.join(format!("Concepts/{name}.md")),
                format!("---\nname: {name}\nlecture: \"[[L1 Notes]]\"\nstatus: {status}\n---\n"),
            )
            .unwrap();
        }
        std::fs::write(dir.join("L1.md"), "slides text").unwrap();
        std::fs::write(
            dir.join("L1 Notes.md"),
            "---\nstatus: approved\n---\nAn atom is a variable.\n",
        )
        .unwrap();
        let lecture = dir.join("L1.md");
        (tmp, lecture)
    }

    async fn log(dir: &Path, id: &str, concept: &str, score: f64, day: u32) {
        let attempt = Attempt {
            v: SCHEMA_VERSION,
            id: id.into(),
            t: format!("2026-12-{day:02}T10:00:00Z"),
            kind: "recall".into(),
            item: "Study/x.md#q1".into(),
            item_version: None,
            concepts: vec![format!("Concepts/{concept}.md")],
            answer: String::new(),
            result: AttemptResult {
                score,
                by: "self".into(),
                note: Some("mixed up the arrow".into()),
            },
            hints_used: 0,
            supersedes: None,
        };
        study_attempts::append(&study_attempts::device_file(dir, "d"), &attempt)
            .await
            .unwrap();
    }

    fn entry(concept: &str, status: Status, wrong: &str) -> Entry {
        Entry {
            concept: concept.into(),
            status,
            wrong: wrong.into(),
        }
    }

    #[tokio::test]
    async fn the_prompt_carries_rules_note_and_where_each_concept_stands() {
        let (tmp, lecture) = course();
        log(tmp.path(), "a", "Atoms", 1.0, 1).await;
        log(tmp.path(), "b", "Entailment", 1.0, 1).await;
        log(tmp.path(), "c", "Entailment", 0.5, 2).await;
        let p = prompt(tmp.path(), &lecture).await.unwrap();
        assert!(p.contains("teach it: explain"));
        assert!(p.contains("An atom is a variable."));
        assert!(!p.contains("slides text") && !p.contains("status: approved"));
        assert!(
            p.contains("Shaky, start with these:\n- Entailment (last time: mixed up the arrow)\n")
        );
        assert!(p.contains("New:\n- Models\n"));
        assert!(p.contains("Known, skip these:\n- Atoms\n"));
        assert!(p.contains("<concept> | known, shaky or new |"));
        assert!(!p.contains("Draft idea"));
    }

    #[tokio::test]
    async fn a_course_prompt_file_replaces_the_built_in_rules_only() {
        let (tmp, lecture) = course();
        std::fs::write(tmp.path().join("Lesson prompt.md"), "Speak like a pirate.").unwrap();
        let p = prompt(tmp.path(), &lecture).await.unwrap();
        assert!(p.starts_with("Speak like a pirate.") && !p.contains("teach it: explain"));
        assert!(p.contains("An atom is a variable.") && p.contains("<concept> | known"));
    }

    #[tokio::test]
    async fn without_approved_concepts_there_is_no_prompt() {
        let (tmp, _) = course();
        std::fs::write(tmp.path().join("L2.md"), "text").unwrap();
        let err = prompt(tmp.path(), &tmp.path().join("L2.md"))
            .await
            .unwrap_err();
        assert!(err.to_string().contains("Extract concepts"));
    }

    #[test]
    fn result_lines_are_read_in_the_shapes_chats_produce() {
        let names = ["Atoms", "Entailment", "Models"].map(String::from);
        let text = "```\natoms | Known |\n- **Entailment** | shaky | confused it with implication\n| Models | new | |\n|---|---|---|\n```\n";
        let got = parse(text, &names);
        assert_eq!(got.rejected, Vec::<String>::new());
        assert_eq!(
            got.entries,
            vec![
                entry("Atoms", Status::Known, ""),
                entry("Entailment", Status::Shaky, "confused it with implication"),
                entry("Models", Status::New, ""),
            ]
        );
        let tabbed = parse("Atoms\tshaky\tthe | in my answer", &names);
        assert_eq!(tabbed.entries[0].wrong, "the | in my answer");
    }

    #[test]
    fn unknown_concepts_and_malformed_lines_are_rejected_not_guessed() {
        let got = parse(
            "Great work!\nParsing | known |\nAtoms | maybe |\nAtoms | shaky | x\nAtoms | known |",
            &["Atoms".to_string()],
        );
        assert_eq!(
            got.rejected,
            vec!["Great work!", "Parsing | known |", "Atoms | maybe |"]
        );
        assert_eq!(got.entries, vec![entry("Atoms", Status::Known, "")]);
    }

    #[tokio::test]
    async fn recording_logs_the_students_grade_and_nothing_for_new() {
        let (tmp, lecture) = course();
        let entries = [
            entry("Atoms", Status::Known, ""),
            entry("Entailment", Status::Shaky, "arrow"),
            entry("Models", Status::New, ""),
        ];
        record(tmp.path(), "d", &lecture, &entries).await.unwrap();
        let log = study_attempts::read_all(tmp.path()).await.unwrap();
        let got: Vec<_> = log
            .iter()
            .map(|a| {
                (
                    a.kind.as_str(),
                    a.item.as_str(),
                    a.result.score,
                    a.result.by.as_str(),
                    a.result.note.as_deref(),
                )
            })
            .collect();
        assert_eq!(
            got,
            vec![
                ("lesson", "Concepts/Atoms.md#lesson", 1.0, "self", None),
                (
                    "lesson",
                    "Concepts/Entailment.md#lesson",
                    0.5,
                    "self",
                    Some("arrow")
                ),
            ]
        );
        assert_eq!(log[0].concepts, vec!["Concepts/Atoms.md"]);
    }

    #[tokio::test]
    async fn recording_a_concept_the_lecture_lacks_logs_nothing() {
        let (tmp, lecture) = course();
        let entries = [
            entry("Atoms", Status::Known, ""),
            entry("../x", Status::Known, ""),
        ];
        assert!(record(tmp.path(), "d", &lecture, &entries).await.is_err());
        assert!(study_attempts::read_all(tmp.path())
            .await
            .unwrap()
            .is_empty());
    }
}
