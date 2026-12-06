use crate::properties::Properties;
use std::collections::HashSet;
use std::path::Path;

pub const MARKER: &str = ".course.json";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Course {
    pub path: String,
    pub name: String,
    pub language: String,
    pub code_language: String,
    pub ai: bool,
}

/// A folder holding the marker is a course whatever the marker says, so a
/// marker that is empty or does not parse yields defaults, with `ai` off.
pub fn parse_marker(dir: &Path, text: &str) -> Course {
    let value: serde_json::Value = serde_json::from_str(text).unwrap_or_default();
    let name = value["name"]
        .as_str()
        .filter(|n| !n.is_empty())
        .map(str::to_string)
        .or_else(|| dir.file_name().map(|n| n.to_string_lossy().into_owned()))
        .unwrap_or_default();
    Course {
        path: dir.to_string_lossy().into_owned(),
        name,
        language: value["language"].as_str().unwrap_or("en").to_string(),
        code_language: value["codeLanguage"]
            .as_str()
            .filter(|l| !l.is_empty())
            .unwrap_or("pseudocode")
            .to_string(),
        ai: value["ai"].as_bool().unwrap_or(false),
    }
}

/// The marker's optional `examDate` (`YYYY-MM-DD`); anything else is no date.
pub fn exam_date(text: &str) -> Option<chrono::NaiveDate> {
    let value: serde_json::Value = serde_json::from_str(text).ok()?;
    chrono::NaiveDate::parse_from_str(value["examDate"].as_str()?, "%Y-%m-%d").ok()
}

/// Workspace-wide study settings, synced with the notes.
pub const STUDY_FILE: &str = ".study.json";

/// The course's `gamification` switch, else the workspace's, else on.
pub fn gamification_enabled(marker: &str, workspace: &str) -> bool {
    let switch = |text: &str| {
        serde_json::from_str::<serde_json::Value>(text)
            .ok()
            .and_then(|v| v["gamification"].as_bool())
    };
    switch(marker).or_else(|| switch(workspace)).unwrap_or(true)
}

const DE_WORDS: &[&str] = &[
    "der", "die", "das", "und", "ist", "nicht", "ein", "eine", "mit", "von", "wir", "für", "auf",
    "den", "zu", "sich", "auch", "wird", "dass", "im", "dem", "des", "es", "als", "sind",
];
const EN_WORDS: &[&str] = &[
    "the", "and", "is", "of", "to", "in", "that", "we", "for", "with", "this", "are", "not", "be",
    "on", "as", "it", "by", "an", "can", "from", "which", "if", "then",
];

/// The language code (`de` or `en`) a lecture's text is written in, counting
/// common function words; ties and text with neither fall back to `en`.
pub fn detect_language(text: &str) -> &'static str {
    let (mut de, mut en) = (0, 0);
    for word in text
        .split(|c: char| !c.is_alphabetic())
        .map(str::to_lowercase)
    {
        de += DE_WORDS.contains(&word.as_str()) as u32;
        en += EN_WORDS.contains(&word.as_str()) as u32;
    }
    if de > en {
        "de"
    } else {
        "en"
    }
}

/// Every folder under `root` (itself included) that holds a marker. Folders
/// the note scan skips are skipped here too.
pub async fn discover(root: &Path) -> anyhow::Result<Vec<Course>> {
    let mut courses = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        if let Ok(text) = tokio::fs::read_to_string(dir.join(MARKER)).await {
            courses.push(parse_marker(&dir, &text));
        }
        let mut entries = tokio::fs::read_dir(&dir).await?;
        while let Some(entry) = entries.next_entry().await? {
            let name = entry.file_name().to_string_lossy().into_owned();
            if entry.file_type().await?.is_dir() && !crate::commands::notes::is_excluded_dir(&name)
            {
                stack.push(entry.path());
            }
        }
    }
    Ok(courses)
}

/// The course a note belongs to: its nearest ancestor folder with a marker.
pub fn course_of<'a>(note: &str, courses: &'a HashSet<String>) -> Option<&'a str> {
    Path::new(note)
        .ancestors()
        .skip(1)
        .find_map(|dir| courses.get(dir.to_string_lossy().as_ref()))
        .map(String::as_str)
}

/// `(course path, lecture number)` for a note with `lecture: <n>` in a course.
/// Nothing is inferred from the file name or position.
pub fn lecture_of(
    note: &str,
    courses: &HashSet<String>,
    props: &Properties,
) -> Option<(String, i64)> {
    let number = props.get("lecture")?.as_i64()?;
    Some((course_of(note, courses)?.to_string(), number))
}

pub const CONCEPTS_DIR: &str = "Concepts";

/// One `[[Lecture 03#s12]]` source: the lecture note's name and the slide anchor,
/// when the link carries one (`sN`, as the PDF import writes them).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Source {
    pub note: String,
    pub anchor: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Concept {
    pub course_path: String,
    pub name: String,
    pub lecture: Option<String>,
    pub sources: Vec<Source>,
    /// Concepts named on the body's `Needs first:` line; filled by the reader of the body.
    pub requires: Vec<String>,
}

/// The concepts a concept note's body lists after `Needs first:`.
pub fn requires_of(body: &str) -> Vec<String> {
    body.lines()
        .find_map(|l| l.strip_prefix("Needs first:"))
        .map(|rest| {
            rest.split("[[")
                .skip(1)
                .filter_map(|s| s.split("]]").next())
                .map(|n| n.trim().to_string())
                .filter(|n| !n.is_empty())
                .collect()
        })
        .unwrap_or_default()
}

pub(crate) fn parse_link(text: &str) -> Option<Source> {
    let inner = text.trim().strip_prefix("[[")?.strip_suffix("]]")?;
    let target = inner.split('|').next()?;
    let (note, anchor) = match target.split_once('#') {
        Some((note, anchor)) => (note, Some(anchor)),
        None => (target, None),
    };
    let anchor = anchor
        .filter(|a| {
            a.strip_prefix('s')
                .is_some_and(|n| n.parse::<u32>().is_ok())
        })
        .map(str::to_string);
    (!note.is_empty()).then(|| Source {
        note: note.to_string(),
        anchor,
    })
}

/// A concept is a note directly in a course's `Concepts/` folder. Its name is the
/// `name` property or the file name; `lecture` and `sources` hold wiki-links.
pub fn concept_of(note: &str, courses: &HashSet<String>, props: &Properties) -> Option<Concept> {
    let path = Path::new(note);
    let folder = path.parent()?;
    if folder.file_name()? != CONCEPTS_DIR {
        return None;
    }
    let course_path = courses.get(folder.parent()?.to_string_lossy().as_ref())?;
    let name = props
        .get("name")
        .and_then(|n| n.as_str())
        .filter(|n| !n.is_empty())
        .map(str::to_string)
        .or_else(|| path.file_stem().map(|s| s.to_string_lossy().into_owned()))?;
    let links = |key: &str| -> Vec<Source> {
        match props.get(key) {
            Some(serde_json::Value::String(s)) => parse_link(s).into_iter().collect(),
            Some(serde_json::Value::Array(items)) => items
                .iter()
                .filter_map(|i| parse_link(i.as_str()?))
                .collect(),
            _ => Vec::new(),
        }
    };
    Some(Concept {
        course_path: course_path.clone(),
        name,
        lecture: links("lecture").into_iter().next().map(|s| s.note),
        sources: links("sources"),
        requires: Vec::new(),
    })
}

/// Frontmatter text for a new concept note; `concept_of` reads it back unchanged.
pub fn concept_frontmatter(name: &str, lecture: Option<&str>, sources: &[Source]) -> String {
    let mut props = Properties::new();
    props.insert("name".into(), name.into());
    if let Some(lecture) = lecture {
        props.insert("lecture".into(), format!("[[{lecture}]]").into());
    }
    let links: Vec<String> = sources
        .iter()
        .map(|s| match &s.anchor {
            Some(a) => format!("[[{}#{a}]]", s.note),
            None => format!("[[{}]]", s.note),
        })
        .collect();
    if !links.is_empty() {
        props.insert("sources".into(), links.into());
    }
    crate::properties::frontmatter_for(&props)
}

#[cfg(test)]
mod tests {
    #[test]
    fn exam_date_reads_only_a_valid_date_and_keeps_other_keys_out_of_the_way() {
        let ok = exam_date(r#"{"name":"A","examDate":"2026-12-31","future":1}"#);
        assert_eq!(ok, chrono::NaiveDate::from_ymd_opt(2026, 12, 31));
        assert_eq!(exam_date(r#"{"examDate":"soon"}"#), None);
        assert_eq!(exam_date("{}"), None);
        assert_eq!(exam_date(""), None);
    }

    #[test]
    fn gamification_is_on_unless_the_marker_turns_it_off() {
        assert!(gamification_enabled("{}", ""));
        assert!(gamification_enabled("", ""));
        assert!(gamification_enabled(r#"{"gamification":true}"#, ""));
        assert!(!gamification_enabled(r#"{"gamification":false}"#, ""));
    }

    #[test]
    fn a_course_overrides_the_workspace_gamification_default() {
        let off = r#"{"gamification":false}"#;
        assert!(!gamification_enabled("{}", off));
        assert!(gamification_enabled(r#"{"gamification":true}"#, off));
    }

    use super::*;
    use serde_json::json;

    fn set(paths: &[&str]) -> HashSet<String> {
        paths.iter().map(|p| p.to_string()).collect()
    }

    #[test]
    fn marker_fields_are_read() {
        let c = parse_marker(
            Path::new("/ws/Logic and Computability"),
            r#"{"v":1,"name":"Logic","language":"de","codeLanguage":"python","ai":true}"#,
        );
        assert_eq!(c.code_language, "python");
        assert_eq!(
            (c.name.as_str(), c.language.as_str(), c.ai),
            ("Logic", "de", true)
        );
    }

    #[test]
    fn a_blank_or_broken_marker_is_still_a_course_with_ai_off() {
        for text in ["", "{ not json", "{}"] {
            let c = parse_marker(Path::new("/ws/Logic and Computability"), text);
            assert_eq!(c.name, "Logic and Computability");
            assert_eq!((c.language.as_str(), c.ai), ("en", false));
            assert_eq!(c.code_language, "pseudocode");
        }
    }

    #[test]
    fn the_language_default_follows_the_material() {
        assert_eq!(
            detect_language("Wir zeigen, dass die Formel nicht erfüllbar ist."),
            "de"
        );
        assert_eq!(
            detect_language("We show that the formula is not satisfiable."),
            "en"
        );
        assert_eq!(detect_language("∀x. P(x) → Q"), "en");
        assert_eq!(detect_language(""), "en");
    }

    #[test]
    fn a_note_belongs_to_its_nearest_course() {
        let courses = set(&["/ws/A", "/ws/A/B C"]);
        assert_eq!(course_of("/ws/A/x.md", &courses), Some("/ws/A"));
        assert_eq!(
            course_of("/ws/A/B C/Assignments/y.md", &courses),
            Some("/ws/A/B C")
        );
        assert_eq!(course_of("/ws/other/z.md", &courses), None);
    }

    #[test]
    fn only_the_lecture_property_makes_a_lecture() {
        let courses = set(&["/ws/Logic and Computability"]);
        let lecture = json!({"lecture": 3});
        let plain = json!({"title": "Introduction"});
        let named_like_one = "/ws/Logic and Computability/03 Equivalence.md";
        assert_eq!(
            lecture_of(named_like_one, &courses, lecture.as_object().unwrap()),
            Some(("/ws/Logic and Computability".to_string(), 3))
        );
        assert_eq!(
            lecture_of(named_like_one, &courses, plain.as_object().unwrap()),
            None
        );
        assert_eq!(
            lecture_of("/ws/loose.md", &courses, lecture.as_object().unwrap()),
            None
        );
    }

    #[tokio::test]
    async fn discover_finds_markers_in_folders_with_spaces_and_the_root() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let nested = root.join("Year 1").join("Logic and Computability");
        std::fs::create_dir_all(&nested).unwrap();
        std::fs::write(nested.join(MARKER), r#"{"name":"Logic"}"#).unwrap();
        std::fs::write(root.join(MARKER), "{}").unwrap();
        let hidden = root.join(".git").join("Course");
        std::fs::create_dir_all(&hidden).unwrap();
        std::fs::write(hidden.join(MARKER), "{}").unwrap();

        let mut found: Vec<String> = discover(root)
            .await
            .unwrap()
            .into_iter()
            .map(|c| c.path)
            .collect();
        found.sort();
        let mut want = vec![
            root.to_string_lossy().into_owned(),
            nested.to_string_lossy().into_owned(),
        ];
        want.sort();
        assert_eq!(found, want);
    }
    #[test]
    fn a_concept_file_round_trips_through_its_frontmatter() {
        let courses = set(&["/ws/Logic"]);
        let sources = vec![
            Source {
                note: "03 Equivalence Checking".into(),
                anchor: Some("s12".into()),
            },
            Source {
                note: "04 Resolution".into(),
                anchor: None,
            },
        ];
        let text =
            concept_frontmatter("Halting Problem", Some("03 Equivalence Checking"), &sources);
        let props = crate::properties::parse_properties(&text).unwrap();
        let concept =
            concept_of("/ws/Logic/Concepts/Halting Problem.md", &courses, &props).unwrap();
        assert_eq!(
            concept,
            Concept {
                course_path: "/ws/Logic".into(),
                name: "Halting Problem".into(),
                lecture: Some("03 Equivalence Checking".into()),
                sources,
                requires: Vec::new(),
            }
        );
    }

    #[test]
    fn the_needs_first_line_names_the_prerequisites() {
        assert_eq!(
            requires_of("Def.\n\nNeeds first: [[Halting problem]], [[Diagonalisation]]\n"),
            ["Halting problem", "Diagonalisation"]
        );
        assert!(requires_of("Def. mentions [[Other]] in passing.\n").is_empty());
    }

    #[test]
    fn only_notes_in_a_courses_concepts_folder_are_concepts() {
        let courses = set(&["/ws/Logic"]);
        let none = Properties::new();
        assert!(concept_of("/ws/Logic/Intro.md", &courses, &none).is_none());
        assert!(concept_of("/ws/Concepts/X.md", &courses, &none).is_none());
        assert!(concept_of("/ws/Logic/Assignments/Concepts/X.md", &courses, &none).is_none());
        let c = concept_of("/ws/Logic/Concepts/Halting Problem.md", &courses, &none).unwrap();
        assert_eq!(c.name, "Halting Problem");
    }

    #[test]
    fn a_source_anchor_must_be_a_slide_anchor() {
        let courses = set(&["/ws/Logic"]);
        let props = json!({"sources": ["[[L3#s12|slide twelve]]", "[[L3#Heading]]", "not a link"]});
        let c = concept_of(
            "/ws/Logic/Concepts/X.md",
            &courses,
            props.as_object().unwrap(),
        )
        .unwrap();
        let anchors: Vec<_> = c.sources.iter().map(|s| s.anchor.as_deref()).collect();
        assert_eq!(anchors, vec![Some("s12"), None]);
    }
}
