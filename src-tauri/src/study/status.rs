//! Where each lecture of a course stands: its notes, concepts and study items.
//! Read from the files, so an approval shows without waiting for the index.

use crate::course::{parse_link, CONCEPTS_DIR};
use crate::note_text::split_frontmatter;
use crate::properties::{parse_properties, Properties};
use crate::study_item::STUDY_DIR;
use std::path::Path;

#[derive(Debug, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Notes {
    #[default]
    None,
    Draft,
    Approved,
    /// A notes file without a `status`: written by hand.
    Own,
}

#[derive(Debug, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LectureStatus {
    pub path: String,
    pub notes: Notes,
    pub concepts: usize,
    pub concept_drafts: usize,
    pub items: usize,
    pub item_drafts: usize,
}

async fn properties_of(path: &Path) -> Option<Properties> {
    let text = tokio::fs::read_to_string(path).await.ok()?;
    Some(parse_properties(split_frontmatter(&text).0).unwrap_or_default())
}

/// For each note in `folder`: the note its `key` link names, and whether it is a draft.
async fn linked(folder: &Path, key: &str) -> Vec<(String, bool)> {
    let mut found = Vec::new();
    let Ok(mut entries) = tokio::fs::read_dir(folder).await else {
        return found;
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        let path = entry.path();
        if path.extension().is_none_or(|e| e != "md") {
            continue;
        }
        let Some(props) = properties_of(&path).await else {
            continue;
        };
        if let Some(link) = props.get(key).and_then(|v| v.as_str()).and_then(parse_link) {
            let draft = props.get("status").and_then(|v| v.as_str()) == Some("draft");
            found.push((link.note, draft));
        }
    }
    found
}

pub async fn of_course(course_dir: &Path, lectures: &[String]) -> Vec<LectureStatus> {
    let concepts = linked(&course_dir.join(CONCEPTS_DIR), "lecture").await;
    let items = linked(&course_dir.join(STUDY_DIR), "source").await;
    let mut result = Vec::new();
    for path in lectures {
        let stem = Path::new(path)
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        let notes_stem = format!("{stem} Notes");
        let notes_file = Path::new(path).with_file_name(format!("{notes_stem}.md"));
        let notes = match properties_of(&notes_file).await {
            None => Notes::None,
            Some(p) => match p.get("status").and_then(|v| v.as_str()) {
                Some("draft") => Notes::Draft,
                Some("approved") => Notes::Approved,
                _ => Notes::Own,
            },
        };
        let count = |links: &[(String, bool)], drafts: bool| {
            links
                .iter()
                .filter(|(note, draft)| (*note == stem || *note == notes_stem) && *draft == drafts)
                .count()
        };
        result.push(LectureStatus {
            path: path.clone(),
            notes,
            concepts: count(&concepts, false),
            concept_drafts: count(&concepts, true),
            items: count(&items, false),
            item_drafts: count(&items, true),
        });
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn counts_each_lecture_s_notes_concepts_and_items() {
        let dir = tempfile::tempdir().unwrap();
        let write = |name: &str, text: &str| {
            let path = dir.path().join(name);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, text).unwrap();
            path.to_string_lossy().into_owned()
        };
        let one = write("L1.md", "---\nlecture: 1\n---\n");
        let two = write("L2.md", "---\nlecture: 2\n---\n");
        write("L1 Notes.md", "---\nstatus: approved\n---\n");
        write("Concepts/A.md", "---\nlecture: \"[[L1 Notes]]\"\n---\n");
        write(
            "Concepts/B.md",
            "---\nlecture: \"[[L1 Notes]]\"\nstatus: draft\n---\n",
        );
        write("Study/q1.md", "---\nsource: \"[[L1 Notes#s2]]\"\n---\n");
        write(
            "Study/q2.md",
            "---\nsource: \"[[L1#s1]]\"\nstatus: approved\n---\n",
        );
        write(
            "Study/q3.md",
            "---\nsource: \"[[L1 Notes#s1]]\"\nstatus: draft\n---\n",
        );

        let status = of_course(dir.path(), &[one.clone(), two.clone()]).await;

        assert_eq!(
            status,
            vec![
                LectureStatus {
                    path: one,
                    notes: Notes::Approved,
                    concepts: 1,
                    concept_drafts: 1,
                    items: 2,
                    item_drafts: 1,
                },
                LectureStatus {
                    path: two,
                    ..Default::default()
                },
            ]
        );
    }
}
