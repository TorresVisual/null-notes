use super::scheduler::{read_scheduler_at, Scheduler};
use crate::db::{self, DbPool};
use crate::fsrs;
use crate::link_resolve::resolve;
use crate::models::{
    BacklinkEntry, CardKind, CardSummary, CodeLinkEntry, DueCard, ExtractedCallout, ExtractedCard,
    ExtractedFormula, ExtractedTask, GraphLink, GraphTag, McGradeResult, NoteMetadata, OpenTask,
    SearchPage, SearchPaging, SearchSort, WorkspaceTree,
};
pub(crate) use crate::note_text::{extract_links, is_valid_tag, split_frontmatter};
use crate::properties::{
    parse_properties, property_links, property_tags, property_text, Properties,
};
use crate::sm2;
use regex::Regex;
use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, Runtime, State};
use tokio::io::AsyncWriteExt;
use uuid::Uuid;

pub(super) fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

// open_note/save_note/delete_note/read_template each receive a note's own
// full path (produced by scan_workspace, already absolute) rather than a
// workspace-relative target, so they can't reuse editor_launch's
// resolve_in_workspace (which joins a relative path onto a base dir). Same
// posture as that function and assets.rs's resolve_relative though: reject a
// `..`/prefix-escaping component as written, before ever comparing against
// the workspace, so a literal escape can't be normalised away first (M-1).
pub(super) fn require_within_workspace(workspace: &str, path: &str) -> Result<(), String> {
    let candidate = Path::new(path);
    if !candidate.is_absolute() {
        return Err(format!("not an absolute path: {path}"));
    }
    for component in candidate.components() {
        if matches!(component, Component::ParentDir | Component::CurDir) {
            return Err(format!("path escapes the workspace: {path}"));
        }
    }
    if !candidate.starts_with(Path::new(workspace)) {
        return Err(format!("path is outside the workspace: {path}"));
    }
    Ok(())
}

const MAX_TITLE_CHARS: usize = 60;

fn truncate_title(s: &str) -> String {
    if s.chars().count() <= MAX_TITLE_CHARS {
        s.to_string()
    } else {
        let truncated: String = s.chars().take(MAX_TITLE_CHARS).collect();
        format!("{}…", truncated.trim_end())
    }
}

// Notes often open with a blockquote tagline or a horizontal rule before
// their actual heading, so the title can't just be "the first line" — it
// has to be the first ATX heading found anywhere in the document, falling
// back to the first non-heading line only when no heading exists at all.
pub fn title_from_content(content: &str) -> String {
    let mut fallback: Option<&str> = None;
    for line in split_frontmatter(content).1.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.starts_with('#') {
            let heading = trimmed.trim_start_matches('#').trim();
            if !heading.is_empty() {
                return truncate_title(heading);
            }
            continue;
        }
        if fallback.is_none() {
            fallback = Some(trimmed);
        }
    }
    match fallback {
        Some(line) => truncate_title(line),
        None => "Untitled".to_string(),
    }
}

fn strip_code(content: &str) -> String {
    let without_fences = Regex::new(r"(?s)```.*?```")
        .map(|re| re.replace_all(content, "").into_owned())
        .unwrap_or_else(|_| content.to_string());
    Regex::new(r"`[^`\n]*`")
        .map(|re| re.replace_all(&without_fences, "").into_owned())
        .unwrap_or(without_fences)
}

pub fn extract_tags(content: &str) -> Vec<String> {
    let stripped = strip_code(split_frontmatter(content).1);
    let re = match Regex::new(r"(?:^|\s)#([A-Za-z][\w-]*)") {
        Ok(re) => re,
        Err(_) => return Vec::new(),
    };
    let mut seen = HashSet::new();
    let mut tags = Vec::new();
    for cap in re.captures_iter(&stripped) {
        if let Some(m) = cap.get(1) {
            let tag = m.as_str().to_string();
            if seen.insert(tag.to_lowercase()) {
                tags.push(tag);
            }
        }
    }
    tags
}

// Rust port of `src/lib/codeLinks.ts`'s `PATTERN` — kept in sync by hand, not
// shared, since the two sides have no code-sharing mechanism. Captures the line
// number in group 1 (from `:58`) or group 2 (from `#L58`), and allows
// `strip_code_link_suffix` to obtain the bare target path.
const CODE_LINK_PATTERN: &str =
    r"(?:[\w.@+-]+/)+[\w.@+-]+\.[A-Za-z0-9]{1,8}(?::(\d+)(?::\d+)?|#L(\d+)(?:-L?\d+)?)?";

fn strip_code_link_suffix(m: &str) -> &str {
    match m.find(['#', ':']) {
        Some(i) => &m[..i],
        None => m,
    }
}

/// The workspace-relative paths and optional line numbers a note's prose
/// references as `src/main.cpp`- or `src/main.cpp:58`-style code links.
pub fn extract_code_links(content: &str) -> Vec<(String, Option<u32>)> {
    let re = match Regex::new(CODE_LINK_PATTERN) {
        Ok(re) => re,
        Err(_) => return Vec::new(),
    };
    let mut seen = HashSet::new();
    let mut links = Vec::new();
    for cap in re.captures_iter(content) {
        let whole = cap.get(0).map(|m| m.as_str()).unwrap_or("");
        let target = strip_code_link_suffix(whole).to_string();
        let line = cap
            .get(1)
            .or_else(|| cap.get(2))
            .and_then(|m| m.as_str().parse::<u32>().ok());
        if seen.insert((target.clone(), line)) {
            links.push((target, line));
        }
    }
    links
}

/// The workspace-relative paths a note's prose references as `src/main.cpp`-
/// or `src/main.cpp:58`-style code links (issue #37) — the reverse of what a
/// note forward-links to, mirroring `extract_links`' shape for `note_links`.
pub fn extract_code_link_targets(content: &str) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut targets = Vec::new();
    for (target, _) in extract_code_links(content) {
        if seen.insert(target.clone()) {
            targets.push(target);
        }
    }
    targets
}

/// Reads the trimmed text of line `line` (1-indexed) in `path`, or `None` if
/// the file cannot be read or `line` is out of bounds (0 or beyond EOF).
pub async fn get_line_fingerprint(path: &Path, line: u32) -> Option<String> {
    if line == 0 {
        return None;
    }
    let content = tokio::fs::read_to_string(path).await.ok()?;
    content
        .lines()
        .nth((line - 1) as usize)
        .map(|l| l.trim().to_string())
}

/// Extracts all code links from `content`, capturing live line fingerprints
/// for targets that specify a line and exist in `workspace` (issue #52).
pub async fn extract_code_links_with_fingerprints(
    content: &str,
    workspace: &str,
) -> Vec<CodeLinkEntry> {
    let raw_links = extract_code_links(content);
    let mut entries = Vec::with_capacity(raw_links.len());
    for (target, line) in raw_links {
        let fingerprint = if let Some(line_num) = line {
            if let Ok(resolved) =
                crate::commands::editor_launch::resolve_in_workspace(workspace, &target)
            {
                get_line_fingerprint(&resolved, line_num).await
            } else {
                None
            }
        } else {
            None
        };
        entries.push(CodeLinkEntry {
            target,
            line,
            fingerprint,
        });
    }
    entries
}

/// Longest a backlink snippet is shown at before truncating with `…` — long
/// enough to read as a sentence fragment, short enough that one backlink
/// entry never dominates the panel.
const BACKLINK_SNIPPET_MAX_CHARS: usize = 160;

/// Trims `line` and truncates it to `BACKLINK_SNIPPET_MAX_CHARS`, appending
/// `…` when it was cut — shared by every backlink-style snippet extractor
/// below so the display shape (and limit) stays in one place.
fn finalize_snippet_line(line: &str) -> String {
    let trimmed = line.trim();
    if trimmed.chars().count() > BACKLINK_SNIPPET_MAX_CHARS {
        let truncated: String = trimmed.chars().take(BACKLINK_SNIPPET_MAX_CHARS).collect();
        format!("{truncated}…")
    } else {
        trimmed.to_string()
    }
}

/// The first line in `content` that links to `title` (case-insensitive,
/// matching how `backlinks_for`'s own SQL comparison works), trimmed and
/// truncated — or `None` if no such line exists. A line-based, not
/// character-offset-based, snippet: the whole surrounding sentence reads
/// more usefully than a fixed window of characters centered on the link.
pub fn extract_backlink_snippet(
    content: &str,
    points_at_note: impl Fn(&str) -> bool,
) -> Option<String> {
    let line = content.lines().find(|line| {
        wiki_link_regex()
            .captures_iter(line)
            .any(|caps| points_at_note(link_target(&caps[1])))
    })?;
    Some(finalize_snippet_line(line))
}

/// Mirrors `extract_backlink_snippet`, but for a code link: the first line
/// whose own extracted targets contain `target` exactly, rather than a
/// `[[...]]`-bracketed regex match — a code link carries no bracket syntax to
/// anchor on.
pub fn extract_code_backlink_snippet(content: &str, target: &str) -> Option<String> {
    let line = content
        .lines()
        .find(|line| extract_code_link_targets(line).iter().any(|t| t == target))?;
    Some(finalize_snippet_line(line))
}

/// Mirrors `extract_backlink_snippet`, but for an unlinked mention: the first
/// line containing `title` as plain text (case-insensitive), with no
/// `[[...]]` bracket requirement — any note where the brackets *are* present
/// already has a `note_links` row and is filtered out before this runs (see
/// `unlinked_mentions_for`), so a plain substring match is enough here.
pub fn extract_unlinked_mention_snippet(content: &str, title: &str) -> Option<String> {
    let pattern = format!(r"(?i){}", regex::escape(title));
    let re = Regex::new(&pattern).ok()?;
    let line = content.lines().find(|line| re.is_match(line))?;
    Some(finalize_snippet_line(line))
}

// Line-based rather than `strip_code`-then-regex like `extract_tags`: removing
// fenced blocks from the string would shift line numbers, and `position` (the
// line index) is the key `toggle_task` uses to find the line back later. A
// running "inside a fence" flag gets the same "don't extract from an example
// block" behavior without ever renumbering a line.
pub fn extract_tasks(content: &str) -> Vec<ExtractedTask> {
    let re = match Regex::new(r"^\s*-\s\[([ xX])\]\s+(.+)$") {
        Ok(re) => re,
        Err(_) => return Vec::new(),
    };
    let mc_positions = mc_option_line_positions(content);
    let mut in_fence = false;
    let mut tasks = Vec::new();
    for (i, line) in content.lines().enumerate() {
        if line.trim_start().starts_with("```") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        if mc_positions.contains(&i) {
            continue;
        }
        if let Some(caps) = re.captures(line) {
            tasks.push(ExtractedTask {
                text: caps[2].trim().to_string(),
                done: caps[1].eq_ignore_ascii_case("x"),
                position: i as i64,
            });
        }
    }
    tasks
}

// Recognises the same two shapes `BlockMath.tsx`'s markdown-it rule reads: a
// one-liner `$$latex$$`, or a `$`/`$$` fence closed by the same marker across
// multiple lines. Line-based like `extract_tasks`, for the same reason —
// fenced code demonstrating math syntax must be skipped, not harvested — plus
// a running "nearest heading above" so each formula can be captioned with the
// section it came from (`None` before the note's first heading).
pub fn extract_formulas(content: &str) -> Vec<ExtractedFormula> {
    // `#{2,6}`, not `{1,6}`: a level-1 heading is conventionally the note's
    // own title, which the formula sheet already renders as the `##` group
    // for the whole note — tracking it as a formula's `heading` would just
    // repeat the note title as a redundant sub-caption for anything that
    // appears before the first real section heading.
    let heading_re = match Regex::new(r"^#{2,6}\s+(.+?)\s*$") {
        Ok(re) => re,
        Err(_) => return Vec::new(),
    };

    let lines: Vec<&str> = content.lines().collect();
    let mut in_fence = false;
    let mut current_heading: Option<String> = None;
    let mut formulas = Vec::new();
    let mut i = 0;

    while i < lines.len() {
        let trimmed = lines[i].trim();

        if trimmed.starts_with("```") {
            in_fence = !in_fence;
            i += 1;
            continue;
        }
        if in_fence {
            i += 1;
            continue;
        }

        if let Some(caps) = heading_re.captures(trimmed) {
            current_heading = Some(caps[1].to_string());
            i += 1;
            continue;
        }

        // One-liner: opened and closed by `$$` on the same line, with real
        // content between — `$$` alone falls through to the fence case below.
        if let Some(inner) = trimmed
            .strip_prefix("$$")
            .and_then(|rest| rest.strip_suffix("$$"))
        {
            let latex = inner.trim();
            if trimmed.len() > 4 && !latex.is_empty() {
                formulas.push(ExtractedFormula {
                    latex: latex.to_string(),
                    heading: current_heading.clone(),
                });
                i += 1;
                continue;
            }
        }

        // A fence closes on the marker it opened with: guessing which half of
        // a mismatched pair was meant would swallow the rest of the note.
        if trimmed == "$" || trimmed == "$$" {
            let marker = trimmed;
            let mut j = i + 1;
            while j < lines.len() && lines[j].trim() != marker {
                j += 1;
            }
            if j < lines.len() {
                let latex = lines[i + 1..j].join("\n").trim().to_string();
                if !latex.is_empty() {
                    formulas.push(ExtractedFormula {
                        latex,
                        heading: current_heading.clone(),
                    });
                }
                i = j + 1;
                continue;
            }
        }

        i += 1;
    }

    formulas
}

// Each `### Solution` body (the shape `exercises.rs` scaffolds) paired with the
// `## Task N` heading above it, running until the next heading of level 1-3 —
// `####` and deeper belong to the solution. Standalone image lines (ink and
// other sidecar embeds) and ```diagram fences are dropped: their paths are
// relative to the source note and would dangle in a compiled one. A solution
// left empty by that, or never filled in, yields nothing.
pub fn extract_solutions(content: &str) -> Vec<(Option<String>, String)> {
    let (Ok(heading_re), Ok(image_re)) = (
        Regex::new(r"^(#{1,6})\s+(.+?)\s*$"),
        Regex::new(r"^!\[[^\]]*\]\([^)]*\)$"),
    ) else {
        return Vec::new();
    };

    let mut solutions = Vec::new();
    let mut task: Option<String> = None;
    let mut body: Option<Vec<&str>> = None;
    let mut in_fence = false;
    let mut drop_fence = false;

    let mut finish = |body: &mut Option<Vec<&str>>, task: &Option<String>| {
        if let Some(lines) = body.take() {
            let text = lines.join("\n").trim().to_string();
            if !text.is_empty() {
                solutions.push((task.clone(), text));
            }
        }
    };

    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("```") {
            if in_fence {
                in_fence = false;
                if std::mem::take(&mut drop_fence) {
                    continue;
                }
            } else {
                in_fence = true;
                drop_fence = trimmed.trim_start_matches('`').trim() == "diagram";
                if drop_fence {
                    continue;
                }
            }
        } else if in_fence {
            if drop_fence {
                continue;
            }
        } else if let Some(caps) = heading_re.captures(trimmed) {
            let level = caps[1].len();
            if level <= 3 {
                finish(&mut body, &task);
                if level == 2 {
                    task = Some(caps[2].to_string());
                } else if level == 3 && caps[2].eq_ignore_ascii_case("solution") {
                    body = Some(Vec::new());
                }
                continue;
            }
        } else if image_re.is_match(trimmed) {
            continue;
        }
        if let Some(lines) = body.as_mut() {
            lines.push(line);
        }
    }
    finish(&mut body, &task);
    solutions
}

// Same heading-tracking, fence-skipping shape as `extract_formulas` — the
// two are meant to run side by side over the same content for #35 — but
// looks for a Callout's `> [!TYPE NUM] Title` marker line (the on-disk form
// `Callout.tsx`'s `addStorage().markdown.serialize` writes) instead of a
// `$...$` fence. Only the five numbered exam-content kinds P6-1/P6-2 added
// match; `note`/`tip`/`warning`/… are commentary and never extracted.
pub fn extract_callouts(content: &str) -> Vec<ExtractedCallout> {
    let heading_re = match Regex::new(r"^#{2,6}\s+(.+?)\s*$") {
        Ok(re) => re,
        Err(_) => return Vec::new(),
    };
    let marker_re = match Regex::new(
        r"(?i)^>\s?\[!(THEOREM|LEMMA|COROLLARY|DEFINITION|ALGORITHM)(?:\s+([\w.]+))?\]\s*(.*)$",
    ) {
        Ok(re) => re,
        Err(_) => return Vec::new(),
    };

    let lines: Vec<&str> = content.lines().collect();
    let mut in_fence = false;
    let mut current_heading: Option<String> = None;
    let mut callouts = Vec::new();
    let mut i = 0;

    while i < lines.len() {
        let trimmed = lines[i].trim();

        if trimmed.starts_with("```") {
            in_fence = !in_fence;
            i += 1;
            continue;
        }
        if in_fence {
            i += 1;
            continue;
        }

        if let Some(caps) = heading_re.captures(trimmed) {
            current_heading = Some(caps[1].to_string());
            i += 1;
            continue;
        }

        if let Some(caps) = marker_re.captures(trimmed) {
            let kind = caps[1].to_uppercase();
            let number = caps.get(2).map(|m| m.as_str().to_string());
            let title = match caps[3].trim() {
                "" => None,
                t => Some(t.to_string()),
            };

            // A blockquote continues for as long as lines keep starting with
            // `>` — the same rule `Callout.tsx`'s `wrapBlock` writes it with,
            // including a bare `>` for a blank paragraph-separator line.
            let mut j = i + 1;
            let mut body_lines = Vec::new();
            while j < lines.len() && lines[j].trim_start().starts_with('>') {
                let after_marker = &lines[j].trim_start()[1..];
                let rest = after_marker.strip_prefix(' ').unwrap_or(after_marker);
                body_lines.push(rest.to_string());
                j += 1;
            }

            callouts.push(ExtractedCallout {
                kind,
                number,
                title,
                body: body_lines.join("\n").trim().to_string(),
                heading: current_heading.clone(),
            });
            i = j;
            continue;
        }

        i += 1;
    }

    callouts
}

// due, ease, interval, reps, grade, streak, lapses, suspended
type SrComment = (
    String,
    f64,
    i64,
    i64,
    Option<sm2::Grade>,
    Option<i64>,
    Option<i64>,
    bool,
);

// Present only on cards graded under FSRS; SM-2 never reads or writes it, so
// switching schedulers back and forth loses nothing.
fn parse_fsrs_state(line: &str) -> Option<fsrs::FsrsState> {
    let re = Regex::new(r"\sstability=(\S+)\s+difficulty=(\S+)\s+-->$").ok()?;
    let caps = re.captures(line.trim())?;
    Some(fsrs::FsrsState {
        stability: caps[1].parse().ok()?,
        difficulty: caps[2].parse().ok()?,
    })
}

fn fsrs_suffix(state: Option<fsrs::FsrsState>) -> String {
    state
        .map(|s| {
            format!(
                " stability={:.4} difficulty={:.4}",
                s.stability, s.difficulty
            )
        })
        .unwrap_or_default()
}

// A schedule comment is never itself a card, even though it starts a fresh
// line right after one — checked first so the loop below never has to
// special-case it.
fn parse_sr_comment(line: &str) -> Option<SrComment> {
    let re = match Regex::new(
        r"^<!--\s+sr\s+due=(\S+)\s+ease=(\S+)\s+interval=(\S+)\s+reps=(\S+)(?:\s+grade=(\S+))?(?:\s+streak=(\S+))?(?:\s+lapses=(\S+))?(?:\s+suspended=(\S+))?(?:\s+stability=\S+\s+difficulty=\S+)?\s+-->$",
    ) {
        Ok(re) => re,
        Err(_) => return None,
    };
    let caps = re.captures(line.trim())?;
    let due = caps[1].to_string();
    let ease = caps[2].parse::<f64>().ok()?;
    let interval = caps[3].parse::<i64>().ok()?;
    let reps = caps[4].parse::<i64>().ok()?;
    let grade = caps.get(5).and_then(|m| match m.as_str() {
        "again" => Some(sm2::Grade::Again),
        "hard" => Some(sm2::Grade::Hard),
        "good" => Some(sm2::Grade::Good),
        "easy" => Some(sm2::Grade::Easy),
        _ => None,
    });
    let streak = caps.get(6).and_then(|m| m.as_str().parse::<i64>().ok());
    let lapses = caps.get(7).and_then(|m| m.as_str().parse::<i64>().ok());
    let suspended = caps
        .get(8)
        .map(|m| m.as_str().eq_ignore_ascii_case("true"))
        .unwrap_or(false);
    Some((due, ease, interval, reps, grade, streak, lapses, suspended))
}

// The schedule comment sits either directly after a card's content (a note
// never round-tripped through the editor, or one just graded by
// `grade_card_line` itself) or one blank line below it (round-tripped through
// the editor at least once — prosemirror-markdown puts a blank line between
// a taskList/paragraph and the differently-typed comment block that follows
// it, the same rule `mc_options_start` already documents for the
// question→options boundary). Preferring whichever position actually holds a
// parseable comment — rather than blindly skipping one line the way
// `mc_options_start` does — is what keeps a re-grade from inserting a
// duplicate instead of replacing the comment that is already there.
fn sr_comment_idx(lines: &[&str], after: usize) -> usize {
    if lines.get(after).and_then(|l| parse_sr_comment(l)).is_some() {
        return after;
    }
    if lines.get(after).is_some_and(|l| l.trim().is_empty())
        && lines
            .get(after + 1)
            .and_then(|l| parse_sr_comment(l))
            .is_some()
    {
        return after + 1;
    }
    after
}

#[allow(clippy::expect_used)]
fn checkbox_re() -> Regex {
    Regex::new(r"^\s*-\s\[([ xX])\]\s+(.+)$").expect("static checkbox regex")
}

// A bare "Question ::" with nothing after the "::" is the MC marker. Q::A
// always has content after it (`qa_re` in classify_card_line requires
// `\s(.+)$`), so this can never misfire on a real Q::A line.
#[allow(clippy::expect_used)]
fn is_mc_question_line(trimmed: &str) -> bool {
    Regex::new(r"^.+\s::$")
        .expect("static MC question regex")
        .is_match(trimmed)
}

// The line right after a typed `Question ::` is blank whenever the note was
// saved by this app's own editor: prosemirror-markdown always puts a blank
// line between a paragraph and a differently-typed block that follows it —
// a fixed boundary rule, not the "loose list" setting `TaskListTight`
// (editor/extensions/index.ts) already closes, which only covers spacing
// *between* a list's own items. Skip at most one such line before looking
// for the first option, so a block typed through the real editor still
// parses; a genuinely unrelated line right after the question (no options
// at all) is unaffected since the scan below still finds nothing there.
fn mc_options_start(lines: &[&str], start: usize) -> usize {
    if lines.get(start + 1).is_some_and(|l| l.trim().is_empty()) {
        start + 2
    } else {
        start + 1
    }
}

// How many lines separate a bare-`::` question line at `start` from the end
// of its option block — used to skip past the block regardless of whether
// it turns out to have a marked correct answer.
fn mc_block_option_count(lines: &[&str], start: usize) -> usize {
    let re = checkbox_re();
    let first = mc_options_start(lines, start);
    let mut j = first;
    while j < lines.len() && re.is_match(lines[j]) {
        j += 1;
    }
    if j == first {
        0
    } else {
        j - start - 1
    }
}

// Returns (front, options, correct-indices) only if at least one option is
// marked `[x]` — an MC block with no correct answer marked isn't gradeable,
// so it isn't a card (mirrors `classify_card_line` returning `None` for text
// that merely looks card-shaped).
fn parse_mc_block(lines: &[&str], start: usize) -> Option<(String, Vec<String>, Vec<usize>)> {
    let re = checkbox_re();
    let front = lines[start]
        .trim()
        .trim_end_matches("::")
        .trim()
        .to_string();
    let mut options = Vec::new();
    let mut correct = Vec::new();
    let mut j = mc_options_start(lines, start);
    while j < lines.len() {
        let caps = match re.captures(lines[j]) {
            Some(c) => c,
            None => break,
        };
        if caps[1].eq_ignore_ascii_case("x") {
            correct.push(options.len());
        }
        options.push(caps[2].trim().to_string());
        j += 1;
    }
    if correct.is_empty() {
        None
    } else {
        Some((front, options, correct))
    }
}

// Shared by extract_cards and extract_tasks so the two can never disagree
// about which lines are MC syntax: extract_tasks skips every line in this
// set (they'd otherwise leak into the Tasks view as fake to-dos, since
// `- [ ]`/`- [x]` is also extract_tasks's own pattern); extract_cards is the
// only consumer that treats them as content.
fn mc_option_line_positions(content: &str) -> HashSet<usize> {
    let lines: Vec<&str> = content.lines().collect();
    let mut in_fence = false;
    let mut positions = HashSet::new();
    let mut i = 0;
    while i < lines.len() {
        let trimmed = lines[i].trim();
        if trimmed.starts_with("```") {
            in_fence = !in_fence;
            i += 1;
            continue;
        }
        if in_fence {
            i += 1;
            continue;
        }
        if is_mc_question_line(trimmed) {
            let count = mc_block_option_count(&lines, i);
            positions.extend((i + 1)..=(i + count));
            i += 1 + count;
            continue;
        }
        i += 1;
    }
    positions
}

// An image-occlusion card is one whole line, `![alt](src "occlude=x,y,w,h")`
// with the rectangle as 0-1 fractions of the image. The back is the same image
// with the region outlined (`reveal=`) instead of hidden. Each hidden region of
// a diagram is its own line with its own schedule comment, so a region's
// identity is the same line-plus-comment pair every other card has. A
// rectangle that is not a real region is not a card, so a mangled title
// degrades to an ordinary image.
fn parse_occlusion_line(trimmed: &str) -> Option<(String, String)> {
    let re = Regex::new(r#"^!\[(.*)\]\((.+?)\s+"occlude=([^",]+(?:,[^",]+){3})"\)$"#).ok()?;
    let caps = re.captures(trimmed)?;
    let rect: Vec<f64> = caps[3]
        .split(',')
        .map(str::parse)
        .collect::<Result<_, _>>()
        .ok()?;
    let [x, y, w, h] = rect[..] else {
        return None;
    };
    let within = |start: f64, len: f64| start >= 0.0 && len > 0.0 && start + len <= 1.0 + 1e-6;
    if !within(x, w) || !within(y, h) {
        return None;
    }
    let back = format!(r#"![{}]({} "reveal={}")"#, &caps[1], &caps[2], &caps[3]);
    Some((trimmed.to_string(), back))
}

// Q::A checked first; a line matching both forms (rare — a "::" pair inside
// a {{cloze}} span) reads as Q::A, which is the more explicit authoring
// intent. One card per line, matching every other extractor in this file:
// all {{}} spans on a cloze line reveal together as a single card, not
// Anki-style per-span sub-cards. An occlusion line is checked before both,
// because its alt text is free text that may contain either form.
fn classify_card_line(trimmed: &str) -> Option<(CardKind, String, String)> {
    if trimmed.is_empty() || trimmed.starts_with("<!--") {
        return None;
    }
    if let Some((front, back)) = parse_occlusion_line(trimmed) {
        return Some((CardKind::Occlusion, front, back));
    }
    let qa_re = Regex::new(r"^(.+?)\s::\s(.+)$").ok()?;
    if let Some(caps) = qa_re.captures(trimmed) {
        return Some((
            CardKind::Qa,
            caps[1].trim().to_string(),
            caps[2].trim().to_string(),
        ));
    }
    let cloze_re = Regex::new(r"\{\{([^{}]+)\}\}").ok()?;
    if cloze_re.is_match(trimmed) {
        let front = cloze_re.replace_all(trimmed, "[...]").to_string();
        let back = cloze_re.replace_all(trimmed, "$1").to_string();
        return Some((CardKind::Cloze, front, back));
    }
    None
}

// Line-based like `extract_tasks`/`extract_formulas`, for the same reason:
// `position` (the line index) is the identity `grade_card` uses to find a
// card's schedule-comment line back, so fenced code must be skipped without
// ever renumbering a line.
pub fn extract_cards(content: &str) -> Vec<ExtractedCard> {
    let lines: Vec<&str> = content.lines().collect();
    let mut in_fence = false;
    let mut cards = Vec::new();
    let mut i = 0;

    while i < lines.len() {
        let trimmed = lines[i].trim();
        if trimmed.starts_with("```") {
            in_fence = !in_fence;
            i += 1;
            continue;
        }
        if in_fence {
            i += 1;
            continue;
        }

        if is_mc_question_line(trimmed) {
            let option_count = mc_block_option_count(&lines, i);
            if let Some((front, options, correct)) = parse_mc_block(&lines, i) {
                let comment_idx = sr_comment_idx(&lines, i + 1 + option_count);
                let (due, ease, interval, reps, grade, streak, lapses, suspended) = lines
                    .get(comment_idx)
                    .and_then(|l| parse_sr_comment(l))
                    .map(|(d, e, iv, r, g, s, l, sub)| {
                        (Some(d), Some(e), Some(iv), Some(r), g, s, l, sub)
                    })
                    .unwrap_or((None, None, None, None, None, None, None, false));
                cards.push(ExtractedCard {
                    kind: CardKind::Mc,
                    front,
                    back: String::new(),
                    position: i as i64,
                    due,
                    ease,
                    interval,
                    reps,
                    grade,
                    streak,
                    lapses,
                    suspended,
                    options,
                    correct,
                });
            }
            i += 1 + option_count;
            continue;
        }

        let (kind, front, back) = match classify_card_line(trimmed) {
            Some(c) => c,
            None => {
                i += 1;
                continue;
            }
        };

        let comment_idx = sr_comment_idx(&lines, i + 1);
        let (due, ease, interval, reps, grade, streak, lapses, suspended) = lines
            .get(comment_idx)
            .and_then(|l| parse_sr_comment(l))
            .map(|(d, e, iv, r, g, s, l, sub)| (Some(d), Some(e), Some(iv), Some(r), g, s, l, sub))
            .unwrap_or((None, None, None, None, None, None, None, false));

        cards.push(ExtractedCard {
            kind,
            front,
            back,
            position: i as i64,
            due,
            ease,
            interval,
            reps,
            grade,
            streak,
            lapses,
            suspended,
            options: Vec::new(),
            correct: Vec::new(),
        });
        i += 1;
    }

    cards
}

#[tauri::command]
pub async fn list_notes(
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<Vec<NoteMetadata>, String> {
    db::notes::list_by_workspace(&db, &workspace)
        .await
        .map_err(|e| e.to_string())
}

/// Build and dependency directories, skipped so a code repository can be
/// opened as a workspace directly.
///
/// A workspace is just a folder scanned for `.md`, so pointing the app at a
/// project already works — except the scan walks `node_modules/` and
/// `target/` and drowns long before it reaches `docs/`. This list is what
/// makes P7-3's "no importing" true rather than merely technically true.
/// `.git` needs no entry; the dot rule already covers it.
const EXCLUDED_DIRS: [&str; 4] = ["node_modules", "target", "dist", "build"];

/// Sidecar directories, which hold a note's ink, rendered PDF pages and
/// pasted images. They travel with the notes (see the storage boundary) but
/// they are not folders the user made, and listing them in the tree offers a
/// place to file a note that nothing should ever file a note in.
const SIDECAR_SUFFIXES: [&str; 5] = [".ink", ".pdf", ".assets", ".diagrams", ".versions"];

/// The workspace folder templates live in (P6-3). Excluded from the ordinary
/// scan for the same reason as the sidecar suffixes above: a template is
/// authored to be filled in, not a note in its own right, so it has no
/// business showing up in the tree or the search index.
const TEMPLATES_DIR: &str = "templates";

/// Dropped into every folder `create_folder` makes. It lives in the folder, not
/// in `.workspace.json`, so it survives rename/move and travels with the notes
/// while staying a plain dotfile the scan already ignores. Without it an empty
/// folder is indistinguishable from one some other tool made.
const FOLDER_MARKER: &str = ".nullnotes";

pub(crate) fn is_excluded_dir(name: &str) -> bool {
    name.starts_with('.')
        || SIDECAR_SUFFIXES.iter().any(|suffix| name.ends_with(suffix))
        || EXCLUDED_DIRS.contains(&name)
        || name == TEMPLATES_DIR
}

pub(super) async fn scan_dir_recursive(
    root: &std::path::Path,
    workspace: &str,
    shown_dot_folders: &[String],
) -> anyhow::Result<(Vec<NoteMetadata>, Vec<String>, Vec<String>)> {
    let mut notes = Vec::new();
    let mut folders = Vec::new();
    let mut canvases = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    let mut shown = std::collections::HashSet::new();

    while let Some(dir) = stack.pop() {
        let mut entries = tokio::fs::read_dir(&dir).await?;
        while let Some(entry) = entries.next_entry().await? {
            let path = entry.path();
            let file_type = entry.file_type().await?;

            if entry.file_name() == FOLDER_MARKER {
                shown.insert(dir.clone());
                continue;
            }

            if file_type.is_dir() {
                let name = entry.file_name().to_string_lossy().into_owned();
                if is_excluded_dir(&name) && !shown_dot_folders.contains(&name) {
                    continue;
                }
                folders.push(path.to_string_lossy().into_owned());
                stack.push(path);
                continue;
            }

            let extension = path.extension().and_then(|e| e.to_str());
            if matches!(extension, Some("canvas" | "base")) {
                shown.insert(dir.clone());
                canvases.push(path.to_string_lossy().into_owned());
                continue;
            }
            if extension != Some("md") {
                continue;
            }
            shown.insert(dir.clone());
            let path_str = path.to_string_lossy().into_owned();
            let title = match read_note(&path).await {
                Ok(content) => title_from_content(&content),
                Err(_) => path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("Untitled")
                    .to_string(),
            };
            let updated_at = entry
                .metadata()
                .await
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as i64)
                .unwrap_or_else(now_ms);
            notes.push(NoteMetadata {
                id: Uuid::new_v4().to_string(),
                title,
                path: path_str,
                workspace: workspace.to_string(),
                updated_at,
            });
        }
    }

    // Ancestors of a kept folder need no entry: the tree builder recreates
    // every intermediate segment from the deeper path.
    folders.retain(|f| shown.contains(std::path::Path::new(f)));

    Ok((notes, folders, canvases))
}

// A scan only writes each note's title row. Notes that reached this machine
// without a save or reindex (clone, pull, sync) would otherwise have no tasks,
// tags, links or search text. Those, and notes whose file is newer than their
// row, get a full index; a note indexed in-app has `updated_at >= mtime` and is
// skipped. Must run before the scan overwrites `updated_at` with the mtime.
async fn index_unindexed_notes(
    notes: &[NoteMetadata],
    workspace: &str,
    db: &DbPool,
) -> anyhow::Result<()> {
    let indexed = db::notes::content_indexed_paths(db).await?;
    let previous: std::collections::HashMap<String, i64> =
        db::notes::list_by_workspace(db, workspace)
            .await?
            .into_iter()
            .map(|n| (n.path, n.updated_at))
            .collect();
    for meta in notes {
        let stale = !indexed.contains(&meta.path)
            || previous
                .get(&meta.path)
                .is_none_or(|&at| meta.updated_at > at);
        if !stale {
            continue;
        }
        let result = match read_note(Path::new(&meta.path)).await {
            Ok(content) => index_note_at(&meta.path, workspace, &content, db).await,
            Err(e) => Err(e),
        };
        if let Err(e) = result {
            tracing::warn!(path = %meta.path, error = %e, "scan could not index note content");
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn scan_workspace(
    workspace: String,
    shown_dot_folders: Vec<String>,
    db: State<'_, DbPool>,
) -> Result<WorkspaceTree, String> {
    let (notes, folders, canvases) = scan_dir_recursive(
        std::path::Path::new(&workspace),
        &workspace,
        &shown_dot_folders,
    )
    .await
    .map_err(|e| e.to_string())?;

    index_unindexed_notes(&notes, &workspace, &db)
        .await
        .map_err(|e| e.to_string())?;

    for meta in &notes {
        db::notes::index_note(&db, meta)
            .await
            .map_err(|e| e.to_string())?;
    }

    // The scan decides what the tree shows. An index row it did not see is
    // stale: deleted or moved while the app was closed (git pull, another
    // editor), or under a directory the scan now excludes (`node_modules`).
    // The tree builds folders from note paths, so a stale row would resurrect
    // a folder that should not be listed.
    let scanned: std::collections::HashSet<&str> = notes.iter().map(|n| n.path.as_str()).collect();
    let mut indexed = db::notes::list_by_workspace(&db, &workspace)
        .await
        .map_err(|e| e.to_string())?;
    let (kept, stale): (Vec<_>, Vec<_>) = indexed
        .drain(..)
        .partition(|n| scanned.contains(n.path.as_str()));
    for note in &stale {
        forget_note(&note.path, &db)
            .await
            .map_err(|e| e.to_string())?;
    }
    let indexed = kept;

    db::courses::reindex(&db, &workspace, std::path::Path::new(&workspace))
        .await
        .map_err(|e| e.to_string())?;

    Ok(WorkspaceTree {
        notes: indexed,
        folders,
        canvases,
    })
}

#[tauri::command]
pub async fn open_note(workspace: String, path: String) -> Result<String, String> {
    require_within_workspace(&workspace, &path)?;
    read_note(Path::new(&path)).await.map_err(|e| e.to_string())
}

// A PowerShell `>` redirect writes UTF-16 with a BOM, which no reader here can
// parse. The BOM is unambiguous, so such a file is rewritten as UTF-8 in place
// the first time it is read: the text is unchanged, so an open buffer still
// matches the disk, and every later reader sees valid UTF-8. BOM-less UTF-16
// is not guessed at.
fn decode_utf16_bom(bytes: &[u8]) -> Option<String> {
    let (rest, little_endian) = match bytes {
        [0xFF, 0xFE, rest @ ..] => (rest, true),
        [0xFE, 0xFF, rest @ ..] => (rest, false),
        _ => return None,
    };
    let (pairs, odd_byte) = rest.as_chunks::<2>();
    if !odd_byte.is_empty() {
        return None;
    }
    let units = pairs.iter().map(|&pair| {
        if little_endian {
            u16::from_le_bytes(pair)
        } else {
            u16::from_be_bytes(pair)
        }
    });
    char::decode_utf16(units)
        .collect::<Result<String, _>>()
        .ok()
}

pub(super) async fn read_note(path: &Path) -> anyhow::Result<String> {
    let bytes = tokio::fs::read(path).await?;
    match decode_utf16_bom(&bytes) {
        Some(text) => {
            write_atomic(path, &text).await?;
            Ok(text)
        }
        None => Ok(String::from_utf8(bytes)?),
    }
}

// A note is only ever replaced wholesale, so a partially written file is
// always corruption. Write a sibling temp file, fsync it, then rename over
// the target — the reader sees either the whole old note or the whole new one.
pub(crate) async fn write_atomic(path: &Path, content: &str) -> anyhow::Result<()> {
    let dir = path
        .parent()
        .ok_or_else(|| anyhow::anyhow!("note path has no parent directory: {}", path.display()))?;
    let file_name = path
        .file_name()
        .ok_or_else(|| anyhow::anyhow!("note path has no file name: {}", path.display()))?;
    let tmp = dir.join(format!(
        ".{}.{}.tmp",
        file_name.to_string_lossy(),
        Uuid::new_v4()
    ));

    let write = async {
        let mut file = tokio::fs::File::create(&tmp).await?;
        file.write_all(content.as_bytes()).await?;
        file.sync_all().await?;
        anyhow::Ok(())
    };

    let result = match write.await {
        Ok(()) => tokio::fs::rename(&tmp, path)
            .await
            .map_err(anyhow::Error::from),
        Err(e) => Err(e),
    };
    if result.is_err() {
        let _ = tokio::fs::remove_file(&tmp).await;
    }
    result
}

// Pages-mode notes hold only `pdf-page` blocks referencing rendered page
// images — none of a PDF's own text ever lands in the note's Markdown, so
// without this the note is unsearchable by content (issue #33). The text
// itself lives in the `.pdf` sidecar `import_pdf_pages` wrote it into, not
// the note file, so it can't just be part of `content` here.
async fn pdf_search_text_for(note_path: &str) -> String {
    let sidecar = super::sidecar_dir_for(note_path, "pdf");
    let text_path = Path::new(&sidecar).join(super::pdf::PDF_SEARCH_TEXT_FILE);
    tokio::fs::read_to_string(text_path)
        .await
        .unwrap_or_default()
}

// A ```diagram block's `jsonSrc` (DiagramBlock.tsx's markdown serializer)
// points at the `.excalidraw` sidecar holding the actual scene — the only
// place a diagram's typed text elements (state/node labels) exist as
// machine-readable text (issue #41). Pulls just those `text`-type elements'
// strings out, skipping anything that doesn't parse rather than failing the
// whole reindex over one malformed or missing diagram.
async fn diagram_search_text_for(content: &str) -> String {
    let re = match Regex::new(r"(?s)```diagram\n(.*?)\n```") {
        Ok(re) => re,
        Err(_) => return String::new(),
    };
    let mut texts = Vec::new();
    for caps in re.captures_iter(content) {
        let Some(json_src) = caps
            .get(1)
            .and_then(|g| serde_json::from_str::<serde_json::Value>(g.as_str()).ok())
            .and_then(|block| block.get("jsonSrc")?.as_str().map(str::to_string))
        else {
            continue;
        };
        let Ok(raw) = tokio::fs::read_to_string(&json_src).await else {
            continue;
        };
        let Ok(scene) = serde_json::from_str::<serde_json::Value>(&raw) else {
            continue;
        };
        let Some(elements) = scene.get("elements").and_then(|e| e.as_array()) else {
            continue;
        };
        for element in elements {
            if element.get("type").and_then(|t| t.as_str()) != Some("text") {
                continue;
            }
            if let Some(text) = element.get("text").and_then(|t| t.as_str()) {
                texts.push(text.to_string());
            }
        }
    }
    texts.join("\n")
}

fn merge_unique(mut base: Vec<String>, extra: Vec<String>) -> Vec<String> {
    let mut seen: HashSet<String> = base.iter().map(|s| s.to_lowercase()).collect();
    base.extend(extra.into_iter().filter(|s| seen.insert(s.to_lowercase())));
    base
}

pub(super) async fn index_note_at(
    path: &str,
    workspace: &str,
    content: &str,
    db: &DbPool,
) -> anyhow::Result<()> {
    let title = title_from_content(content);
    let meta = NoteMetadata {
        id: Uuid::new_v4().to_string(),
        title: title.clone(),
        path: path.to_string(),
        workspace: workspace.to_string(),
        updated_at: now_ms(),
    };
    db::notes::index_note(db, &meta).await?;
    let pdf_text = pdf_search_text_for(path).await;
    let diagram_text = diagram_search_text_for(content).await;
    let (props, parse_error) = match parse_properties(split_frontmatter(content).0) {
        Ok(props) => (props, None),
        Err(e) => (Properties::new(), Some(e)),
    };
    let mut fts_body = split_frontmatter(content).1.to_string();
    for extra in [&pdf_text, &diagram_text, &property_text(&props)] {
        if !extra.is_empty() {
            fts_body.push_str("\n\n");
            fts_body.push_str(extra);
        }
    }
    db::notes::index_note_content(db, path, &title, &fts_body).await?;
    let tags = merge_unique(extract_tags(content), property_tags(&props));
    db::notes::set_tags(db, path, &tags).await?;
    let links = merge_unique(extract_links(content), property_links(&props));
    db::notes::set_links(db, path, &links).await?;
    db::properties::set_properties(db, path, &props, parse_error.as_deref()).await?;
    db::courses::set_lecture(db, workspace, path, &props).await?;
    db::courses::set_concept(db, workspace, path, &props).await?;
    db::study::set_item(db, workspace, path, content).await?;
    db::study::source_changed(db, path, content).await?;
    let code_links = extract_code_links_with_fingerprints(content, workspace).await;
    db::notes::set_code_links(db, path, &code_links).await?;
    db::notes::set_tasks(db, path, &extract_tasks(content)).await?;
    db::notes::set_cards(db, path, &extract_cards(content)).await?;
    Ok(())
}

// Deliberately does no database work: typing latency must not depend on
// FTS/tag/link reindexing. The caller drives `reindex_note` separately.
#[tauri::command]
#[tracing::instrument(skip(workspace, content), fields(bytes = content.len()))]
pub async fn save_note(workspace: String, path: String, content: String) -> Result<(), String> {
    require_within_workspace(&workspace, &path)?;
    write_atomic(Path::new(&path), &content)
        .await
        .map_err(|e| {
            tracing::error!(error = %e, "save failed");
            e.to_string()
        })?;
    tracing::debug!("saved");
    Ok(())
}

#[tauri::command]
#[tracing::instrument(skip(app, workspace, content, db), fields(bytes = content.len()))]
pub async fn reindex_note<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    workspace: String,
    content: String,
    db: State<'_, DbPool>,
) -> Result<(), String> {
    if let Ok(dir) = app.path().app_data_dir() {
        super::versions::snapshot(&dir, &path, &content).await;
    }
    index_note_at(&path, &workspace, &content, &db)
        .await
        .map_err(|e| {
            tracing::error!(error = %e, "reindex failed");
            e.to_string()
        })?;
    tracing::info!("reindexed");
    Ok(())
}

// Used when a file changes underneath us: the index follows the disk, and a
// note deleted externally drops out of search, tags and links.
#[tauri::command]
#[tracing::instrument(skip(workspace, db))]
pub async fn reindex_from_disk(
    path: String,
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<bool, String> {
    match read_note(Path::new(&path)).await {
        Ok(content) => {
            index_note_at(&path, &workspace, &content, &db)
                .await
                .map_err(|e| {
                    tracing::error!(error = %e, "reindex from disk failed");
                    e.to_string()
                })?;
            tracing::info!("reindexed from disk");
            Ok(true)
        }
        Err(_) => {
            forget_note(&path, &db).await.map_err(|e| {
                tracing::error!(error = %e, "forgetting deleted note failed");
                e.to_string()
            })?;
            tracing::info!("note gone from disk, dropped from index");
            Ok(false)
        }
    }
}

// Replaces the same heading `title_from_content` would have read the title
// from, preserving its `#` depth. A note with no heading at all (the
// fallback-first-line case) gets one prepended, matching `create_note`'s shape.
fn rewrite_title(content: &str, new_title: &str) -> String {
    let (frontmatter, content) = split_frontmatter(content);
    let mut replaced = false;
    let mut lines: Vec<String> = Vec::new();
    for line in content.lines() {
        let trimmed = line.trim();
        if !replaced && !trimmed.is_empty() && trimmed.starts_with('#') {
            let heading = trimmed.trim_start_matches('#').trim();
            if !heading.is_empty() {
                let hashes: String = trimmed.chars().take_while(|c| *c == '#').collect();
                lines.push(format!("{hashes} {new_title}"));
                replaced = true;
                continue;
            }
        }
        lines.push(line.to_string());
    }
    let mut rewritten = lines.join("\n");
    if content.ends_with('\n') {
        rewritten.push('\n');
    }
    if !replaced {
        rewritten = format!("# {new_title}\n\n{rewritten}");
    }
    format!("{frontmatter}{rewritten}")
}

// Flips the checkbox on the line at `position` (the same 0-indexed line
// number `extract_tasks` assigned it), matching `rewrite_title`'s
// split-rejoin-preserve-trailing-newline shape. `None` means the line no
// longer looks like a task — the note changed on disk since the view last
// listed it — and the caller surfaces that as a normal error rather than
// silently mangling an unrelated line.
fn toggle_task_line(content: &str, position: i64) -> Option<String> {
    let re = Regex::new(r"^(\s*-\s\[)([ xX])(\]\s.*)$").ok()?;
    let mut lines: Vec<String> = content.lines().map(str::to_string).collect();
    let idx = usize::try_from(position).ok()?;
    let line = lines.get(idx)?;
    let caps = re.captures(line)?;
    let flipped = if caps[2].eq_ignore_ascii_case("x") {
        " "
    } else {
        "x"
    };
    lines[idx] = format!("{}{}{}", &caps[1], flipped, &caps[3]);

    let mut rewritten = lines.join("\n");
    if content.ends_with('\n') {
        rewritten.push('\n');
    }
    Some(rewritten)
}

async fn toggle_task_at(
    path: &str,
    position: i64,
    workspace: &str,
    db: &DbPool,
) -> anyhow::Result<()> {
    let content = tokio::fs::read_to_string(path).await?;
    let new_content = toggle_task_line(&content, position)
        .ok_or_else(|| anyhow::anyhow!("no task at line {position} in {path}"))?;
    write_atomic(Path::new(path), &new_content).await?;
    index_note_at(path, workspace, &new_content, db).await?;
    Ok(())
}

// Mirrors `toggle_task_line`'s shape exactly: pure, no I/O, `None` when the
// line no longer looks like a card (the note changed on disk since the
// review queue was built) — surfaced as an error by the caller, never
// silently mangling an unrelated line.
pub fn grade_card_line(
    content: &str,
    position: i64,
    grade: sm2::Grade,
    today: chrono::NaiveDate,
    scheduler: Scheduler,
) -> Option<String> {
    let mut lines: Vec<String> = content.lines().map(str::to_string).collect();
    let idx = usize::try_from(position).ok()?;
    let trimmed = lines.get(idx)?.trim().to_string();

    let borrowed: Vec<&str> = lines.iter().map(String::as_str).collect();
    let comment_idx = if is_mc_question_line(&trimmed) {
        let option_count = mc_block_option_count(&borrowed, idx);
        if option_count == 0 {
            return None;
        }
        sr_comment_idx(&borrowed, idx + 1 + option_count)
    } else {
        classify_card_line(&trimmed)?;
        sr_comment_idx(&borrowed, idx + 1)
    };

    let existing = lines.get(comment_idx).and_then(|l| parse_sr_comment(l));
    let (current, current_streak, current_lapses, current_suspended, due) = existing
        .as_ref()
        .map(
            |(due, ease, interval, reps, _, streak, lapses, suspended)| {
                (
                    sm2::CardState {
                        ease: *ease,
                        interval: *interval,
                        reps: *reps,
                    },
                    streak.unwrap_or(0),
                    lapses.unwrap_or(0),
                    *suspended,
                    Some(due.clone()),
                )
            },
        )
        .unwrap_or((sm2::CardState::default(), 0, 0, false, None));

    let (next, fsrs_state) = match scheduler {
        Scheduler::Sm2 => (sm2::next_state(current, grade, today), None),
        Scheduler::Fsrs { retention } => {
            let previous = lines
                .get(comment_idx)
                .and_then(|l| parse_fsrs_state(l))
                .or_else(|| {
                    existing
                        .as_ref()
                        .map(|_| fsrs::from_sm2(current.ease, current.interval))
                });
            let elapsed = due
                .and_then(|d| chrono::NaiveDate::parse_from_str(&d, "%Y-%m-%d").ok())
                .map(|d| (today - (d - chrono::Duration::days(current.interval))).num_days())
                .unwrap_or(0);
            let (state, scheduled) = fsrs::next_state(previous, elapsed, grade, retention, today);
            let reps = if grade == sm2::Grade::Again {
                0
            } else {
                current.reps + 1
            };
            (
                sm2::Scheduled {
                    ease: current.ease,
                    reps,
                    ..scheduled
                },
                Some(state),
            )
        }
    };
    let next_streak = sm2::next_streak(current_streak, grade);
    let next_lapses = sm2::next_lapses(current_lapses, current.reps, grade);
    let suspended_part = if current_suspended {
        " suspended=true"
    } else {
        ""
    };
    let comment = format!(
        "<!-- sr due={} ease={:.2} interval={} reps={} grade={} streak={} lapses={}{}{} -->",
        next.due,
        next.ease,
        next.interval,
        next.reps,
        grade.as_str(),
        next_streak,
        next_lapses,
        suspended_part,
        fsrs_suffix(fsrs_state)
    );

    let has_comment_line = lines
        .get(comment_idx)
        .map(|l| parse_sr_comment(l).is_some())
        .unwrap_or(false);
    if has_comment_line {
        lines[comment_idx] = comment;
    } else {
        lines.insert(comment_idx, comment);
    }

    let mut rewritten = lines.join("\n");
    if content.ends_with('\n') {
        rewritten.push('\n');
    }
    Some(rewritten)
}

pub fn set_card_suspended_line(content: &str, position: i64, suspended: bool) -> Option<String> {
    let mut lines: Vec<String> = content.lines().map(str::to_string).collect();
    let idx = usize::try_from(position).ok()?;
    let trimmed = lines.get(idx)?.trim().to_string();

    let borrowed: Vec<&str> = lines.iter().map(String::as_str).collect();
    let comment_idx = if is_mc_question_line(&trimmed) {
        let option_count = mc_block_option_count(&borrowed, idx);
        if option_count == 0 {
            return None;
        }
        sr_comment_idx(&borrowed, idx + 1 + option_count)
    } else {
        classify_card_line(&trimmed)?;
        sr_comment_idx(&borrowed, idx + 1)
    };

    let (due, ease, interval, reps, grade, streak, lapses, _old_suspended) = lines
        .get(comment_idx)
        .and_then(|l| parse_sr_comment(l))
        .unwrap_or_else(|| (sm2::today(), 2.5, 0, 0, None, None, None, false));

    let grade_part = grade
        .map(|g| format!(" grade={}", g.as_str()))
        .unwrap_or_default();
    let streak_part = streak.map(|s| format!(" streak={s}")).unwrap_or_default();
    let lapses_part = lapses.map(|l| format!(" lapses={l}")).unwrap_or_default();
    let suspended_part = if suspended { " suspended=true" } else { "" };
    let fsrs_part = fsrs_suffix(lines.get(comment_idx).and_then(|l| parse_fsrs_state(l)));
    let comment = format!(
        "<!-- sr due={due} ease={ease:.2} interval={interval} reps={reps}{grade_part}{streak_part}{lapses_part}{suspended_part}{fsrs_part} -->"
    );

    let has_comment_line = lines
        .get(comment_idx)
        .map(|l| parse_sr_comment(l).is_some())
        .unwrap_or(false);
    if has_comment_line {
        lines[comment_idx] = comment;
    } else {
        lines.insert(comment_idx, comment);
    }

    let mut rewritten = lines.join("\n");
    if content.ends_with('\n') {
        rewritten.push('\n');
    }
    Some(rewritten)
}

async fn set_card_suspended_at(
    path: &str,
    position: i64,
    suspended: bool,
    workspace: &str,
    db: &DbPool,
) -> anyhow::Result<()> {
    let content = read_note_or_forget(path, db).await?;
    let new_content = set_card_suspended_line(&content, position, suspended)
        .ok_or_else(|| anyhow::anyhow!("no card at line {position} in {path}"))?;
    write_atomic(Path::new(path), &new_content).await?;
    index_note_at(path, workspace, &new_content, db).await?;
    Ok(())
}

// A card can outlive its note in the index: nothing purges a workspace
// scan's stale rows (see scan_workspace), so a note deleted outside the
// app (Explorer, a git pull) leaves its review_cards row queued forever.
// Reads are the one place that naturally discovers this, so clean up right
// here rather than guessing from a directory snapshot elsewhere. Shared by
// every grading path (grade_card_at, grade_mc_card_at) so this cleanup is
// written once, not duplicated per caller.
async fn read_note_or_forget(path: &str, db: &DbPool) -> anyhow::Result<String> {
    match tokio::fs::read_to_string(path).await {
        Ok(content) => Ok(content),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            forget_note(path, db).await?;
            anyhow::bail!("note no longer exists on disk; removed from review queue");
        }
        Err(e) => Err(e.into()),
    }
}

fn card_comment_idx(lines: &[&str], position: i64) -> Option<usize> {
    let idx = usize::try_from(position).ok()?;
    let trimmed = lines.get(idx)?.trim();
    if is_mc_question_line(trimmed) {
        let option_count = mc_block_option_count(lines, idx);
        if option_count == 0 {
            return None;
        }
        Some(sr_comment_idx(lines, idx + 1 + option_count))
    } else {
        classify_card_line(trimmed)?;
        Some(sr_comment_idx(lines, idx + 1))
    }
}

/// The card's current schedule comment, so a grade can be undone exactly.
/// Outer `None`: no card at `position`; inner `None`: the card has no comment yet.
pub fn card_schedule_line(content: &str, position: i64) -> Option<Option<String>> {
    let lines: Vec<&str> = content.lines().collect();
    let comment_idx = card_comment_idx(&lines, position)?;
    Some(
        lines
            .get(comment_idx)
            .filter(|l| parse_sr_comment(l).is_some())
            .map(|l| l.to_string()),
    )
}

/// Puts `previous` (from `card_schedule_line`) back as the card's schedule
/// comment, removing the comment when the card had none. Refuses a `previous`
/// that is not a schedule comment, since it is written into the note verbatim.
pub fn restore_card_schedule_line(
    content: &str,
    position: i64,
    previous: Option<&str>,
) -> Option<String> {
    if previous.is_some_and(|p| parse_sr_comment(p).is_none()) {
        return None;
    }
    let borrowed: Vec<&str> = content.lines().collect();
    let comment_idx = card_comment_idx(&borrowed, position)?;
    let mut lines: Vec<String> = borrowed.iter().map(|l| l.to_string()).collect();
    let has_comment = lines
        .get(comment_idx)
        .is_some_and(|l| parse_sr_comment(l).is_some());
    match (previous, has_comment) {
        (Some(p), true) => lines[comment_idx] = p.to_string(),
        (Some(p), false) => lines.insert(comment_idx, p.to_string()),
        (None, true) => {
            lines.remove(comment_idx);
        }
        (None, false) => {}
    }
    let mut rewritten = lines.join("\n");
    if content.ends_with('\n') {
        rewritten.push('\n');
    }
    Some(rewritten)
}

async fn get_card_schedule_at(path: &str, position: i64) -> anyhow::Result<Option<String>> {
    let content = tokio::fs::read_to_string(path).await?;
    card_schedule_line(&content, position)
        .ok_or_else(|| anyhow::anyhow!("no card at line {position} in {path}"))
}

async fn restore_card_schedule_at(
    path: &str,
    position: i64,
    previous: Option<&str>,
    workspace: &str,
    db: &DbPool,
) -> anyhow::Result<()> {
    let content = read_note_or_forget(path, db).await?;
    let new_content = restore_card_schedule_line(&content, position, previous)
        .ok_or_else(|| anyhow::anyhow!("no card at line {position} in {path}"))?;
    write_atomic(Path::new(path), &new_content).await?;
    index_note_at(path, workspace, &new_content, db).await?;
    Ok(())
}

/// The text the card is known by in the attempt log: its front, or an MC card's question.
fn card_front(content: &str, position: i64) -> Option<String> {
    let trimmed = content.lines().nth(usize::try_from(position).ok()?)?.trim();
    if is_mc_question_line(trimmed) {
        return Some(trimmed.trim_end_matches("::").trim().to_string());
    }
    classify_card_line(trimmed).map(|(_, front, _)| front)
}

async fn grade_card_at(
    path: &str,
    position: i64,
    grade: sm2::Grade,
    workspace: &str,
    db: &DbPool,
    evidence_device: Option<&str>,
) -> anyhow::Result<()> {
    let content = read_note_or_forget(path, db).await?;
    let today = chrono::Utc::now().date_naive();
    let scheduler = read_scheduler_at(workspace).await;
    let new_content = grade_card_line(&content, position, grade, today, scheduler)
        .ok_or_else(|| anyhow::anyhow!("no card at line {position} in {path}"))?;
    write_atomic(Path::new(path), &new_content).await?;
    index_note_at(path, workspace, &new_content, db).await?;
    if let (Some(device), Some(front)) = (evidence_device, card_front(&content, position)) {
        // The schedule is already saved and is the card's own state: a log
        // failure must not fail the grade.
        if let Err(e) =
            crate::card_evidence::log(db, workspace, path, &content, &front, grade, device).await
        {
            tracing::warn!(path, error = %e, "could not log card evidence");
        }
    }
    Ok(())
}

async fn grade_mc_card_at(
    path: &str,
    position: i64,
    picked: &[usize],
    workspace: &str,
    db: &DbPool,
    evidence_device: Option<&str>,
) -> anyhow::Result<McGradeResult> {
    let content = read_note_or_forget(path, db).await?;
    let lines: Vec<&str> = content.lines().collect();
    let idx = usize::try_from(position)?;
    let trimmed = lines
        .get(idx)
        .ok_or_else(|| anyhow::anyhow!("no card at line {position} in {path}"))?
        .trim();
    if !is_mc_question_line(trimmed) {
        anyhow::bail!("line {position} in {path} is not a multiple-choice card");
    }
    let (_, _, correct) = parse_mc_block(&lines, idx)
        .ok_or_else(|| anyhow::anyhow!("no multiple-choice card at line {position} in {path}"))?;

    let mut picked_sorted = picked.to_vec();
    picked_sorted.sort_unstable();
    let mut correct_sorted = correct.clone();
    correct_sorted.sort_unstable();
    let is_correct = picked_sorted == correct_sorted;

    let option_count = mc_block_option_count(&lines, idx);
    let last_grade = lines
        .get(idx + 1 + option_count)
        .and_then(|l| parse_sr_comment(l))
        .and_then(|(_, _, _, _, grade, _, _, _)| grade);
    let resolved = sm2::mc_auto_grade(last_grade, is_correct);

    grade_card_at(path, position, resolved, workspace, db, evidence_device).await?;

    Ok(McGradeResult { correct })
}

#[allow(clippy::expect_used)]
fn wiki_link_regex() -> &'static Regex {
    static RE: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\[\[([^\]\n]+)\]\]").expect("static wiki-link pattern"))
}

/// The note-naming part of a `[[Note#Heading|label]]` body, trimmed.
fn link_target(body: &str) -> &str {
    body.split(['#', '|']).next().unwrap_or(body).trim()
}

/// Rewrites the target of every link for which `points_at_note` holds,
/// carrying any `#heading` / `|label` suffix over untouched.
pub(super) fn retarget_links(
    content: &str,
    points_at_note: impl Fn(&str) -> bool,
    new_target: impl Fn(&str) -> String,
) -> String {
    wiki_link_regex()
        .replace_all(content, |caps: &regex::Captures| {
            let body = &caps[1];
            let target = link_target(body);
            if !points_at_note(target) {
                return caps[0].to_string();
            }
            let suffix = body.find(['#', '|']).map_or("", |i| &body[i..]);
            format!("[[{}{suffix}]]", new_target(target))
        })
        .into_owned()
}

// Wiki-links resolve by title case-insensitively (`backlinks_for`), and
// `extract_links` trims whitespace inside the brackets, so the rewrite must
// tolerate both rather than only matching an exact `[[Old]]`. A `#heading`
// and/or `|label` suffix is carried over untouched.
pub(super) fn rewrite_links(
    content: &str,
    old_title: &str,
    new_title: &str,
) -> anyhow::Result<String> {
    let pattern = format!(
        r"(?i)\[\[\s*{}\s*((?:[#|][^\]\n]*)?)\]\]",
        regex::escape(old_title)
    );
    let re = Regex::new(&pattern)?;
    Ok(re
        .replace_all(content, |caps: &regex::Captures| {
            format!("[[{new_title}{}]]", &caps[1])
        })
        .into_owned())
}

// Image/ink/pdf/diagram embeds hold a sidecar-relative link ("Old Note.assets/
// foo.png"); NoteImage's Markdown syntax stores it `encodeURI`-escaped, the
// fenced ink/pdf/diagram blocks store it raw. Rewriting the directory prefix
// in both forms keeps embeds resolvable after the sidecar dirs are renamed.
pub(super) fn rewrite_sidecar_links(content: &str, old_stem: &str, new_stem: &str) -> String {
    let mut out = content.to_string();
    for suffix in [".ink", ".pdf", ".assets", ".diagrams"] {
        out = out.replace(
            &format!("{old_stem}{suffix}/"),
            &format!("{new_stem}{suffix}/"),
        );
        out = out.replace(
            &format!("{}{suffix}/", encode_uri_stem(old_stem)),
            &format!("{}{suffix}/", encode_uri_stem(new_stem)),
        );
    }
    out
}

// Mirrors the frontend's `encodeURI` boundary encoding (NoteImage.tsx): its
// unescaped set stays raw (stems of externally created notes are not limited to
// what `note_filename` produces); everything else, spaces and non-ASCII letters
// included, is percent-encoded by UTF-8 byte.
pub(super) fn encode_uri_stem(stem: &str) -> String {
    let mut out = String::new();
    for c in stem.chars() {
        if c.is_ascii_alphanumeric() || "-_.!~*'();,/?:@&=+$#".contains(c) {
            out.push(c);
        } else if c == ' ' {
            out.push_str("%20");
        } else {
            let mut buf = [0u8; 4];
            for byte in c.encode_utf8(&mut buf).as_bytes() {
                out.push_str(&format!("%{byte:02X}"));
            }
        }
    }
    out
}

// Titles are how `create_note` derives a filename in the first place, so a
// rename that leaves the filename behind is only half done — everything that
// keys off the path (Explorer, `.workspace.json`, git) would keep showing the
// pre-rename name forever. Move the file (and its sidecars) to match, the
// same way `move_note_at` does for a drag-and-drop move, and hand the new
// path back so the caller can update open tabs.
async fn rename_note_at(
    path: &str,
    new_title: &str,
    workspace: &str,
    db: &DbPool,
) -> anyhow::Result<NoteMetadata> {
    ensure_markdown(path)?;
    let old_content = tokio::fs::read_to_string(path).await?;
    let old_title = title_from_content(&old_content);

    let parent = Path::new(path)
        .parent()
        .ok_or_else(|| anyhow::anyhow!("note path has no parent folder: {path}"))?;
    let desired_path = parent.join(note_filename(new_title));
    let desired_path_str = desired_path.to_string_lossy().into_owned();

    // Resolved against the workspace as it is now: only links that currently
    // reach this note are rewritten, never ones meant for a same-titled note
    // elsewhere. A bare link takes the new title, a qualified one keeps its
    // folder prefix and takes the new filename stem.
    let refs = workspace_refs(db, workspace).await?;
    let points_at_me = |t: &str| resolve(t, &refs).as_deref() == Some(path);
    let new_stem = desired_path
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    let new_target = |t: &str| match t.rfind(['/', '\\']) {
        Some(i) => format!("{}{new_stem}", &t[..=i]),
        None => new_title.to_string(),
    };
    let backlinkers = if old_title != new_title {
        db::notes::backlinks_for(db, workspace, path).await?
    } else {
        Vec::new()
    };

    let mut new_content = rewrite_title(&old_content, new_title);
    if old_title != new_title {
        new_content = retarget_links(&new_content, points_at_me, new_target);
    }

    let new_path = if desired_path_str != path {
        // Same silent-overwrite hazard as `move_note_at`: a same-named note
        // already at the destination must block the rename, not lose its content.
        if tokio::fs::metadata(&desired_path).await.is_ok() {
            anyhow::bail!("a note already exists at {desired_path_str}");
        }
        tokio::fs::rename(path, &desired_path).await?;
        for suffix in ["ink", "pdf", "diagrams", "assets", "versions"] {
            let old_dir = super::sidecar_dir_for(path, suffix);
            if tokio::fs::metadata(&old_dir).await.is_ok() {
                let new_dir = super::sidecar_dir_for(&desired_path_str, suffix);
                tokio::fs::rename(&old_dir, &new_dir).await?;
            }
        }
        db::notes::update_path(db, path, &desired_path_str).await?;
        desired_path_str
    } else {
        path.to_string()
    };

    // Sidecar dirs were just renamed above; the note's own Markdown still
    // points image/ink/pdf/diagram embeds at the pre-rename directory name
    // unless those links are rewritten the same way title/wiki-links are.
    if new_path != path {
        let old_stem = Path::new(path)
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy();
        let new_stem = Path::new(&new_path)
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy();
        new_content = rewrite_sidecar_links(&new_content, &old_stem, &new_stem);
    }

    write_atomic(Path::new(&new_path), &new_content).await?;
    index_note_at(&new_path, workspace, &new_content, db).await?;

    for backlinker in backlinkers {
        if backlinker.path == path {
            continue;
        }
        let content = tokio::fs::read_to_string(&backlinker.path).await?;
        let rewritten = retarget_links(&content, points_at_me, new_target);
        if rewritten != content {
            write_atomic(Path::new(&backlinker.path), &rewritten).await?;
            index_note_at(&backlinker.path, workspace, &rewritten, db).await?;
        }
    }

    Ok(NoteMetadata {
        id: Uuid::new_v4().to_string(),
        title: new_title.to_string(),
        path: new_path,
        workspace: workspace.to_string(),
        updated_at: now_ms(),
    })
}

#[tauri::command]
pub async fn rename_note(
    path: String,
    new_title: String,
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<NoteMetadata, String> {
    rename_note_at(&path, &new_title, &workspace, &db)
        .await
        .map_err(|e| e.to_string())
}

// Same-length stand-in for `strip_code`: fenced and inline code spans are
// blanked out (newlines kept) rather than removed, so match byte offsets
// found in the masked copy line up exactly with `content`.
fn mask_code(content: &str) -> String {
    let mask = |s: &str| -> String {
        s.chars()
            .map(|c| if c == '\n' { '\n' } else { 'x' })
            .collect()
    };
    let fenced = Regex::new(r"(?s)```.*?```")
        .map(|re| {
            re.replace_all(content, |caps: &regex::Captures| mask(&caps[0]))
                .into_owned()
        })
        .unwrap_or_else(|_| content.to_string());
    Regex::new(r"`[^`\n]*`")
        .map(|re| {
            re.replace_all(&fenced, |caps: &regex::Captures| mask(&caps[0]))
                .into_owned()
        })
        .unwrap_or(fenced)
}

// Rewrites only the tag word itself (the capture group), not the leading `#`
// or whitespace `extract_tags`'s own pattern anchors on — same match, smaller
// replacement. Matched against `mask_code(content)` so a tag name that also
// appears inside a fenced or inline code span (`#include`, `#define`) is left
// alone, consistent with `extract_tags` never counting those as tags either.
#[allow(clippy::expect_used)]
fn rewrite_tag(content: &str, old_tag: &str, new_tag: &str) -> anyhow::Result<String> {
    let masked = mask_code(content);
    let re = Regex::new(r"(?:^|\s)#([A-Za-z][\w-]*)")?;
    let old_lower = old_tag.to_lowercase();
    let mut result = String::with_capacity(content.len());
    let mut last_end = 0;
    for caps in re.captures_iter(&masked) {
        let m = caps
            .get(1)
            .expect("group 1 always matches with the outer alternation");
        if m.as_str().to_lowercase() != old_lower {
            continue;
        }
        result.push_str(&content[last_end..m.start()]);
        result.push_str(new_tag);
        last_end = m.end();
    }
    result.push_str(&content[last_end..]);
    Ok(result)
}

async fn rename_tag_at(
    old_tag: &str,
    new_tag: &str,
    workspace: &str,
    db: &DbPool,
) -> anyhow::Result<usize> {
    let mut renamed = 0;
    for note in db::notes::notes_with_tag(db, workspace, old_tag).await? {
        let content = tokio::fs::read_to_string(&note.path).await?;
        let rewritten = rewrite_tag(&content, old_tag, new_tag)?;
        if rewritten != content {
            write_atomic(Path::new(&note.path), &rewritten).await?;
            index_note_at(&note.path, workspace, &rewritten, db).await?;
            renamed += 1;
        }
    }
    Ok(renamed)
}

/// Finds every note tagged `#old_tag` and rewrites it to `#new_tag`, the same
/// "find every note, rewrite text, reindex" shape `rename_note_at` uses for
/// title/link renames, keyed on tag text instead of a note title. Returns the
/// number of notes touched.
#[tauri::command]
pub async fn rename_tag(
    old_tag: String,
    new_tag: String,
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<usize, String> {
    if !is_valid_tag(&new_tag) {
        return Err(format!("\"{new_tag}\" isn't a valid tag name"));
    }
    rename_tag_at(&old_tag, &new_tag, &workspace, &db)
        .await
        .map_err(|e| e.to_string())
}

pub(super) async fn forget_note(path: &str, db: &DbPool) -> anyhow::Result<()> {
    db::notes::remove_note(db, path).await?;
    db::notes::remove_from_fts(db, path).await?;
    db::notes::set_tags(db, path, &[]).await?;
    db::notes::set_links(db, path, &[]).await?;
    db::properties::remove_properties(db, path).await?;
    db::courses::remove_lecture(db, path).await?;
    db::courses::remove_concept(db, path).await?;
    db::study::remove_item(db, path).await?;
    db::notes::set_code_links(db, path, &[]).await?;
    db::notes::set_tasks(db, path, &[]).await?;
    db::notes::set_cards(db, path, &[]).await?;
    Ok(())
}

#[tauri::command]
pub async fn create_note(
    workspace: String,
    folder: String,
    title: String,
    db: State<'_, DbPool>,
) -> Result<NoteMetadata, String> {
    let path = create_note_file(&folder, &title)
        .await
        .map_err(|e| e.to_string())?;
    let body = format!("# {}\n", title);

    let meta = NoteMetadata {
        id: Uuid::new_v4().to_string(),
        title: title.clone(),
        path: path.to_string_lossy().into_owned(),
        workspace,
        updated_at: now_ms(),
    };
    index_note_at(&meta.path, &meta.workspace, &body, &db)
        .await
        .map_err(|e| e.to_string())?;

    Ok(meta)
}

const SEARCH_PAGE_SIZE: i64 = 20;

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn search_notes(
    workspace: String,
    query: String,
    folder: Option<String>,
    tag: Option<String>,
    block_type: Option<String>,
    task: Option<String>,
    all_workspaces: bool,
    sort: Option<SearchSort>,
    offset: Option<i64>,
    db: State<'_, DbPool>,
) -> Result<SearchPage, String> {
    let fts_query = db::fts_query::build_fts_query(&query);

    // A bare `folder:` or `tag:` with no free text is a real, useful search
    // ("everything in this folder") — only truly empty input short-circuits.
    if fts_query.is_none()
        && folder.is_none()
        && tag.is_none()
        && block_type.is_none()
        && task.is_none()
    {
        return Ok(SearchPage {
            results: vec![],
            total: 0,
        });
    }

    let scope = if all_workspaces {
        None
    } else {
        Some(workspace.as_str())
    };
    let paging = SearchPaging {
        sort: sort.unwrap_or_default(),
        limit: SEARCH_PAGE_SIZE,
        offset: offset.unwrap_or(0).max(0),
    };
    let results = db::notes::search_notes(
        &db,
        scope,
        fts_query.as_deref(),
        folder.as_deref(),
        tag.as_deref(),
        block_type.as_deref(),
        task.as_deref(),
        paging,
    )
    .await
    .map_err(|e| e.to_string())?;
    let total = db::notes::count_search_notes(
        &db,
        scope,
        fts_query.as_deref(),
        folder.as_deref(),
        tag.as_deref(),
        block_type.as_deref(),
        task.as_deref(),
    )
    .await
    .map_err(|e| e.to_string())?;
    Ok(SearchPage { results, total })
}

#[tauri::command]
pub async fn list_tags(workspace: String, db: State<'_, DbPool>) -> Result<Vec<String>, String> {
    db::notes::list_tags(&db, &workspace)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn notes_with_tag(
    workspace: String,
    tag: String,
    db: State<'_, DbPool>,
) -> Result<Vec<NoteMetadata>, String> {
    db::notes::notes_with_tag(&db, &workspace, &tag)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn list_open_tasks(
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<Vec<OpenTask>, String> {
    db::notes::open_tasks(&db, &workspace)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn toggle_task(
    path: String,
    position: i64,
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<(), String> {
    toggle_task_at(&path, position, &workspace, &db)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn grade_card<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    position: i64,
    grade: sm2::Grade,
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<(), String> {
    let device = super::course::device_id(&app).await?;
    grade_card_at(&path, position, grade, &workspace, &db, Some(&device))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_card_schedule(path: String, position: i64) -> Result<Option<String>, String> {
    get_card_schedule_at(&path, position)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn restore_card_schedule(
    path: String,
    position: i64,
    previous: Option<String>,
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<(), String> {
    restore_card_schedule_at(&path, position, previous.as_deref(), &workspace, &db)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn grade_mc_card<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    position: i64,
    picked: Vec<usize>,
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<McGradeResult, String> {
    let device = super::course::device_id(&app).await?;
    grade_mc_card_at(&path, position, &picked, &workspace, &db, Some(&device))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_card_suspended(
    path: String,
    position: i64,
    suspended: bool,
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<(), String> {
    set_card_suspended_at(&path, position, suspended, &workspace, &db)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn list_due_cards(
    workspace: String,
    all_workspaces: bool,
    db: State<'_, DbPool>,
) -> Result<Vec<DueCard>, String> {
    db::notes::due_cards(
        &db,
        if all_workspaces {
            None
        } else {
            Some(&workspace)
        },
        &sm2::today(),
    )
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn list_all_cards(
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<Vec<CardSummary>, String> {
    db::notes::list_all_cards(&db, &workspace)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn list_cram_cards(
    workspace: String,
    streak: i64,
    struggling: bool,
    db: State<'_, DbPool>,
) -> Result<Vec<DueCard>, String> {
    db::notes::list_cards_by_category(&db, &workspace, streak, struggling)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn list_tag_cards(
    workspace: String,
    tags: Vec<String>,
    db: State<'_, DbPool>,
) -> Result<Vec<DueCard>, String> {
    db::notes::list_cards_by_tags(&db, &workspace, &tags)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn backlinks_for(
    workspace: String,
    path: String,
    db: State<'_, DbPool>,
) -> Result<Vec<NoteMetadata>, String> {
    db::notes::backlinks_for(&db, &workspace, &path)
        .await
        .map_err(|e| e.to_string())
}

/// `db::notes::backlinks_for` alone only has each linking note's metadata,
/// not where in it the link sits, so this reads each note's own file to
/// find that line. A file that fails to read (deleted since the last scan)
/// still contributes its note with `snippet: None`, rather than dropping
/// the whole entry or failing the request — the same "prefer a miss" call
/// as everywhere else that resolves note-derived content against disk.
async fn workspace_refs(pool: &DbPool, workspace: &str) -> anyhow::Result<Vec<(String, String)>> {
    Ok(db::notes::list_by_workspace(pool, workspace)
        .await?
        .into_iter()
        .map(|n| (n.path, n.title))
        .collect())
}

async fn backlinks_with_context(
    pool: &DbPool,
    workspace: &str,
    path: &str,
) -> anyhow::Result<Vec<BacklinkEntry>> {
    let notes = db::notes::backlinks_for(pool, workspace, path).await?;
    let refs = workspace_refs(pool, workspace).await?;
    let mut entries = Vec::with_capacity(notes.len());
    for note in notes {
        let snippet = tokio::fs::read_to_string(&note.path)
            .await
            .ok()
            .and_then(|content| {
                extract_backlink_snippet(&content, |t| resolve(t, &refs).as_deref() == Some(path))
            });
        entries.push(BacklinkEntry { note, snippet });
    }
    Ok(entries)
}

#[tauri::command]
pub async fn backlinks_for_with_context(
    workspace: String,
    path: String,
    db: State<'_, DbPool>,
) -> Result<Vec<BacklinkEntry>, String> {
    backlinks_with_context(&db, &workspace, &path)
        .await
        .map_err(|e| e.to_string())
}

/// CLI entry: the caller only has a title (or `Folder/Title`), so resolve it
/// to the note it names first. An unknown target has no backlinks.
pub async fn backlinks_for_target_with_context(
    workspace: String,
    target: String,
    db: State<'_, DbPool>,
) -> Result<Vec<BacklinkEntry>, String> {
    let Some(path) = db::notes::resolve_link(&db, &workspace, &target)
        .await
        .map_err(|e| e.to_string())?
    else {
        return Ok(Vec::new());
    };
    backlinks_with_context(&db, &workspace, &path)
        .await
        .map_err(|e| e.to_string())
}

/// Mirrors `backlinks_with_context`, for code links: which notes reference
/// `target`, and the line each references it on (issue #37).
async fn code_backlinks_with_context(
    pool: &DbPool,
    workspace: &str,
    target: &str,
) -> anyhow::Result<Vec<BacklinkEntry>> {
    let notes = db::notes::code_backlinks_for(pool, workspace, target).await?;
    let mut entries = Vec::with_capacity(notes.len());
    for note in notes {
        let snippet = tokio::fs::read_to_string(&note.path)
            .await
            .ok()
            .and_then(|content| extract_code_backlink_snippet(&content, target));
        entries.push(BacklinkEntry { note, snippet });
    }
    Ok(entries)
}

#[tauri::command]
pub async fn code_backlinks_for_with_context(
    workspace: String,
    target: String,
    db: State<'_, DbPool>,
) -> Result<Vec<BacklinkEntry>, String> {
    code_backlinks_with_context(&db, &workspace, &target)
        .await
        .map_err(|e| e.to_string())
}

/// Mirrors `backlinks_with_context`, for plain-text mentions of `title` that
/// carry no `[[...]]` link (issue #48) — same read-each-file-for-a-snippet
/// shape, `note_path` excludes the note asking about its own title.
async fn unlinked_mentions_with_context(
    pool: &DbPool,
    workspace: &str,
    title: &str,
    note_path: &str,
) -> anyhow::Result<Vec<BacklinkEntry>> {
    let notes = db::notes::unlinked_mentions_for(pool, workspace, title, note_path).await?;
    let mut entries = Vec::with_capacity(notes.len());
    for note in notes {
        let snippet = tokio::fs::read_to_string(&note.path)
            .await
            .ok()
            .and_then(|content| extract_unlinked_mention_snippet(&content, title));
        entries.push(BacklinkEntry { note, snippet });
    }
    Ok(entries)
}

#[tauri::command]
pub async fn unlinked_mentions_for_with_context(
    workspace: String,
    title: String,
    note_path: String,
    db: State<'_, DbPool>,
) -> Result<Vec<BacklinkEntry>, String> {
    unlinked_mentions_with_context(&db, &workspace, &title, &note_path)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn graph_links(
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<Vec<GraphLink>, String> {
    let rows = db::notes::all_links(&db, &workspace)
        .await
        .map_err(|e| e.to_string())?;
    Ok(rows
        .into_iter()
        .map(|(source_path, target_title)| GraphLink {
            source_path,
            target_title,
        })
        .collect())
}

#[tauri::command]
pub async fn graph_tags(workspace: String, db: State<'_, DbPool>) -> Result<Vec<GraphTag>, String> {
    let rows = db::notes::all_note_tags(&db, &workspace)
        .await
        .map_err(|e| e.to_string())?;
    Ok(rows
        .into_iter()
        .map(|(note_path, tag)| GraphTag { note_path, tag })
        .collect())
}

pub(super) fn safe_stem(title: &str) -> String {
    let safe_name: String = title
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == ' ' {
                c
            } else {
                '-'
            }
        })
        .collect();
    safe_name.trim().to_string()
}

// Rewrites a title heading, indexes and moves sidecars: all wrong for a `.canvas`
// or any other non-note file, which shares the workspace but is not Markdown.
pub(super) fn ensure_markdown(path: &str) -> anyhow::Result<()> {
    if Path::new(path).extension().and_then(|e| e.to_str()) != Some("md") {
        anyhow::bail!("not a note: {path}");
    }
    Ok(())
}

pub(super) fn note_filename(title: &str) -> String {
    format!("{}.md", safe_stem(title))
}

const EMPTY_CANVAS: &str = "{
  \"nodes\": [],
  \"edges\": [],
  \"lastPass\": 0
}
";

#[tauri::command]
pub async fn create_canvas(
    workspace: String,
    folder: String,
    name: String,
) -> Result<String, String> {
    require_within_workspace(&workspace, &folder)?;
    let stem = safe_stem(&name);
    if stem.is_empty() {
        return Err("a canvas needs a name".to_string());
    }
    let path = Path::new(&folder).join(format!("{stem}.canvas"));
    if tokio::fs::try_exists(&path)
        .await
        .map_err(|e| e.to_string())?
    {
        return Err(format!("a canvas named \"{stem}\" already exists here"));
    }
    write_atomic(&path, EMPTY_CANVAS)
        .await
        .map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn rename_canvas(
    workspace: String,
    path: String,
    new_name: String,
) -> Result<String, String> {
    require_within_workspace(&workspace, &path)?;
    let old = Path::new(&path);
    let extension = match old.extension().and_then(|e| e.to_str()) {
        Some(ext @ ("canvas" | "base")) => ext,
        _ => return Err(format!("not a canvas: {path}")),
    };
    let stem = safe_stem(&new_name);
    if stem.is_empty() {
        return Err("a canvas needs a name".to_string());
    }
    let parent = old
        .parent()
        .ok_or_else(|| format!("path has no parent directory: {path}"))?;
    let new = parent.join(format!("{stem}.{extension}"));
    if tokio::fs::try_exists(&new)
        .await
        .map_err(|e| e.to_string())?
    {
        return Err(format!("a canvas named \"{stem}\" already exists here"));
    }
    tokio::fs::rename(old, &new)
        .await
        .map_err(|e| e.to_string())?;
    Ok(new.to_string_lossy().into_owned())
}

// Filenames are derived from titles, so two different notes can want the same
// one. Creating over an existing file would silently destroy it, so refuse and
// let the caller report the collision.
async fn create_note_file(folder: &str, title: &str) -> anyhow::Result<PathBuf> {
    create_note_file_with_content(folder, title, &format!("# {title}\n")).await
}

/// Rewrites a note into `## Task N` / `### Solution` pairs, on request.
///
/// Deliberately takes and returns Markdown rather than a note path: the caller
/// is the open editor, whose buffer may hold edits that have not reached disk
/// yet, and rewriting the file underneath it would fight the save path.
#[tauri::command]
pub fn split_into_tasks(markdown: String) -> String {
    crate::exercises::split_into_tasks(&markdown)
}

/// P6-3's required first template: P4-3's own Task/Solution layout, so the
/// feature ships with something usable in `templates/` rather than an empty
/// folder and a promise. `{{course}}`/`{{sheet}}` are literal find-and-replace
/// placeholders — no substitution engine beyond that, per the DoD.
const EXERCISE_SHEET_TEMPLATE: &str = "# {{course}} — {{sheet}}\n\n## Task 1\n\n### Solution\n\n\n## Task 2\n\n### Solution\n\n\n## Task 3\n\n### Solution\n";

const DEFAULT_TEMPLATES: [(&str, &str); 1] = [("Exercise Sheet", EXERCISE_SHEET_TEMPLATE)];

fn template_metadata(name: &str, path: &Path) -> crate::models::TemplateMetadata {
    crate::models::TemplateMetadata {
        name: name.to_string(),
        path: path.to_string_lossy().into_owned(),
    }
}

/// Lists the `.md` files directly under `templates/`, flat — no recursion,
/// no logic. A missing folder is an empty list, not an error: nothing has
/// asked for the folder to exist yet.
async fn list_templates_at(
    workspace: &str,
) -> anyhow::Result<Vec<crate::models::TemplateMetadata>> {
    let dir = Path::new(workspace).join(TEMPLATES_DIR);
    let mut entries = match tokio::fs::read_dir(&dir).await {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.into()),
    };

    let mut templates = Vec::new();
    while let Some(entry) = entries.next_entry().await? {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let name = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Untitled")
            .to_string();
        templates.push(template_metadata(&name, &path));
    }
    templates.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(templates)
}

/// Seeds `templates/` with whichever starter templates aren't already there.
/// Never overwrites — same "top up, don't replace" rule as
/// `scaffold_project_notes_at` — and runs only when the empty-state button
/// asks for it, never on workspace open.
async fn seed_default_templates_at(
    workspace: &str,
) -> anyhow::Result<Vec<crate::models::TemplateMetadata>> {
    let dir = Path::new(workspace).join(TEMPLATES_DIR);
    tokio::fs::create_dir_all(&dir).await?;

    let mut created = Vec::new();
    for (name, content) in DEFAULT_TEMPLATES {
        let path = dir.join(note_filename(name));
        if tokio::fs::try_exists(&path).await? {
            continue;
        }
        write_atomic(&path, content).await?;
        created.push(template_metadata(name, &path));
    }
    Ok(created)
}

// Same collision rule as `create_note_file`: refuse rather than silently
// destroy an existing note. The only difference is the body comes from the
// caller (a filled-in template) instead of a synthesized `# {title}` heading.
pub(super) async fn create_note_file_with_content(
    folder: &str,
    title: &str,
    content: &str,
) -> anyhow::Result<PathBuf> {
    let filename = note_filename(title);
    let path = Path::new(folder).join(&filename);
    if tokio::fs::try_exists(&path).await? {
        anyhow::bail!("a note named \"{filename}\" already exists here");
    }
    write_atomic(&path, content).await?;
    Ok(path)
}

#[tauri::command]
pub async fn list_templates(
    workspace: String,
) -> Result<Vec<crate::models::TemplateMetadata>, String> {
    list_templates_at(&workspace)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn read_template(workspace: String, path: String) -> Result<String, String> {
    require_within_workspace(&workspace, &path)?;
    tokio::fs::read_to_string(&path)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn seed_default_templates(
    workspace: String,
) -> Result<Vec<crate::models::TemplateMetadata>, String> {
    seed_default_templates_at(&workspace)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn create_note_from_template(
    workspace: String,
    folder: String,
    title: String,
    content: String,
    db: State<'_, DbPool>,
) -> Result<NoteMetadata, String> {
    let path = create_note_file_with_content(&folder, &title, &content)
        .await
        .map_err(|e| e.to_string())?;

    let meta = NoteMetadata {
        id: Uuid::new_v4().to_string(),
        title: title.clone(),
        path: path.to_string_lossy().into_owned(),
        workspace,
        updated_at: now_ms(),
    };
    index_note_at(&meta.path, &meta.workspace, &content, &db)
        .await
        .map_err(|e| e.to_string())?;

    Ok(meta)
}

fn sheet_title(base: &str, folder: Option<&str>, tag: Option<&str>) -> String {
    match (folder, tag) {
        (None, None) => base.to_string(),
        (Some(f), None) => format!("{base} - {f}"),
        (None, Some(t)) => format!("{base} - {t}"),
        (Some(f), Some(t)) => format!("{base} - {f} - {t}"),
    }
}

/// Groups consecutively by (note, heading) — the input is already in scope
/// order, so a run of entries sharing a note or heading is always contiguous
/// — and emits a `{note_level} Note Title` / `{heading_level} Heading` pair
/// only when either changes, rather than once per entry. Shared by both the
/// formula list and the #35 callout list, one level of heading deeper for
/// the latter since it nests under its own "Definitions & Theorems" section.
fn render_grouped_entries(
    out: &mut String,
    entries: &[(String, Option<String>, String)],
    note_level: &str,
    heading_level: &str,
) {
    let mut last_note: Option<String> = None;
    let mut last_heading: Option<Option<String>> = None;

    for (note_title, heading, body) in entries {
        if last_note.as_deref() != Some(note_title.as_str()) {
            out.push_str(&format!("\n{note_level} {note_title}\n"));
            last_note = Some(note_title.clone());
            last_heading = None;
        }
        if last_heading.as_ref() != Some(heading) {
            if let Some(h) = heading {
                out.push_str(&format!("\n{heading_level} {h}\n"));
            }
            last_heading = Some(heading.clone());
        }
        out.push_str(&format!("\n{body}\n"));
    }
}

/// Reconstructs a callout's `> [!TYPE NUM] Title` / `> body` markdown —
/// the same shape `Callout.tsx`'s serializer writes — from an
/// `ExtractedCallout`, so #35's formula-sheet entries can drop straight in
/// as a formatted block, the same way a formula entry is `$\n{latex}\n$`.
pub(crate) fn render_callout_block(callout: &ExtractedCallout) -> String {
    let marker = match &callout.number {
        Some(n) if !n.is_empty() => format!("{} {}", callout.kind, n),
        _ => callout.kind.clone(),
    };
    let mut out = match &callout.title {
        Some(t) => format!("> [!{marker}] {t}\n"),
        None => format!("> [!{marker}]\n"),
    };
    for line in callout.body.lines() {
        if line.is_empty() {
            out.push('>');
        } else {
            out.push_str("> ");
            out.push_str(line);
        }
        out.push('\n');
    }
    out.trim_end().to_string()
}

pub(crate) fn render_formula_sheet(
    title: &str,
    formulas: &[(String, Option<String>, String)],
    callouts: &[(String, Option<String>, String)],
) -> String {
    let mut out = format!("# {title}\n");
    let formula_bodies: Vec<_> = formulas
        .iter()
        .map(|(note, heading, latex)| (note.clone(), heading.clone(), format!("$\n{latex}\n$")))
        .collect();
    render_grouped_entries(&mut out, &formula_bodies, "##", "###");

    if !callouts.is_empty() {
        out.push_str("\n## Definitions & Theorems\n");
        render_grouped_entries(&mut out, callouts, "###", "####");
    }
    out
}

/// P9-2: every block-math formula across a scope, deduplicated and written
/// to a new plain note. Scope resolution and per-note extraction are already
/// tested in isolation (`db::notes::notes_in_scope`, `extract_formulas`) —
/// this is the part that's new: reading each scoped note's *current* file
/// content (not whatever's indexed, which can lag a still-open buffer),
/// deduping scope-wide by trimmed latex (first occurrence wins, so the sheet
/// stays stable across regenerations as long as the source notes don't
/// change), and handing the result to the same collision-refusing write path
/// every other generated note goes through.
async fn generate_formula_sheet_at(
    workspace: &str,
    folder: Option<&str>,
    tag: Option<&str>,
    db: &DbPool,
) -> anyhow::Result<NoteMetadata> {
    let scoped = db::notes::notes_in_scope(db, workspace, folder, tag).await?;

    let mut seen = HashSet::new();
    let mut entries = Vec::new();
    let mut seen_callouts = HashSet::new();
    let mut callout_entries = Vec::new();
    for note in &scoped {
        // Same posture as `reindex_from_disk`: an indexed path whose file is
        // gone (deleted outside the app, or an index that's drifted) is a
        // note with nothing left to contribute, not a reason to fail the
        // whole sheet.
        let Ok(content) = tokio::fs::read_to_string(&note.path).await else {
            continue;
        };
        for formula in extract_formulas(&content) {
            if seen.insert(formula.latex.clone()) {
                entries.push((note.title.clone(), formula.heading, formula.latex));
            }
        }
        for callout in extract_callouts(&content) {
            let block = render_callout_block(&callout);
            if seen_callouts.insert(block.clone()) {
                callout_entries.push((note.title.clone(), callout.heading, block));
            }
        }
    }

    let title = sheet_title("Formula Sheet", folder, tag);
    let body = render_formula_sheet(&title, &entries, &callout_entries);
    write_generated_note(workspace, title, &body, db).await
}

pub(super) async fn write_generated_note(
    workspace: &str,
    title: String,
    body: &str,
    db: &DbPool,
) -> anyhow::Result<NoteMetadata> {
    let path = create_note_file_with_content(workspace, &title, body).await?;

    let meta = NoteMetadata {
        id: Uuid::new_v4().to_string(),
        title,
        path: path.to_string_lossy().into_owned(),
        workspace: workspace.to_string(),
        updated_at: now_ms(),
    };
    index_note_at(&meta.path, &meta.workspace, body, db).await?;
    Ok(meta)
}

/// Every `### Solution` body across a scope, grouped by note and Task heading
/// into a new plain note — the exam-review sibling of the formula sheet.
async fn generate_solutions_sheet_at(
    workspace: &str,
    folder: Option<&str>,
    tag: Option<&str>,
    db: &DbPool,
) -> anyhow::Result<NoteMetadata> {
    let scoped = db::notes::notes_in_scope(db, workspace, folder, tag).await?;

    let mut entries = Vec::new();
    for note in &scoped {
        let Ok(content) = tokio::fs::read_to_string(&note.path).await else {
            continue;
        };
        for (task, solution) in extract_solutions(&content) {
            entries.push((note.title.clone(), task, solution));
        }
    }

    let title = sheet_title("Solutions", folder, tag);
    let mut body = format!(
        "# {title}
"
    );
    render_grouped_entries(&mut body, &entries, "##", "###");
    write_generated_note(workspace, title, &body, db).await
}

#[tauri::command]
pub async fn generate_formula_sheet(
    workspace: String,
    folder: Option<String>,
    tag: Option<String>,
    db: State<'_, DbPool>,
) -> Result<NoteMetadata, String> {
    generate_formula_sheet_at(&workspace, folder.as_deref(), tag.as_deref(), &db)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn generate_solutions_sheet(
    workspace: String,
    folder: Option<String>,
    tag: Option<String>,
    db: State<'_, DbPool>,
) -> Result<NoteMetadata, String> {
    generate_solutions_sheet_at(&workspace, folder.as_deref(), tag.as_deref(), &db)
        .await
        .map_err(|e| e.to_string())
}

pub(super) async fn create_folder_at(parent: &str, name: &str) -> anyhow::Result<String> {
    use std::path::Component;
    let mut components = std::path::Path::new(name).components();
    if !matches!(
        (components.next(), components.next()),
        (Some(Component::Normal(_)), None)
    ) {
        anyhow::bail!("invalid folder name: {name}");
    }
    let path = std::path::Path::new(parent).join(name);
    tokio::fs::create_dir(&path).await?;
    tokio::fs::write(path.join(FOLDER_MARKER), "").await?;
    Ok(path.to_string_lossy().into_owned())
}

async fn rename_folder_at(old_path: &str, new_path: &str, db: &DbPool) -> anyhow::Result<()> {
    // `fs::rename` overwrites an existing destination silently (on Windows,
    // Rust's implementation passes MOVEFILE_REPLACE_EXISTING) — checked
    // up front so a name collision fails loudly instead of destroying
    // whatever already lived at `new_path`.
    if tokio::fs::metadata(new_path).await.is_ok() {
        anyhow::bail!("a file or folder already exists at {new_path}");
    }
    tokio::fs::rename(old_path, new_path).await?;
    let old_prefix = format!("{}{}", old_path, std::path::MAIN_SEPARATOR);
    let new_prefix = format!("{}{}", new_path, std::path::MAIN_SEPARATOR);
    db::notes::rename_path_prefix(db, &old_prefix, &new_prefix).await?;
    Ok(())
}

async fn move_note_at(path: &str, dest_folder: &str, db: &DbPool) -> anyhow::Result<String> {
    ensure_markdown(path)?;
    let file_name = std::path::Path::new(path)
        .file_name()
        .ok_or_else(|| anyhow::anyhow!("note path has no file name: {path}"))?
        .to_os_string();
    let new_path = std::path::Path::new(dest_folder).join(&file_name);
    if new_path == std::path::Path::new(path) {
        return Ok(path.to_string());
    }
    // Same silent-overwrite hazard as `rename_folder_at`: a same-named note
    // already at the destination must block the move, not lose its content.
    if tokio::fs::metadata(&new_path).await.is_ok() {
        anyhow::bail!("a note already exists at {}", new_path.display());
    }
    tokio::fs::rename(path, &new_path).await?;

    let new_path_str = new_path.to_string_lossy().into_owned();
    // A note dragged into another folder must carry every sidecar with it —
    // a note whose ink, PDF pages, images or diagrams didn't travel with it
    // is a broken note (see the storage boundary contract in CLAUDE.md).
    for suffix in ["ink", "pdf", "diagrams", "assets", "versions"] {
        let old_dir = super::sidecar_dir_for(path, suffix);
        if tokio::fs::metadata(&old_dir).await.is_ok() {
            let new_dir = super::sidecar_dir_for(&new_path_str, suffix);
            tokio::fs::rename(&old_dir, &new_dir).await?;
        }
    }

    db::notes::update_path(db, path, &new_path_str).await?;
    Ok(new_path_str)
}

#[tauri::command]
pub async fn create_folder(parent: String, name: String) -> Result<String, String> {
    create_folder_at(&parent, &name)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn rename_folder(
    old_path: String,
    new_path: String,
    db: State<'_, DbPool>,
) -> Result<(), String> {
    rename_folder_at(&old_path, &new_path, &db)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn move_note(
    path: String,
    dest_folder: String,
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<String, String> {
    require_within_workspace(&workspace, &path)?;
    require_within_workspace(&workspace, &dest_folder)?;
    move_note_at(&path, &dest_folder, &db)
        .await
        .map_err(|e| e.to_string())
}

// "Name copy", then "Name copy 2", … — the first title whose filename is free
// in `folder`. The suffix also keeps the copy's title distinct from the
// original's, so wiki-links to the original don't become ambiguous.
async fn free_copy_title(folder: &Path, title: &str) -> anyhow::Result<String> {
    let mut n = 1;
    loop {
        let candidate = if n == 1 {
            format!("{title} copy")
        } else {
            format!("{title} copy {n}")
        };
        if !tokio::fs::try_exists(folder.join(note_filename(&candidate))).await? {
            return Ok(candidate);
        }
        n += 1;
    }
}

// Sidecars are copied before the note is written: the note appearing is the
// commit point, and a note whose ink or images are missing is broken, whereas
// an orphaned sidecar from a failed duplicate is harmless.
async fn duplicate_note_at(
    path: &str,
    workspace: &str,
    db: &DbPool,
) -> anyhow::Result<NoteMetadata> {
    ensure_markdown(path)?;
    let content = tokio::fs::read_to_string(path).await?;
    let folder = Path::new(path)
        .parent()
        .ok_or_else(|| anyhow::anyhow!("note path has no parent folder: {path}"))?;
    let new_title = free_copy_title(folder, &title_from_content(&content)).await?;
    let new_path = folder.join(note_filename(&new_title));
    let new_path_str = new_path.to_string_lossy().into_owned();

    for suffix in ["ink", "pdf", "diagrams", "assets", "versions"] {
        let old_dir = super::sidecar_dir_for(path, suffix);
        if tokio::fs::metadata(&old_dir).await.is_ok() {
            let new_dir = super::sidecar_dir_for(&new_path_str, suffix);
            tokio::task::spawn_blocking(move || {
                super::trash::copy_recursive(Path::new(&old_dir), Path::new(&new_dir))
            })
            .await??;
        }
    }

    let stem_of = |p: &str| {
        Path::new(p)
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned()
    };
    let new_content = rewrite_sidecar_links(
        &rewrite_title(&content, &new_title),
        &stem_of(path),
        &stem_of(&new_path_str),
    );
    write_atomic(&new_path, &new_content).await?;
    index_note_at(&new_path_str, workspace, &new_content, db).await?;

    Ok(NoteMetadata {
        id: Uuid::new_v4().to_string(),
        title: new_title,
        path: new_path_str,
        workspace: workspace.to_string(),
        updated_at: now_ms(),
    })
}

#[tauri::command]
pub async fn duplicate_note(
    path: String,
    workspace: String,
    db: State<'_, DbPool>,
) -> Result<NoteMetadata, String> {
    require_within_workspace(&workspace, &path)?;
    duplicate_note_at(&path, &workspace, &db)
        .await
        .map_err(|e| e.to_string())
}

// Hands a path to the OS, so it is held to the same standard as the editor
// launcher: absolute and inside the workspace as written, an existing file,
// and `.md` only — a workspace can arrive by Git or Syncthing, so "inside the
// workspace" alone must never be enough to launch an arbitrary file.
fn require_note_file(workspace: &str, path: &str) -> Result<(), String> {
    require_within_workspace(workspace, path)?;
    let p = Path::new(path);
    if p.extension().and_then(|e| e.to_str()) != Some("md") || !p.is_file() {
        return Err(format!("not a note: {path}"));
    }
    Ok(())
}

#[tauri::command]
pub fn reveal_note(workspace: String, path: String) -> Result<(), String> {
    require_note_file(&workspace, &path)?;
    tauri_plugin_opener::reveal_item_in_dir(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_note_externally(workspace: String, path: String) -> Result<(), String> {
    require_note_file(&workspace, &path)?;
    tauri_plugin_opener::open_path(&path, None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    #[tokio::test]
    async fn read_note_converts_a_bom_utf16_file_to_utf8_on_disk() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("Note.md");
        let text = "# Sequent\r\n\r\np \u{22A2} q \u{1D7D8}\r\n";
        for little_endian in [true, false] {
            let mut bytes = if little_endian {
                vec![0xFF, 0xFE]
            } else {
                vec![0xFE, 0xFF]
            };
            for unit in text.encode_utf16() {
                bytes.extend(if little_endian {
                    unit.to_le_bytes()
                } else {
                    unit.to_be_bytes()
                });
            }
            std::fs::write(&path, bytes).unwrap();

            assert_eq!(super::read_note(&path).await.unwrap(), text);
            assert_eq!(std::fs::read(&path).unwrap(), text.as_bytes());
        }
    }

    #[tokio::test]
    async fn read_note_leaves_utf8_alone_and_still_rejects_other_bytes() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("Note.md");
        std::fs::write(&path, "# Fine \u{22A2}").unwrap();
        assert_eq!(super::read_note(&path).await.unwrap(), "# Fine \u{22A2}");

        let broken = vec![0xFF, 0xFE, 0x23];
        std::fs::write(&path, &broken).unwrap();
        assert!(super::read_note(&path).await.is_err());
        assert_eq!(std::fs::read(&path).unwrap(), broken);
    }

    use super::*;
    use tempfile::tempdir;

    #[test]
    fn encode_uri_stem_matches_js_encode_uri() {
        assert_eq!(encode_uri_stem("v1.2 notes"), "v1.2%20notes");
        assert_eq!(encode_uri_stem("Lecture_7 (draft)"), "Lecture_7%20(draft)");
        assert_eq!(encode_uri_stem("C# intro"), "C#%20intro");
        assert_eq!(encode_uri_stem("Q&A it's"), "Q&A%20it's");
        assert_eq!(encode_uri_stem("a%b"), "a%25b");
        assert_eq!(encode_uri_stem("Ünï"), "%C3%9Cn%C3%AF");
    }

    #[test]
    fn rewrite_sidecar_links_handles_stems_encode_uri_leaves_raw() {
        let out = rewrite_sidecar_links(
            "![](v1.2%20notes.assets/a.png)\n",
            "v1.2 notes",
            "Renamed 3",
        );
        assert_eq!(out, "![](Renamed%203.assets/a.png)\n");
    }

    #[test]
    fn require_within_workspace_accepts_a_path_inside_the_workspace() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let note = tmp.path().join("Note.md").to_string_lossy().into_owned();
        let nested = tmp
            .path()
            .join("Folder")
            .join("Note.md")
            .to_string_lossy()
            .into_owned();

        assert!(require_within_workspace(&ws, &note).is_ok());
        assert!(require_within_workspace(&ws, &nested).is_ok());
    }

    // The classic string-prefix bug: a sibling directory whose name extends
    // the workspace's own name (".../ws-evil") starts with the string ".../ws"
    // but is not inside it.
    #[test]
    fn require_within_workspace_refuses_a_sibling_directory_with_a_shared_prefix() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().join("ws").to_string_lossy().into_owned();
        let sibling = tmp
            .path()
            .join("ws-evil")
            .join("secret.md")
            .to_string_lossy()
            .into_owned();

        assert!(require_within_workspace(&ws, &sibling).is_err());
    }

    #[test]
    fn require_within_workspace_refuses_a_path_that_escapes_via_parent_dir() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let escaped = tmp
            .path()
            .join("..")
            .join("secret.md")
            .to_string_lossy()
            .into_owned();
        let escaped_nested = tmp
            .path()
            .join("Folder")
            .join("..")
            .join("..")
            .join("secret.md")
            .to_string_lossy()
            .into_owned();

        assert!(require_within_workspace(&ws, &escaped).is_err());
        assert!(require_within_workspace(&ws, &escaped_nested).is_err());
    }

    #[test]
    fn require_within_workspace_refuses_a_relative_path() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        assert!(require_within_workspace(&ws, "Note.md").is_err());
    }

    #[test]
    fn require_within_workspace_refuses_an_unrelated_absolute_path() {
        let ws = tempdir().unwrap();
        let other = tempdir().unwrap();
        let unrelated = other
            .path()
            .join("secret.md")
            .to_string_lossy()
            .into_owned();

        assert!(require_within_workspace(&ws.path().to_string_lossy(), &unrelated).is_err());
    }

    // P7-3a. Opening a code repo as a workspace already worked; the scan just
    // drowned in node_modules and target before reaching docs/.
    #[test]
    fn test_build_and_dependency_dirs_are_not_scanned() {
        for name in ["node_modules", "target", "dist", "build"] {
            assert!(is_excluded_dir(name), "{name} should be skipped");
        }
    }

    // Sidecars hold a note's own ink, PDF pages, images and diagrams.
    // Listing them in the tree offers a folder to file notes into that
    // nothing should.
    #[test]
    fn test_sidecar_dirs_are_not_scanned() {
        for name in [
            "Lecture 7.ink",
            "Lecture 7.pdf",
            "Lecture 7.assets",
            "Lecture 7.diagrams",
        ] {
            assert!(is_excluded_dir(name), "{name} should be skipped");
        }
    }

    #[test]
    fn test_dotfiles_are_still_skipped_and_ordinary_folders_are_not() {
        assert!(is_excluded_dir(".git"));
        assert!(!is_excluded_dir("Analysis 2"));
        // Only an exact match: a course folder named after a build directory
        // is a stretch, but "Distributed Systems" abbreviated is not.
        assert!(!is_excluded_dir("distributed"));
        assert!(!is_excluded_dir("building-compilers"));
    }

    const FRONTMATTER: &str = "---\ntitle: Foo\ntags: [a, b]\naliases:\n  - Bar\n---\n";

    #[test]
    fn test_split_frontmatter_separates_the_block_verbatim() {
        let content = format!("{FRONTMATTER}# Real Title\n");
        assert_eq!(split_frontmatter(&content), (FRONTMATTER, "# Real Title\n"));
    }

    #[test]
    fn test_split_frontmatter_empty_block() {
        assert_eq!(split_frontmatter("---\n---\nbody"), ("---\n---\n", "body"));
    }

    #[test]
    fn test_split_frontmatter_ignores_dashes_inside_a_value() {
        let content = "---\nnote: a --- b\n---\nbody";
        assert_eq!(
            split_frontmatter(content),
            ("---\nnote: a --- b\n---\n", "body")
        );
    }

    #[test]
    fn test_split_frontmatter_none_without_a_leading_block() {
        assert_eq!(
            split_frontmatter("# Title\n---\nx\n---\n"),
            ("", "# Title\n---\nx\n---\n")
        );
        assert_eq!(
            split_frontmatter("---\nnever closed\n"),
            ("", "---\nnever closed\n")
        );
        assert_eq!(split_frontmatter(""), ("", ""));
    }

    #[test]
    fn test_split_frontmatter_keeps_crlf_endings() {
        let content = "---\r\ntitle: Foo\r\n---\r\nbody";
        assert_eq!(
            split_frontmatter(content),
            ("---\r\ntitle: Foo\r\n---\r\n", "body")
        );
    }

    #[test]
    fn test_split_frontmatter_block_may_end_the_file() {
        assert_eq!(split_frontmatter("---\na: 1\n---"), ("---\na: 1\n---", ""));
    }

    #[test]
    fn test_frontmatter_is_ignored_by_title_tags_and_links() {
        let content = "---\ntitle: Foo\ntags: [a]\n# comment\nrelated: \"[[Hidden]] #hidden\"\n---\n# Real Title\nBody #real [[Shown]]\n";
        assert_eq!(title_from_content(content), "Real Title");
        assert_eq!(extract_tags(content), vec!["real"]);
        assert_eq!(extract_links(content), vec!["Shown"]);
    }

    #[test]
    fn test_rewrite_title_leaves_frontmatter_alone() {
        let content = format!("{FRONTMATTER}# Old\nbody\n");
        assert_eq!(
            rewrite_title(&content, "New"),
            format!("{FRONTMATTER}# New\nbody\n")
        );
        let no_heading = format!("{FRONTMATTER}just text");
        assert_eq!(
            rewrite_title(&no_heading, "New"),
            format!("{FRONTMATTER}# New\n\njust text")
        );
    }

    #[test]
    fn test_title_from_content_heading() {
        assert_eq!(
            title_from_content("# Hello World\nsome text"),
            "Hello World"
        );
    }

    #[test]
    fn test_title_from_content_no_heading() {
        assert_eq!(title_from_content("just text"), "just text");
    }

    #[test]
    fn test_title_from_content_empty() {
        assert_eq!(title_from_content(""), "Untitled");
    }

    #[test]
    fn test_title_from_content_bare_hash_heading_falls_back_to_next_line() {
        assert_eq!(title_from_content("#\nbody text"), "body text");
    }

    #[test]
    fn test_title_from_content_only_bare_hash() {
        assert_eq!(title_from_content("#\n\n"), "Untitled");
    }

    #[test]
    fn test_title_from_content_leading_blank_lines() {
        assert_eq!(title_from_content("\n\n# Deep\n"), "Deep");
    }

    #[test]
    fn test_title_from_content_skips_blockquote_intro_for_later_heading() {
        let content = "> **A Markdown-first note-taking application designed specifically for computer science students. It provides the best environment for writing mathematical and programming notes while integrating naturally with existing development workflows rather than replacing the IDE.**\n\n---\n\n## What the app should do\n\n### Best-in-class Markdown editing\n";
        assert_eq!(title_from_content(content), "What the app should do");
    }

    #[test]
    fn test_title_from_content_truncates_long_non_heading_line() {
        let long_line = "a".repeat(120);
        let expected: String = "a".repeat(60);
        assert_eq!(title_from_content(&long_line), format!("{expected}…"));
    }

    #[test]
    fn test_extract_tags_finds_inline_hashtags() {
        let tags = extract_tags("Notes on #recursion and #dynamic-programming today.");
        assert_eq!(tags, vec!["recursion", "dynamic-programming"]);
    }

    #[test]
    fn test_extract_tags_ignores_atx_headings() {
        let tags = extract_tags("# Heading One\n## Heading Two\nSome #realtag here.");
        assert_eq!(tags, vec!["realtag"]);
    }

    #[test]
    fn test_extract_tags_ignores_fenced_code() {
        let content = "See #important below.\n```c\n#include <stdio.h>\n#define MAX 10\n```\nDone.";
        let tags = extract_tags(content);
        assert_eq!(tags, vec!["important"]);
    }

    #[test]
    fn test_extract_tags_ignores_inline_code() {
        let tags = extract_tags("Use `#define` for macros, but #cpreprocessor is a real tag.");
        assert_eq!(tags, vec!["cpreprocessor"]);
    }

    #[test]
    fn test_extract_tags_deduplicates_case_insensitively() {
        let tags = extract_tags("#CS101 material. Revisit #cs101 before the exam. #cs101");
        assert_eq!(tags, vec!["CS101"]);
    }

    #[test]
    fn test_extract_tags_ignores_hash_mid_word() {
        let tags = extract_tags("issue#42 is not a tag, but #issue42 is.");
        assert_eq!(tags, vec!["issue42"]);
    }

    #[test]
    fn test_extract_tags_empty_content() {
        assert!(extract_tags("").is_empty());
    }

    #[test]
    fn test_extract_links_finds_wiki_links() {
        let links = extract_links("See [[Big O Notation]] and [[Sorting Algorithms]].");
        assert_eq!(links, vec!["Big O Notation", "Sorting Algorithms"]);
    }

    #[test]
    fn test_extract_links_deduplicates_case_insensitively() {
        let links = extract_links("[[Big O Notation]] again: [[big o notation]]");
        assert_eq!(links, vec!["Big O Notation"]);
    }

    #[test]
    fn test_extract_links_strips_heading_and_label() {
        let links = extract_links(
            "[[Recurrences#Master theorem|the theorem]] [[Sorting|sorts]] [[Graphs#BFS]]",
        );
        assert_eq!(links, vec!["Recurrences", "Sorting", "Graphs"]);
    }

    #[test]
    fn test_extract_links_counts_embeds() {
        let links = extract_links("![[Sorting]] and ![[Graphs#BFS]]");
        assert_eq!(links, vec!["Sorting", "Graphs"]);
    }

    #[test]
    fn test_rewrite_links_keeps_embed_bang() {
        let out = rewrite_links("![[Old]] ![[old#Part]]", "Old", "New").unwrap();
        assert_eq!(out, "![[New]] ![[New#Part]]");
    }

    #[test]
    fn test_extract_backlink_snippet_finds_embed_line() {
        let snippet = extract_backlink_snippet("intro\n![[Sorting]]\n", |t| t == "Sorting");
        assert_eq!(snippet, Some("![[Sorting]]".to_string()));
    }

    #[test]
    fn test_extract_links_dedupes_across_forms() {
        let links = extract_links("[[Sorting]] [[sorting#Quick|q]]");
        assert_eq!(links, vec!["Sorting"]);
    }

    #[test]
    fn test_rewrite_links_keeps_heading_and_label() {
        let out = rewrite_links(
            "[[Old]] [[old#Part|shown]] [[ Old |x]] [[Older]]",
            "Old",
            "New",
        )
        .unwrap();
        assert_eq!(out, "[[New]] [[New#Part|shown]] [[New|x]] [[Older]]");
    }

    #[test]
    fn test_extract_links_empty_content() {
        assert!(extract_links("").is_empty());
    }

    #[test]
    fn test_extract_code_link_targets_finds_a_path_with_a_line() {
        let targets = extract_code_link_targets("See src/main.cpp:58 for the fix.");
        assert_eq!(targets, vec!["src/main.cpp"]);
    }

    #[test]
    fn test_extract_code_link_targets_deduplicates_exact_matches() {
        let targets = extract_code_link_targets("src/main.rs:1 again: src/main.rs:99");
        assert_eq!(targets, vec!["src/main.rs"]);
    }

    #[test]
    fn test_extract_code_link_targets_ignores_bare_prose() {
        assert!(extract_code_link_targets("Analysis 2: a 10:30 timestamp, README.").is_empty());
    }

    #[test]
    fn test_extract_code_link_targets_empty_content() {
        assert!(extract_code_link_targets("").is_empty());
    }

    #[test]
    fn test_extract_code_links_parses_lines_and_ranges() {
        let links = extract_code_links(
            "See src/main.cpp:58 and path/to/file.rs#L20-L30 and bare/path.ts here.",
        );
        assert_eq!(
            links,
            vec![
                ("src/main.cpp".to_string(), Some(58)),
                ("path/to/file.rs".to_string(), Some(20)),
                ("bare/path.ts".to_string(), None),
            ]
        );
    }

    #[tokio::test]
    async fn test_get_line_fingerprint_reads_and_trims_target_line() {
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("main.rs");
        tokio::fs::write(&file, "line 1\n  fn main() {}  \nline 3\n")
            .await
            .unwrap();

        assert_eq!(get_line_fingerprint(&file, 0).await, None);
        assert_eq!(
            get_line_fingerprint(&file, 1).await,
            Some("line 1".to_string())
        );
        assert_eq!(
            get_line_fingerprint(&file, 2).await,
            Some("fn main() {}".to_string())
        );
        assert_eq!(
            get_line_fingerprint(&file, 3).await,
            Some("line 3".to_string())
        );
        assert_eq!(get_line_fingerprint(&file, 4).await, None);
    }

    #[tokio::test]
    async fn test_extract_code_links_with_fingerprints_captures_existing_target_lines() {
        let tmp = tempfile::tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().to_string();
        let src_dir = tmp.path().join("src");
        tokio::fs::create_dir_all(&src_dir).await.unwrap();
        tokio::fs::write(src_dir.join("main.rs"), "line 1\n  fn bfs() {}  \n")
            .await
            .unwrap();

        let entries = extract_code_links_with_fingerprints(
            "Look at src/main.rs:2 and src/missing.rs:10 and src/main.rs (no line)",
            &ws,
        )
        .await;

        assert_eq!(entries.len(), 3);
        assert_eq!(
            entries[0],
            CodeLinkEntry {
                target: "src/main.rs".to_string(),
                line: Some(2),
                fingerprint: Some("fn bfs() {}".to_string()),
            }
        );
        assert_eq!(
            entries[1],
            CodeLinkEntry {
                target: "src/missing.rs".to_string(),
                line: Some(10),
                fingerprint: None,
            }
        );
        assert_eq!(
            entries[2],
            CodeLinkEntry {
                target: "src/main.rs".to_string(),
                line: None,
                fingerprint: None,
            }
        );
    }

    #[test]
    fn test_extract_tasks_finds_open_and_done_items_with_line_positions() {
        let tasks = extract_tasks("# Notes\n\n- [ ] finish exercise 3\n- [x] read chapter 2\n");
        assert_eq!(tasks.len(), 2);
        assert_eq!(tasks[0].text, "finish exercise 3");
        assert!(!tasks[0].done);
        assert_eq!(tasks[0].position, 2);
        assert_eq!(tasks[1].text, "read chapter 2");
        assert!(tasks[1].done);
        assert_eq!(tasks[1].position, 3);
    }

    #[test]
    fn test_extract_tasks_ignores_fenced_code_without_shifting_positions() {
        let content = "- [ ] real task\n```\n- [ ] example in docs\n```\n- [ ] another real task";
        let tasks = extract_tasks(content);
        assert_eq!(tasks.len(), 2);
        assert_eq!(tasks[0].text, "real task");
        assert_eq!(tasks[0].position, 0);
        assert_eq!(tasks[1].text, "another real task");
        assert_eq!(tasks[1].position, 4);
    }

    #[test]
    fn test_extract_tasks_ignores_plain_bullets() {
        assert!(extract_tasks("- just a bullet\n- [not a checkbox] either").is_empty());
    }

    #[test]
    fn test_extract_tasks_empty_content() {
        assert!(extract_tasks("").is_empty());
    }

    #[test]
    fn test_extract_cards_finds_a_qa_card() {
        let cards = extract_cards("# Notes\n\nWhat is Big-O of binary search? :: O(log n)\n");
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0].kind, CardKind::Qa);
        assert_eq!(cards[0].front, "What is Big-O of binary search?");
        assert_eq!(cards[0].back, "O(log n)");
        assert_eq!(cards[0].position, 2);
        assert_eq!(cards[0].due, None);
    }

    const OCCLUSION_NOTE: &str = concat!(
        "![Pipeline](Lecture%207.assets/p.png)\n",
        "\n",
        "![Pipeline](Lecture%207.assets/p.png \"occlude=0.1,0.2,0.3,0.1\")\n",
        "<!-- sr due=2026-08-21 ease=2.50 interval=6 reps=2 -->\n",
        "![Pipeline](Lecture%207.assets/p.png \"occlude=0.5,0.5,0.25,0.25\")\n",
    );

    #[test]
    fn test_extract_cards_finds_one_occlusion_card_per_region() {
        let cards = extract_cards(OCCLUSION_NOTE);
        assert_eq!(cards.len(), 2);
        assert!(cards.iter().all(|c| c.kind == CardKind::Occlusion));
        assert_eq!(cards[0].position, 2);
        assert_eq!(cards[1].position, 4);
        assert_eq!(
            cards[0].front,
            "![Pipeline](Lecture%207.assets/p.png \"occlude=0.1,0.2,0.3,0.1\")"
        );
        assert_eq!(
            cards[0].back,
            "![Pipeline](Lecture%207.assets/p.png \"reveal=0.1,0.2,0.3,0.1\")"
        );
        assert_eq!(cards[0].due.as_deref(), Some("2026-08-21"));
        assert_eq!(cards[1].due, None);
    }

    #[test]
    fn test_extract_cards_occlusion_alt_text_cannot_make_it_another_kind() {
        let cards = extract_cards("![a :: b {{c}}](x.png \"occlude=0,0,0.5,0.5\")\n");
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0].kind, CardKind::Occlusion);
    }

    #[test]
    fn test_extract_cards_ignores_images_that_are_not_valid_occlusions() {
        let content = [
            "![a](x.png)",
            "![a](x.png \"a title\")",
            "![a](x.png \"occlude=0.8,0.1,0.4,0.1\")",
            "![a](x.png \"occlude=0.1,0.1,0,0.1\")",
            "![a](x.png \"occlude=-0.1,0.1,0.2,0.1\")",
            "![a](x.png \"occlude=0.1,0.1,0.2\")",
            "![a](x.png \"occlude=a,b,c,d\")",
            "text ![a](x.png \"occlude=0.1,0.1,0.2,0.1\")",
        ]
        .join("\n");
        assert!(extract_cards(&content).is_empty());
    }

    #[test]
    fn test_grade_card_line_schedules_each_occlusion_region_independently() {
        let result = grade_card_line(
            OCCLUSION_NOTE,
            4,
            sm2::Grade::Good,
            grade_today(),
            Scheduler::Sm2,
        )
        .unwrap();
        let cards = extract_cards(&result);
        assert_eq!(cards[0].due.as_deref(), Some("2026-08-21"));
        assert_eq!(cards[0].reps, Some(2));
        assert_eq!(cards[1].due.as_deref(), Some("2026-08-21"));
        assert_eq!(cards[1].reps, Some(1));
        assert_eq!(result.matches("<!-- sr ").count(), 2);
    }

    #[test]
    fn test_occlusion_schedules_follow_their_lines_when_reordered() {
        let graded = grade_card_line(
            OCCLUSION_NOTE,
            4,
            sm2::Grade::Good,
            grade_today(),
            Scheduler::Sm2,
        )
        .unwrap();
        let lines: Vec<&str> = graded.lines().collect();
        let reordered = format!("{}\n{}\n{}\n{}\n", lines[4], lines[5], lines[2], lines[3]);
        let cards = extract_cards(&reordered);
        assert_eq!(cards[0].reps, Some(1));
        assert!(cards[0].front.contains("0.5,0.5,0.25,0.25"));
        assert_eq!(cards[1].reps, Some(2));
        assert!(cards[1].front.contains("0.1,0.2,0.3,0.1"));
    }

    #[test]
    fn test_extract_cards_finds_a_cloze_card() {
        let cards = extract_cards(
            "A binary search tree keeps {{all left descendants smaller}} than the node.\n",
        );
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0].kind, CardKind::Cloze);
        assert_eq!(
            cards[0].front,
            "A binary search tree keeps [...] than the node."
        );
        assert_eq!(
            cards[0].back,
            "A binary search tree keeps all left descendants smaller than the node."
        );
    }

    #[test]
    fn test_extract_cards_reads_an_adjacent_schedule_comment() {
        let content = "Q :: A\n<!-- sr due=2026-08-21 ease=2.30 interval=6 reps=2 -->\n";
        let cards = extract_cards(content);
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0].due, Some("2026-08-21".to_string()));
        assert_eq!(cards[0].ease, Some(2.30));
        assert_eq!(cards[0].interval, Some(6));
        assert_eq!(cards[0].reps, Some(2));
    }

    #[test]
    fn test_extract_cards_new_card_has_no_schedule() {
        let cards = extract_cards("Q :: A\nSome unrelated next line.\n");
        assert_eq!(cards[0].due, None);
        assert_eq!(cards[0].ease, None);
    }

    #[test]
    fn test_extract_cards_ignores_fenced_code() {
        let content = "```\nWhat :: is this\n```\n";
        assert!(extract_cards(content).is_empty());
    }

    #[test]
    fn test_extract_cards_ignores_the_schedule_comment_line_itself() {
        // A schedule comment can never be mistaken for a new card even
        // though it starts a fresh line right after one.
        let content = "Q :: A\n<!-- sr due=2026-08-21 ease=2.50 interval=1 reps=1 -->\n";
        let cards = extract_cards(content);
        assert_eq!(cards.len(), 1);
    }

    #[test]
    fn test_extract_cards_handles_multiple_cards_in_one_note() {
        let content = "Q1 :: A1\nQ2 :: A2\n";
        let cards = extract_cards(content);
        assert_eq!(cards.len(), 2);
        assert_eq!(cards[0].position, 0);
        assert_eq!(cards[1].position, 1);
    }

    #[test]
    fn test_extract_cards_empty_content() {
        assert!(extract_cards("").is_empty());
    }

    #[test]
    fn test_extract_cards_parses_a_single_select_mc_block() {
        let content = "What is 2+2? ::\n- [ ] 3\n- [x] 4\n- [ ] 5\n";
        let cards = extract_cards(content);
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0].kind, CardKind::Mc);
        assert_eq!(cards[0].front, "What is 2+2?");
        assert_eq!(cards[0].options, vec!["3", "4", "5"]);
        assert_eq!(cards[0].correct, vec![1]);
        assert_eq!(cards[0].position, 0);
    }

    #[test]
    fn test_extract_cards_parses_a_multi_select_mc_block() {
        let content = "Which are primes? ::\n- [x] 2\n- [ ] 4\n- [x] 3\n";
        let cards = extract_cards(content);
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0].correct, vec![0, 2]);
    }

    #[test]
    fn test_extract_cards_skips_an_mc_block_with_no_correct_option() {
        let content = "Bad question ::\n- [ ] a\n- [ ] b\n";
        assert!(extract_cards(content).is_empty());
    }

    #[test]
    fn test_extract_cards_mc_block_reads_its_sr_comment() {
        let content =
            "Q ::\n- [x] a\n<!-- sr due=2026-08-21 ease=2.50 interval=1 reps=1 grade=good -->\n";
        let cards = extract_cards(content);
        assert_eq!(cards[0].due.as_deref(), Some("2026-08-21"));
        assert_eq!(cards[0].grade, Some(sm2::Grade::Good));
    }

    #[test]
    fn test_extract_cards_qa_and_cloze_still_work_alongside_mc() {
        let content = "Q :: A\nText with {{gap}}.\nMC ::\n- [x] only\n";
        let cards = extract_cards(content);
        assert_eq!(cards.len(), 3);
        assert_eq!(cards[0].kind, CardKind::Qa);
        assert_eq!(cards[1].kind, CardKind::Cloze);
        assert_eq!(cards[2].kind, CardKind::Mc);
    }

    #[test]
    fn test_extract_tasks_excludes_mc_option_lines() {
        let content = "Q ::\n- [ ] a\n- [x] b\n\n- [ ] a real task\n";
        let tasks = extract_tasks(content);
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].text, "a real task");
    }

    #[test]
    fn test_extract_tasks_still_finds_tasks_when_no_mc_block_present() {
        let content = "- [ ] plain task\n- [x] done task\n";
        assert_eq!(extract_tasks(content).len(), 2);
    }

    // prosemirror-markdown always puts a blank line between a paragraph and
    // the differently-typed block that follows it, so a card typed through
    // the real editor saves as "Question ::\n\n- [ ] wrong\n- [x] right" —
    // one blank line after the question, options themselves tight (see
    // TaskListTight, editor/extensions/index.ts). extract_cards has to read
    // that shape, not just the hand-written tight fixtures above.
    #[test]
    fn test_extract_cards_parses_an_mc_block_with_a_blank_line_after_the_question() {
        let content = "Question ::\n\n- [ ] wrong\n- [x] right\n";
        let cards = extract_cards(content);
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0].kind, CardKind::Mc);
        assert_eq!(cards[0].front, "Question");
        assert_eq!(cards[0].options, vec!["wrong", "right"]);
        assert_eq!(cards[0].correct, vec![1]);
    }

    #[test]
    fn test_extract_cards_mc_block_with_a_blank_line_still_reads_its_sr_comment() {
        let content = "Question ::\n\n- [ ] wrong\n- [x] right\n<!-- sr due=2026-08-21 ease=2.50 interval=1 reps=1 grade=good -->\n";
        let cards = extract_cards(content);
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0].due.as_deref(), Some("2026-08-21"));
    }

    #[test]
    fn test_extract_cards_reads_a_qa_schedule_comment_separated_by_a_blank_line() {
        let content =
            "Q :: A\n\n<!-- sr due=2026-08-21 ease=2.50 interval=1 reps=1 grade=good -->\n";
        let cards = extract_cards(content);
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0].due.as_deref(), Some("2026-08-21"));
    }

    #[test]
    fn test_extract_cards_mc_block_reads_its_sr_comment_separated_by_a_blank_line() {
        let content = "Q ::\n- [ ] a\n- [x] b\n\n<!-- sr due=2026-08-21 ease=2.50 interval=1 reps=1 grade=good -->\n";
        let cards = extract_cards(content);
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0].due.as_deref(), Some("2026-08-21"));
    }

    #[test]
    fn test_extract_cards_a_blank_line_with_no_options_after_is_not_an_mc_block() {
        let content = "Question ::\n\nJust a paragraph, not an option list.\n";
        assert!(extract_cards(content).is_empty());
    }

    #[test]
    fn test_extract_formulas_reads_a_one_liner() {
        let formulas = extract_formulas("intro\n\n$$e^{i\\pi} + 1 = 0$$\n\nmore text");
        assert_eq!(formulas.len(), 1);
        assert_eq!(formulas[0].latex, "e^{i\\pi} + 1 = 0");
        assert_eq!(formulas[0].heading, None);
    }

    #[test]
    fn test_extract_formulas_reads_a_multiline_dollar_fence() {
        let formulas = extract_formulas("$\nE = mc^2\n$\n");
        assert_eq!(formulas.len(), 1);
        assert_eq!(formulas[0].latex, "E = mc^2");
    }

    #[test]
    fn test_extract_formulas_reads_a_multiline_double_dollar_fence() {
        let formulas = extract_formulas("$$\n\\det(A - \\lambda I) = 0\n$$\n");
        assert_eq!(formulas.len(), 1);
        assert_eq!(formulas[0].latex, "\\det(A - \\lambda I) = 0");
    }

    #[test]
    fn test_extract_formulas_captures_the_nearest_heading_above() {
        let content =
            "# Lecture 3\n## Eigenvalues\n$$Av = \\lambda v$$\n## Determinants\n$$\\det(A)$$";
        let formulas = extract_formulas(content);
        assert_eq!(formulas.len(), 2);
        assert_eq!(formulas[0].heading.as_deref(), Some("Eigenvalues"));
        assert_eq!(formulas[1].heading.as_deref(), Some("Determinants"));
    }

    #[test]
    fn test_extract_formulas_before_any_heading_has_no_heading() {
        let formulas = extract_formulas("$$E = mc^2$$\n# Later Heading\n");
        assert_eq!(formulas.len(), 1);
        assert_eq!(formulas[0].heading, None);
    }

    #[test]
    fn test_extract_formulas_does_not_treat_the_note_title_as_a_heading() {
        let formulas = extract_formulas("# Networks\n$$E = mc^2$$\n");
        assert_eq!(formulas.len(), 1);
        assert_eq!(formulas[0].heading, None);
    }

    #[test]
    fn test_extract_formulas_skips_fenced_code_blocks() {
        let content = "$$real formula$$\n```\n$$not a formula$$\n```\n$$another real one$$";
        let formulas = extract_formulas(content);
        assert_eq!(formulas.len(), 2);
        assert_eq!(formulas[0].latex, "real formula");
        assert_eq!(formulas[1].latex, "another real one");
    }

    #[test]
    fn test_extract_formulas_preserves_source_order() {
        let content = "$$first$$\n$$second$$\n$$third$$";
        let formulas = extract_formulas(content);
        let latexes: Vec<&str> = formulas.iter().map(|f| f.latex.as_str()).collect();
        assert_eq!(latexes, vec!["first", "second", "third"]);
    }

    #[test]
    fn test_extract_formulas_empty_content() {
        assert!(extract_formulas("").is_empty());
    }

    #[test]
    fn test_extract_callouts_reads_a_numbered_theorem() {
        let content =
            "> [!THEOREM 3.2] Fixed point\n> Every contraction has one.\n> Second line.\n";
        let callouts = extract_callouts(content);
        assert_eq!(callouts.len(), 1);
        assert_eq!(callouts[0].kind, "THEOREM");
        assert_eq!(callouts[0].number.as_deref(), Some("3.2"));
        assert_eq!(callouts[0].title.as_deref(), Some("Fixed point"));
        assert_eq!(callouts[0].body, "Every contraction has one.\nSecond line.");
    }

    #[test]
    fn test_extract_callouts_ignores_non_numbered_kinds() {
        let content = "> [!NOTE] Just a note\n> body\n";
        assert!(extract_callouts(content).is_empty());
    }

    #[test]
    fn test_extract_callouts_captures_the_nearest_heading_above() {
        let content = "## Induction\n\n> [!DEFINITION] Base case\n> The starting point.\n";
        let callouts = extract_callouts(content);
        assert_eq!(callouts[0].heading.as_deref(), Some("Induction"));
    }

    #[test]
    fn test_extract_callouts_skips_fenced_code_blocks() {
        let content = "```\n> [!THEOREM] not real\n```\n";
        assert!(extract_callouts(content).is_empty());
    }

    #[test]
    fn test_extract_callouts_empty_content() {
        assert!(extract_callouts("").is_empty());
    }

    #[test]
    fn test_toggle_task_line_checks_an_open_task() {
        let result = toggle_task_line("- [ ] buy milk\n- [ ] other", 0).unwrap();
        assert_eq!(result, "- [x] buy milk\n- [ ] other");
    }

    #[test]
    fn test_toggle_task_line_unchecks_a_done_task() {
        let result = toggle_task_line("- [x] buy milk", 0).unwrap();
        assert_eq!(result, "- [ ] buy milk");
    }

    #[test]
    fn test_toggle_task_line_preserves_trailing_newline() {
        let result = toggle_task_line("- [ ] buy milk\n", 0).unwrap();
        assert_eq!(result, "- [x] buy milk\n");
    }

    #[test]
    fn test_toggle_task_line_none_when_position_is_out_of_range() {
        assert!(toggle_task_line("- [ ] buy milk", 5).is_none());
    }

    #[test]
    fn test_toggle_task_line_none_when_line_is_no_longer_a_task() {
        assert!(toggle_task_line("just prose now", 0).is_none());
    }

    fn grade_today() -> chrono::NaiveDate {
        chrono::NaiveDate::from_ymd_opt(2026, 8, 20).unwrap()
    }

    #[test]
    fn test_grade_card_line_inserts_a_new_schedule_comment() {
        let result = grade_card_line(
            "Q :: A\n",
            0,
            sm2::Grade::Good,
            grade_today(),
            Scheduler::Sm2,
        )
        .unwrap();
        assert_eq!(
            result,
            "Q :: A\n<!-- sr due=2026-08-21 ease=2.50 interval=1 reps=1 grade=good streak=1 lapses=0 -->\n"
        );
    }

    #[test]
    fn test_grade_card_line_replaces_an_existing_schedule_comment() {
        let content = "Q :: A\n<!-- sr due=2026-08-20 ease=2.50 interval=6 reps=2 -->\n";
        let result =
            grade_card_line(content, 0, sm2::Grade::Good, grade_today(), Scheduler::Sm2).unwrap();
        assert_eq!(
            result,
            "Q :: A\n<!-- sr due=2026-09-04 ease=2.50 interval=15 reps=3 grade=good streak=1 lapses=0 -->\n"
        );
    }

    #[test]
    fn test_fsrs_grading_writes_state_and_regrade_reads_it_back() {
        let fsrs = Scheduler::Fsrs { retention: 0.9 };
        let first = grade_card_line(
            "Q :: A
",
            0,
            sm2::Grade::Good,
            grade_today(),
            fsrs,
        )
        .unwrap();
        assert!(first.contains("stability=3.1730 difficulty="));
        let later = grade_today() + chrono::Duration::days(3);
        let second = grade_card_line(&first, 0, sm2::Grade::Good, later, fsrs).unwrap();
        assert_eq!(second.matches("<!-- sr").count(), 1);
        assert!(!second.contains("stability=3.1730"));
        let suspended = set_card_suspended_line(&second, 0, true).unwrap();
        assert!(suspended.contains("suspended=true stability="));
    }

    #[test]
    fn test_fsrs_switch_keeps_due_until_graded_and_migrates_from_sm2() {
        let content = "Q :: A
<!-- sr due=2026-09-01 ease=2.50 interval=15 reps=3 -->
";
        assert_eq!(
            parse_sr_comment(content.lines().nth(1).unwrap()).unwrap().0,
            "2026-09-01"
        );
        let out = grade_card_line(
            content,
            0,
            sm2::Grade::Good,
            chrono::NaiveDate::from_ymd_opt(2026, 9, 16).unwrap(),
            Scheduler::Fsrs { retention: 0.9 },
        )
        .unwrap();
        assert!(out.contains("stability=") && out.contains("reps=4"));
    }

    #[test]
    fn test_grade_card_line_again_resets_progress() {
        let content = "Q :: A\n<!-- sr due=2026-08-20 ease=2.50 interval=6 reps=2 -->\n";
        let result =
            grade_card_line(content, 0, sm2::Grade::Again, grade_today(), Scheduler::Sm2).unwrap();
        assert!(result.contains("interval=1 reps=0"));
    }

    #[test]
    fn test_grade_card_line_streak_increments_on_consecutive_good_grades() {
        let content =
            "Q :: A\n<!-- sr due=2026-08-20 ease=2.50 interval=6 reps=2 grade=good streak=2 -->\n";
        let result =
            grade_card_line(content, 0, sm2::Grade::Good, grade_today(), Scheduler::Sm2).unwrap();
        assert!(result.contains("streak=3"));
    }

    #[test]
    fn test_grade_card_line_streak_resets_to_zero_on_again() {
        let content =
            "Q :: A\n<!-- sr due=2026-08-20 ease=2.50 interval=6 reps=2 grade=good streak=3 -->\n";
        let result =
            grade_card_line(content, 0, sm2::Grade::Again, grade_today(), Scheduler::Sm2).unwrap();
        assert!(result.contains("streak=0"));
    }

    #[test]
    fn test_grade_card_line_streak_unchanged_on_hard() {
        let content =
            "Q :: A\n<!-- sr due=2026-08-20 ease=2.50 interval=6 reps=2 grade=good streak=2 -->\n";
        let result =
            grade_card_line(content, 0, sm2::Grade::Hard, grade_today(), Scheduler::Sm2).unwrap();
        assert!(result.contains("streak=2"));
    }

    #[test]
    fn test_grade_card_line_old_format_comment_with_no_streak_field_defaults_to_zero() {
        // Graded before this field existed — no `streak=` at all, not even
        // `streak=0`. Must default the same way a never-graded card does.
        let content = "Q :: A\n<!-- sr due=2026-08-20 ease=2.50 interval=1 reps=1 grade=good -->\n";
        let result =
            grade_card_line(content, 0, sm2::Grade::Good, grade_today(), Scheduler::Sm2).unwrap();
        assert!(result.contains("streak=1"));
    }

    #[test]
    fn test_grade_card_line_again_on_a_reviewed_card_increments_lapses() {
        let content =
            "Q :: A\n<!-- sr due=2026-08-20 ease=2.50 interval=6 reps=2 grade=good streak=3 lapses=1 -->\n";
        let result =
            grade_card_line(content, 0, sm2::Grade::Again, grade_today(), Scheduler::Sm2).unwrap();
        assert!(result.contains("lapses=2"));
    }

    #[test]
    fn test_grade_card_line_again_on_a_never_reviewed_card_leaves_lapses_at_zero() {
        let result = grade_card_line(
            "Q :: A\n",
            0,
            sm2::Grade::Again,
            grade_today(),
            Scheduler::Sm2,
        )
        .unwrap();
        assert!(result.contains("lapses=0"));
    }

    #[test]
    fn test_grade_card_line_good_leaves_lapses_unchanged() {
        let content =
            "Q :: A\n<!-- sr due=2026-08-20 ease=2.50 interval=6 reps=2 grade=good streak=2 lapses=1 -->\n";
        let result =
            grade_card_line(content, 0, sm2::Grade::Good, grade_today(), Scheduler::Sm2).unwrap();
        assert!(result.contains("lapses=1"));
    }

    #[test]
    fn test_grade_card_line_none_when_position_is_no_longer_a_card() {
        assert!(grade_card_line(
            "just prose now\n",
            0,
            sm2::Grade::Good,
            grade_today(),
            Scheduler::Sm2
        )
        .is_none());
    }

    #[test]
    fn test_grade_card_line_preserves_a_second_card_below() {
        let content = "Q1 :: A1\nQ2 :: A2\n";
        let result =
            grade_card_line(content, 0, sm2::Grade::Good, grade_today(), Scheduler::Sm2).unwrap();
        assert!(result.contains("Q2 :: A2"));
        assert!(result.contains("Q1 :: A1\n<!-- sr"));
    }

    #[test]
    fn test_grade_card_line_places_the_comment_after_an_mc_blocks_options() {
        let content = "Q ::\n- [ ] a\n- [x] b\n";
        let out = grade_card_line(
            content,
            0,
            sm2::Grade::Good,
            chrono::NaiveDate::from_ymd_opt(2026, 8, 20).unwrap(),
            Scheduler::Sm2,
        )
        .unwrap();
        let lines: Vec<&str> = out.lines().collect();
        assert_eq!(lines.len(), 4);
        assert!(lines[3].starts_with("<!-- sr "));
        assert!(lines[3].contains("grade=good"));
    }

    #[test]
    fn test_grade_card_line_updates_an_existing_mc_comment_in_place() {
        let content = "Q ::\n- [ ] a\n- [x] b\n<!-- sr due=2026-08-20 ease=2.50 interval=1 reps=1 grade=good -->\n";
        let out = grade_card_line(
            content,
            0,
            sm2::Grade::Easy,
            chrono::NaiveDate::from_ymd_opt(2026, 8, 21).unwrap(),
            Scheduler::Sm2,
        )
        .unwrap();
        assert_eq!(out.lines().count(), 4);
        assert!(out.contains("grade=easy"));
    }

    #[test]
    fn test_grade_card_line_writes_grade_field_for_plain_qa_too() {
        let content = "Q :: A\n";
        let out = grade_card_line(
            content,
            0,
            sm2::Grade::Hard,
            chrono::NaiveDate::from_ymd_opt(2026, 8, 20).unwrap(),
            Scheduler::Sm2,
        )
        .unwrap();
        assert!(out.contains("grade=hard"));
    }

    #[test]
    fn test_grade_card_line_updates_an_mc_comment_separated_by_a_blank_line_in_place() {
        // prosemirror-markdown inserts a blank line between the option list
        // and the differently-typed srState comment block on every editor
        // round-trip (I3) — a re-grade must find and replace that comment,
        // not treat the blank line as "no comment" and insert a duplicate.
        let content = "Q ::\n- [ ] a\n- [x] b\n\n<!-- sr due=2026-08-20 ease=2.50 interval=1 reps=1 grade=good -->\n";
        let out = grade_card_line(
            content,
            0,
            sm2::Grade::Easy,
            chrono::NaiveDate::from_ymd_opt(2026, 8, 21).unwrap(),
            Scheduler::Sm2,
        )
        .unwrap();
        assert_eq!(out.matches("<!-- sr ").count(), 1);
        assert!(out.contains("grade=easy"));
    }

    #[test]
    fn test_grade_card_line_updates_a_qa_comment_separated_by_a_blank_line_in_place() {
        let content =
            "Q :: A\n\n<!-- sr due=2026-08-20 ease=2.50 interval=1 reps=1 grade=good -->\n";
        let out = grade_card_line(
            content,
            0,
            sm2::Grade::Easy,
            chrono::NaiveDate::from_ymd_opt(2026, 8, 21).unwrap(),
            Scheduler::Sm2,
        )
        .unwrap();
        assert_eq!(out.matches("<!-- sr ").count(), 1);
        assert!(out.contains("grade=easy"));
    }

    #[test]
    fn test_grade_card_line_rejects_an_mc_question_with_no_option_lines() {
        let content = "Q ::\nsome unrelated paragraph\n";
        assert!(grade_card_line(
            content,
            0,
            sm2::Grade::Good,
            chrono::NaiveDate::from_ymd_opt(2026, 8, 20).unwrap(),
            Scheduler::Sm2
        )
        .is_none());
    }

    #[tokio::test]
    async fn test_scan_dir_recursive_finds_nested_notes() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        std::fs::create_dir_all(root.join("Course101")).unwrap();
        std::fs::write(root.join("Course101/lecture1.md"), "# Lecture 1").unwrap();
        std::fs::write(root.join("root-note.md"), "# Root").unwrap();

        let ws = root.to_string_lossy().into_owned();
        let (notes, folders, _) = scan_dir_recursive(root, &ws, &[]).await.unwrap();

        assert_eq!(notes.len(), 2);
        assert_eq!(folders.len(), 1);
        assert!(folders[0].ends_with("Course101"));
    }

    #[tokio::test]
    async fn test_scan_dir_recursive_uses_content_title_not_filename() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        std::fs::write(root.join("lecture-1-notes.md"), "# Lecture 1 Notes\nbody").unwrap();

        let ws = root.to_string_lossy().into_owned();
        let (notes, _, _) = scan_dir_recursive(root, &ws, &[]).await.unwrap();

        assert_eq!(notes.len(), 1);
        assert_eq!(notes[0].title, "Lecture 1 Notes");
    }

    #[tokio::test]
    async fn test_scan_dir_recursive_excludes_ink_and_dot_dirs() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        std::fs::create_dir_all(root.join("Note.ink")).unwrap();
        std::fs::write(root.join("Note.ink/sketch-1.svg"), "<svg></svg>").unwrap();
        std::fs::create_dir_all(root.join(".git")).unwrap();
        std::fs::write(root.join("Note.md"), "# Note").unwrap();

        let ws = root.to_string_lossy().into_owned();
        let (notes, folders, _) = scan_dir_recursive(root, &ws, &[]).await.unwrap();

        assert_eq!(notes.len(), 1);
        assert!(folders.is_empty());
    }

    #[tokio::test]
    async fn test_scan_dir_recursive_lists_only_the_dot_folders_the_user_chose() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        std::fs::create_dir_all(root.join(".null")).unwrap();
        std::fs::write(root.join(".null/Scratch.md"), "# Scratch").unwrap();
        std::fs::create_dir_all(root.join(".claude")).unwrap();
        std::fs::write(root.join(".claude/Rules.md"), "# Rules").unwrap();

        let ws = root.to_string_lossy().into_owned();
        let shown = [".null".to_string()];
        let (notes, folders, _) = scan_dir_recursive(root, &ws, &shown).await.unwrap();

        assert_eq!(notes.len(), 1);
        assert_eq!(notes[0].title, "Scratch");
        assert_eq!(folders.len(), 1);
        assert!(folders[0].ends_with(".null"));
    }

    #[tokio::test]
    async fn test_scan_dir_recursive_lists_empty_folders_created_by_the_app() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        let ws = root.to_string_lossy().into_owned();
        create_folder_at(&ws, "Empty").await.unwrap();

        let (notes, folders, _) = scan_dir_recursive(root, &ws, &[]).await.unwrap();

        assert!(notes.is_empty());
        assert_eq!(folders.len(), 1);
    }

    #[tokio::test]
    async fn test_scan_dir_recursive_hides_external_folders_without_notes() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        std::fs::create_dir_all(root.join("Foreign/deep")).unwrap();
        std::fs::write(root.join("Foreign/deep/data.txt"), "x").unwrap();
        std::fs::create_dir_all(root.join("Mine/sub")).unwrap();
        std::fs::write(root.join("Mine/sub/n.md"), "# n").unwrap();

        let ws = root.to_string_lossy().into_owned();
        let (_, folders, _) = scan_dir_recursive(root, &ws, &[]).await.unwrap();

        assert_eq!(folders.len(), 1);
        assert!(folders[0].ends_with("sub"));
        assert!(root.join("Foreign/deep/data.txt").exists());
    }

    #[tokio::test]
    async fn test_scan_dir_recursive_collects_canvases_and_keeps_their_folders() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        for dir in ["Notes", "Only", "Note.ink", ".git"] {
            std::fs::create_dir_all(root.join(dir)).unwrap();
        }
        for file in [
            "Notes/map.canvas",
            "Only/board.canvas",
            "Note.ink/hidden.canvas",
            ".git/hidden.canvas",
        ] {
            std::fs::write(root.join(file), "{}").unwrap();
        }

        let ws = root.to_string_lossy().into_owned();
        let (notes, folders, mut canvases) = scan_dir_recursive(root, &ws, &[]).await.unwrap();

        canvases.sort();
        assert!(notes.is_empty());
        assert_eq!(folders.len(), 2);
        assert_eq!(canvases.len(), 2);
        assert!(canvases[0].ends_with("map.canvas"));
        assert!(canvases[1].ends_with("board.canvas"));
    }

    #[tokio::test]
    async fn test_create_canvas_writes_an_empty_canvas_and_refuses_a_second_one() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();

        let path = create_canvas(ws.clone(), ws.clone(), "My Map".into())
            .await
            .unwrap();

        assert!(path.ends_with("My Map.canvas"));
        let json: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(json["nodes"], serde_json::json!([]));
        assert_eq!(json["edges"], serde_json::json!([]));
        assert_eq!(json["lastPass"], 0);
        assert!(create_canvas(ws.clone(), ws, "My Map".into())
            .await
            .is_err());
    }

    #[tokio::test]
    async fn test_create_canvas_refuses_a_folder_outside_the_workspace() {
        let tmp = tempdir().unwrap();
        let other = tempdir().unwrap();

        let result = create_canvas(
            tmp.path().to_string_lossy().into_owned(),
            other.path().to_string_lossy().into_owned(),
            "Map".into(),
        )
        .await;

        assert!(result.is_err());
        assert!(!other.path().join("Map.canvas").exists());
    }

    #[tokio::test]
    async fn test_create_canvas_sanitises_the_name_and_refuses_an_empty_one() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();

        let path = create_canvas(ws.clone(), ws.clone(), "a/b:c".into())
            .await
            .unwrap();

        assert!(path.ends_with("a-b-c.canvas"));
        assert!(create_canvas(ws.clone(), ws, "  ".into()).await.is_err());
    }

    #[tokio::test]
    async fn test_rename_canvas_moves_the_file_and_returns_the_new_path() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let old = create_canvas(ws.clone(), ws.clone(), "Old".into())
            .await
            .unwrap();

        let new = rename_canvas(ws.clone(), old.clone(), "New name".into())
            .await
            .unwrap();

        assert!(new.ends_with("New name.canvas"));
        assert!(!Path::new(&old).exists());
        assert!(Path::new(&new).exists());
    }

    #[tokio::test]
    async fn test_scan_dir_recursive_lists_bases_beside_canvases() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        std::fs::create_dir_all(root.join("Courses")).unwrap();
        std::fs::write(root.join("Courses/Tasks.base"), "views: []\n").unwrap();
        std::fs::write(root.join("map.canvas"), "{}").unwrap();

        let ws = root.to_string_lossy().into_owned();
        let (_, folders, mut canvases) = scan_dir_recursive(root, &ws, &[]).await.unwrap();

        canvases.sort();
        assert_eq!(folders.len(), 1);
        assert_eq!(canvases.len(), 2);
        assert!(canvases[0].ends_with("Tasks.base"));
    }

    #[tokio::test]
    async fn test_rename_canvas_renames_a_base_keeping_its_extension() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let old = tmp.path().join("a.base");
        std::fs::write(&old, "views: []\n").unwrap();

        let new = rename_canvas(ws, old.to_string_lossy().into_owned(), "b".into())
            .await
            .unwrap();

        assert!(new.ends_with("b.base"));
        assert!(!old.exists());
        assert!(Path::new(&new).exists());
    }

    #[tokio::test]
    async fn test_rename_canvas_refuses_an_existing_target() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let a = create_canvas(ws.clone(), ws.clone(), "A".into())
            .await
            .unwrap();
        create_canvas(ws.clone(), ws.clone(), "B".into())
            .await
            .unwrap();

        assert!(rename_canvas(ws, a.clone(), "B".into()).await.is_err());
        assert!(Path::new(&a).exists());
    }

    #[tokio::test]
    async fn test_rename_canvas_refuses_a_path_that_is_not_a_canvas() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let note = tmp.path().join("note.md");
        std::fs::write(&note, "# note").unwrap();

        let result = rename_canvas(ws, note.to_string_lossy().into_owned(), "x".into()).await;

        assert!(result.is_err());
        assert!(note.exists());
    }

    #[tokio::test]
    async fn test_rename_canvas_refuses_a_path_outside_the_workspace() {
        let tmp = tempdir().unwrap();
        let other = tempdir().unwrap();
        let outside = other.path().join("x.canvas");
        std::fs::write(&outside, "{}").unwrap();

        let result = rename_canvas(
            tmp.path().to_string_lossy().into_owned(),
            outside.to_string_lossy().into_owned(),
            "y".into(),
        )
        .await;

        assert!(result.is_err());
        assert!(outside.exists());
    }

    #[tokio::test]
    async fn test_rename_canvas_sanitises_a_name_with_path_characters() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let old = create_canvas(ws.clone(), ws.clone(), "Old".into())
            .await
            .unwrap();

        let new = rename_canvas(ws, old, "a/b:c".into()).await.unwrap();

        assert!(new.ends_with("a-b-c.canvas"));
        assert_eq!(Path::new(&new).parent().unwrap(), tmp.path());
    }
}

#[cfg(test)]
mod save_tests {
    use super::*;
    use crate::db::schema::run_migrations;
    use tempfile::tempdir;

    fn temp_files_in(dir: &Path) -> Vec<String> {
        std::fs::read_dir(dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|name| name.ends_with(".tmp"))
            .collect()
    }

    #[tokio::test]
    async fn test_write_atomic_replaces_existing_content() {
        let tmp = tempdir().unwrap();
        let target = tmp.path().join("note.md");
        std::fs::write(&target, "# Old\nold body").unwrap();

        write_atomic(&target, "# New\nnew body").await.unwrap();

        assert_eq!(std::fs::read_to_string(&target).unwrap(), "# New\nnew body");
        assert!(temp_files_in(tmp.path()).is_empty());
    }

    #[tokio::test]
    async fn test_write_atomic_creates_missing_file() {
        let tmp = tempdir().unwrap();
        let target = tmp.path().join("fresh.md");

        write_atomic(&target, "# Fresh").await.unwrap();

        assert_eq!(std::fs::read_to_string(&target).unwrap(), "# Fresh");
        assert!(temp_files_in(tmp.path()).is_empty());
    }

    // The whole point of the temp-then-rename dance: a failed write must never
    // leave the target truncated, and must not litter the folder with temps.
    #[tokio::test]
    async fn test_write_atomic_failure_leaves_target_and_folder_clean() {
        let tmp = tempdir().unwrap();
        let target = tmp.path().join("blocked.md");
        std::fs::create_dir(&target).unwrap();

        let result = write_atomic(&target, "# Should not land").await;

        assert!(result.is_err());
        assert!(target.is_dir());
        assert!(temp_files_in(tmp.path()).is_empty());
    }

    #[tokio::test]
    async fn test_create_note_file_seeds_a_heading() {
        let tmp = tempdir().unwrap();

        let path = create_note_file(&tmp.path().to_string_lossy(), "Missing")
            .await
            .unwrap();

        assert_eq!(path, tmp.path().join("Missing.md"));
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "# Missing\n");
    }

    #[tokio::test]
    async fn test_create_note_file_replaces_path_characters_in_the_filename() {
        let tmp = tempdir().unwrap();

        let path = create_note_file(&tmp.path().to_string_lossy(), "CS/101: Week 1")
            .await
            .unwrap();

        assert_eq!(path, tmp.path().join("CS-101- Week 1.md"));
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "# CS/101: Week 1\n"
        );
    }

    // Clicking an unresolved [[link]] creates a note from a title alone, so a
    // collision must fail loudly rather than overwrite whatever holds the name.
    #[tokio::test]
    async fn test_create_note_file_refuses_to_overwrite_an_existing_note() {
        let tmp = tempdir().unwrap();
        let existing = tmp.path().join("Missing.md");
        std::fs::write(&existing, "# Something else\nreal content").unwrap();

        let result = create_note_file(&tmp.path().to_string_lossy(), "Missing").await;

        assert!(result.is_err());
        assert_eq!(
            std::fs::read_to_string(&existing).unwrap(),
            "# Something else\nreal content"
        );
    }

    #[tokio::test]
    async fn test_index_note_at_makes_content_searchable() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();

        index_note_at(
            "/ws/dijkstra.md",
            "/ws",
            "# Dijkstra\nShortest paths with #graphs and [[Big O Notation]].",
            &pool,
        )
        .await
        .unwrap();

        let hits = db::notes::search_notes(
            &pool,
            Some("/ws"),
            Some("\"shortest\"*"),
            None,
            None,
            None,
            None,
            SearchPaging {
                sort: SearchSort::Relevance,
                limit: 20,
                offset: 0,
            },
        )
        .await
        .unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].title, "Dijkstra");

        let tagged = db::notes::notes_with_tag(&pool, "/ws", "graphs")
            .await
            .unwrap();
        assert_eq!(tagged.len(), 1);

        index_note_at(
            "/ws/big.md",
            "/ws",
            "# Big O Notation
",
            &pool,
        )
        .await
        .unwrap();
        let backlinks = db::notes::backlinks_for(&pool, "/ws", "/ws/big.md")
            .await
            .unwrap();
        assert_eq!(backlinks.len(), 1);
    }

    #[test]
    fn test_extract_backlink_snippet_finds_the_linking_line() {
        let content = "# Dijkstra\nShortest paths with [[Big O Notation]] bounds.\nMore text.";
        assert_eq!(
            extract_backlink_snippet(content, |t| t.eq_ignore_ascii_case("Big O Notation")),
            Some("Shortest paths with [[Big O Notation]] bounds.".to_string())
        );
    }

    #[test]
    fn test_extract_backlink_snippet_matches_case_insensitively() {
        let content = "See [[big o notation]] here.";
        assert_eq!(
            extract_backlink_snippet(content, |t| t.eq_ignore_ascii_case("Big O Notation")),
            Some("See [[big o notation]] here.".to_string())
        );
    }

    #[test]
    fn test_extract_backlink_snippet_is_none_when_the_link_is_absent() {
        let content = "No link here at all.";
        assert_eq!(
            extract_backlink_snippet(content, |t| t.eq_ignore_ascii_case("Big O Notation")),
            None
        );
    }

    #[test]
    fn test_extract_backlink_snippet_truncates_a_long_line() {
        let padding = "x".repeat(200);
        let content = format!("{padding} [[Big O Notation]] {padding}");
        let snippet =
            extract_backlink_snippet(&content, |t| t.eq_ignore_ascii_case("Big O Notation"))
                .unwrap();
        assert!(
            snippet.chars().count() <= 161,
            "got {} chars",
            snippet.chars().count()
        );
        assert!(snippet.ends_with('…'));
    }

    #[test]
    fn test_extract_code_backlink_snippet_finds_the_linking_line() {
        let content = "# Dijkstra\nSee src/graph.rs:58 for the relaxation step.\nMore text.";
        assert_eq!(
            extract_code_backlink_snippet(content, "src/graph.rs"),
            Some("See src/graph.rs:58 for the relaxation step.".to_string())
        );
    }

    #[test]
    fn test_extract_code_backlink_snippet_is_none_when_the_target_is_absent() {
        let content = "No code reference here at all.";
        assert_eq!(extract_code_backlink_snippet(content, "src/graph.rs"), None);
    }

    #[test]
    fn test_extract_code_backlink_snippet_requires_an_exact_target_match() {
        // src/graph.rs is a substring of src/graph.rs.bak's match, but the
        // extracted target differs — must not count as a reference.
        let content = "See src/graph.rs.bak for the backup.";
        assert_eq!(extract_code_backlink_snippet(content, "src/graph.rs"), None);
    }

    #[tokio::test]
    async fn test_code_backlinks_with_context_reads_the_snippet_from_disk() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let note_path = tmp.path().join("dijkstra.md");
        let content = "# Dijkstra\nSee src/graph.rs:58 for the relaxation step.";
        std::fs::write(&note_path, content).unwrap();

        index_note_at(&note_path.to_string_lossy(), &ws, content, &pool)
            .await
            .unwrap();

        let entries = code_backlinks_with_context(&pool, &ws, "src/graph.rs")
            .await
            .unwrap();

        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].note.title, "Dijkstra");
        assert_eq!(
            entries[0].snippet.as_deref(),
            Some("See src/graph.rs:58 for the relaxation step.")
        );
    }

    #[tokio::test]
    async fn test_backlinks_with_context_reads_the_snippet_from_disk() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let note_path = tmp.path().join("dijkstra.md");
        let content = "# Dijkstra\nShortest paths with [[Big O Notation]] bounds.";
        std::fs::write(&note_path, content).unwrap();

        index_note_at(&note_path.to_string_lossy(), &ws, content, &pool)
            .await
            .unwrap();

        let big_o = tmp.path().join("big.md").to_string_lossy().into_owned();
        index_note_at(
            &big_o,
            &ws,
            "# Big O Notation
",
            &pool,
        )
        .await
        .unwrap();

        let entries = backlinks_with_context(&pool, &ws, &big_o).await.unwrap();

        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].note.title, "Dijkstra");
        assert_eq!(
            entries[0].snippet.as_deref(),
            Some("Shortest paths with [[Big O Notation]] bounds.")
        );
    }

    #[tokio::test]
    async fn test_backlinks_with_context_snippet_is_none_when_the_file_is_gone() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let missing_path = tmp.path().join("gone.md");
        std::fs::write(&missing_path, "Links to [[Big O Notation]].").unwrap();

        index_note_at(
            &missing_path.to_string_lossy(),
            &ws,
            "Links to [[Big O Notation]].",
            &pool,
        )
        .await
        .unwrap();
        std::fs::remove_file(&missing_path).unwrap();

        let big_o = tmp.path().join("big.md").to_string_lossy().into_owned();
        index_note_at(
            &big_o,
            &ws,
            "# Big O Notation
",
            &pool,
        )
        .await
        .unwrap();

        let entries = backlinks_with_context(&pool, &ws, &big_o).await.unwrap();

        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].snippet, None);
    }

    #[tokio::test]
    async fn test_index_note_at_populates_review_cards() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        index_note_at("/ws/a.md", "/ws", "Q :: A\n", &pool)
            .await
            .unwrap();

        let due = db::notes::due_cards(&pool, Some("/ws"), "9999-12-31")
            .await
            .unwrap();
        assert_eq!(due.len(), 1);
        assert_eq!(due[0].front, "Q");
    }

    #[tokio::test]
    async fn test_forget_note_clears_its_cards() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        index_note_at("/ws/a.md", "/ws", "Q :: A\n", &pool)
            .await
            .unwrap();
        forget_note("/ws/a.md", &pool).await.unwrap();

        let due = db::notes::due_cards(&pool, Some("/ws"), "9999-12-31")
            .await
            .unwrap();
        assert!(due.is_empty());
    }

    // A note deleted outside the app (Explorer, a git pull) leaves its
    // review_cards row indexed forever — nothing purges a stale scan row —
    // so grading it hits a missing file. Regression for the "grade button
    // does nothing" report: the read failure must clean up the ghost card
    // rather than leaving it stuck un-gradeable.
    #[tokio::test]
    async fn test_grade_card_at_missing_note_purges_its_stale_card() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        index_note_at("/ws/gone.md", "/ws", "Q :: A\n", &pool)
            .await
            .unwrap();

        let result = grade_card_at("/ws/gone.md", 0, sm2::Grade::Good, "/ws", &pool, None).await;

        assert!(result.is_err());
        let due = db::notes::due_cards(&pool, Some("/ws"), "9999-12-31")
            .await
            .unwrap();
        assert!(due.is_empty());
    }

    async fn grade_then_undo(initial: &str) -> (String, String) {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let tmp = tempdir().unwrap();
        let path = tmp.path().join("a.md");
        std::fs::write(&path, initial).unwrap();
        let path_str = path.to_string_lossy().into_owned();
        let ws = tmp.path().to_string_lossy().into_owned();
        index_note_at(&path_str, &ws, initial, &pool).await.unwrap();

        let previous = get_card_schedule_at(&path_str, 0).await.unwrap();
        grade_card_at(&path_str, 0, sm2::Grade::Easy, &ws, &pool, None)
            .await
            .unwrap();
        let graded = std::fs::read_to_string(&path).unwrap();
        assert_ne!(graded, initial);
        restore_card_schedule_at(&path_str, 0, previous.as_deref(), &ws, &pool)
            .await
            .unwrap();
        let restored = std::fs::read_to_string(&path).unwrap();

        let row: (i64, i64, i64) =
            sqlx::query_as("SELECT reps, streak, lapses FROM review_cards WHERE note_path = ?")
                .bind(&path_str)
                .fetch_one(&pool)
                .await
                .unwrap();
        (restored, format!("{row:?}"))
    }

    #[tokio::test]
    async fn test_undo_grade_restores_the_exact_prior_comment_and_db_row() {
        let initial =
            "Q :: A\n<!-- sr due=2026-01-01 ease=2.10 interval=6 reps=3 grade=good streak=4 lapses=2 -->\n";
        let (restored, row) = grade_then_undo(initial).await;
        assert_eq!(restored, initial);
        assert_eq!(row, "(3, 4, 2)");
    }

    #[tokio::test]
    async fn test_undo_grade_of_a_new_card_removes_the_comment() {
        let (restored, row) = grade_then_undo("Q :: A\n").await;
        assert_eq!(restored, "Q :: A\n");
        assert_eq!(row, "(0, 0, 0)");
    }

    #[tokio::test]
    async fn test_grading_logs_evidence_and_leaves_the_schedule_as_without_it() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let course = crate::course::Course {
            path: ws.clone(),
            name: "C".into(),
            language: "en".into(),
            code_language: "pseudocode".into(),
            ai: false,
        };
        db::courses::upsert_course(&pool, &ws, &course)
            .await
            .unwrap();
        let mut graded = Vec::new();
        for (name, device) in [("a.md", None), ("b.md", Some("D"))] {
            let path = tmp.path().join(name);
            std::fs::write(
                &path, "Q :: A
",
            )
            .unwrap();
            let p = path.to_string_lossy().into_owned();
            grade_card_at(&p, 0, sm2::Grade::Good, &ws, &pool, device)
                .await
                .unwrap();
            graded.push(std::fs::read_to_string(&path).unwrap());
        }
        assert_eq!(graded[0], graded[1]);
        let all = crate::study_attempts::read_all(tmp.path()).await.unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].item, "b.md#Q");
    }

    #[test]
    fn test_restore_card_schedule_line_refuses_a_non_schedule_line() {
        assert!(restore_card_schedule_line("Q :: A\n", 0, Some("# injected")).is_none());
    }

    #[tokio::test]
    async fn test_grade_mc_card_at_correct_pick_reports_the_answer_and_advances_grade() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let tmp = tempdir().unwrap();
        let path = tmp.path().join("a.md");
        std::fs::write(&path, "Q ::\n- [ ] a\n- [x] b\n").unwrap();
        let path_str = path.to_string_lossy().into_owned();
        let ws = tmp.path().to_string_lossy().into_owned();
        index_note_at(
            &path_str,
            &ws,
            &std::fs::read_to_string(&path).unwrap(),
            &pool,
        )
        .await
        .unwrap();

        let result = grade_mc_card_at(&path_str, 0, &[1], &ws, &pool, None)
            .await
            .unwrap();

        assert_eq!(result.correct, vec![1]);
        let rewritten = std::fs::read_to_string(&path).unwrap();
        assert!(rewritten.contains("grade=good")); // no prior grade -> Hard baseline -> correct -> Good
    }

    #[tokio::test]
    async fn test_grade_mc_card_at_grades_a_note_saved_with_the_editors_blank_line() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let tmp = tempdir().unwrap();
        let path = tmp.path().join("a.md");
        std::fs::write(&path, "Question ::\n\n- [ ] wrong\n- [x] right\n").unwrap();
        let path_str = path.to_string_lossy().into_owned();
        let ws = tmp.path().to_string_lossy().into_owned();
        index_note_at(
            &path_str,
            &ws,
            &std::fs::read_to_string(&path).unwrap(),
            &pool,
        )
        .await
        .unwrap();

        let result = grade_mc_card_at(&path_str, 0, &[0], &ws, &pool, None)
            .await
            .unwrap();

        assert_eq!(result.correct, vec![1]);
        let rewritten = std::fs::read_to_string(&path).unwrap();
        // The comment lands right after the last option line — no dangling
        // blank line carried over from the editor's paragraph/list boundary.
        assert!(rewritten.contains("- [x] right\n<!-- sr due="));
        assert!(rewritten.contains("grade=again")); // picked wrong -> Hard baseline -> Again
    }

    #[tokio::test]
    async fn test_grade_mc_card_at_partial_multi_select_pick_is_still_wrong() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let tmp = tempdir().unwrap();
        let path = tmp.path().join("a.md");
        std::fs::write(&path, "Q ::\n- [x] a\n- [x] b\n- [ ] c\n").unwrap();
        let path_str = path.to_string_lossy().into_owned();
        let ws = tmp.path().to_string_lossy().into_owned();
        index_note_at(
            &path_str,
            &ws,
            &std::fs::read_to_string(&path).unwrap(),
            &pool,
        )
        .await
        .unwrap();

        let result = grade_mc_card_at(&path_str, 0, &[0], &ws, &pool, None)
            .await
            .unwrap();

        assert_eq!(result.correct, vec![0, 1]);
        let rewritten = std::fs::read_to_string(&path).unwrap();
        assert!(rewritten.contains("grade=again")); // no prior grade -> Hard baseline -> incorrect -> Again
    }

    #[tokio::test]
    async fn test_grade_mc_card_at_reordered_picks_still_match() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let tmp = tempdir().unwrap();
        let path = tmp.path().join("a.md");
        std::fs::write(&path, "Q ::\n- [x] a\n- [x] b\n- [ ] c\n").unwrap();
        let path_str = path.to_string_lossy().into_owned();
        let ws = tmp.path().to_string_lossy().into_owned();
        index_note_at(
            &path_str,
            &ws,
            &std::fs::read_to_string(&path).unwrap(),
            &pool,
        )
        .await
        .unwrap();

        let result = grade_mc_card_at(&path_str, 0, &[1, 0], &ws, &pool, None)
            .await
            .unwrap();

        assert!(std::fs::read_to_string(&path)
            .unwrap()
            .contains("grade=good"));
        assert_eq!(result.correct, vec![0, 1]);
    }

    #[tokio::test]
    async fn test_grade_mc_card_at_missing_note_purges_its_stale_card() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        index_note_at("/ws/gone.md", "/ws", "Q ::\n- [x] a\n", &pool)
            .await
            .unwrap();

        let result = grade_mc_card_at("/ws/gone.md", 0, &[0], "/ws", &pool, None).await;

        assert!(result.is_err());
        let due = db::notes::due_cards(&pool, Some("/ws"), "9999-12-31")
            .await
            .unwrap();
        assert!(due.is_empty());
    }

    #[test]
    fn test_rewrite_title_replaces_the_first_heading_and_keeps_its_depth() {
        let content = "intro line\n## Old Title\nbody text\n## Old Title again\n";
        assert_eq!(
            rewrite_title(content, "New Title"),
            "intro line\n## New Title\nbody text\n## Old Title again\n"
        );
    }

    #[test]
    fn test_rewrite_title_prepends_a_heading_when_none_exists() {
        assert_eq!(
            rewrite_title("just a line of text", "New Title"),
            "# New Title\n\njust a line of text"
        );
    }

    #[test]
    fn test_rewrite_links_matches_case_insensitively_and_tolerates_inner_whitespace() {
        let content = "See [[big o notation]] and [[ Big O Notation ]] again.";
        assert_eq!(
            rewrite_links(content, "Big O Notation", "Asymptotic Notation").unwrap(),
            "See [[Asymptotic Notation]] and [[Asymptotic Notation]] again."
        );
    }

    #[test]
    fn test_rewrite_links_leaves_a_different_title_untouched() {
        let content = "See [[Dijkstra]].";
        assert_eq!(
            rewrite_links(content, "Big O Notation", "Asymptotic Notation").unwrap(),
            content
        );
    }

    #[test]
    fn test_rewrite_tag_renames_matching_hashtags_case_insensitively() {
        let content = "Notes on #CS101 today. Revisit #cs101 before the exam.";
        assert_eq!(
            rewrite_tag(content, "cs101", "cs201").unwrap(),
            "Notes on #cs201 today. Revisit #cs201 before the exam."
        );
    }

    #[test]
    fn test_rewrite_tag_leaves_a_different_tag_untouched() {
        let content = "See #dynamic-programming for context.";
        assert_eq!(
            rewrite_tag(content, "recursion", "iteration").unwrap(),
            content
        );
    }

    #[test]
    fn test_rewrite_tag_does_not_match_a_longer_tag_sharing_a_prefix() {
        let content = "#cs is not the same tag as #cs101.";
        assert_eq!(
            rewrite_tag(content, "cs", "cs201").unwrap(),
            "#cs201 is not the same tag as #cs101."
        );
    }

    #[test]
    fn test_rewrite_tag_ignores_fenced_code() {
        let content = "```c\n#include <stdio.h>\n```\nSee #include for context.";
        assert_eq!(
            rewrite_tag(content, "include", "import").unwrap(),
            "```c\n#include <stdio.h>\n```\nSee #import for context."
        );
    }

    #[test]
    fn test_rewrite_tag_ignores_inline_code() {
        let content = "Use `#define` for macros, but #define is also a real tag here.";
        assert_eq!(
            rewrite_tag(content, "define", "macro").unwrap(),
            "Use `#define` for macros, but #macro is also a real tag here."
        );
    }

    #[tokio::test]
    async fn test_reindex_note_picks_up_pdf_sidecar_search_text() {
        // Pages-mode notes hold only `pdf-page` blocks — the PDF's own text
        // lives solely in the `.pdf` sidecar `import_pdf_pages` writes
        // (issue #33). This confirms `index_note_at` finds it there.
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let note = tmp.path().join("Lecture 7.md");
        let content = "# Lecture 7\n\n```pdf-page\n{\"src\":\"page-0.png\"}\n```\n";
        std::fs::write(&note, content).unwrap();

        let sidecar = tmp.path().join("Lecture 7.pdf");
        std::fs::create_dir_all(&sidecar).unwrap();
        std::fs::write(sidecar.join("text.txt"), "quicksort partitioning").unwrap();

        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        index_note_at(&note.to_string_lossy(), &ws, content, &pool)
            .await
            .unwrap();

        let results = db::notes::search_notes(
            &pool,
            Some(&ws),
            Some("quicksort"),
            None,
            None,
            None,
            None,
            SearchPaging {
                sort: SearchSort::Relevance,
                limit: 20,
                offset: 0,
            },
        )
        .await
        .unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].path, note.to_string_lossy());
    }

    #[tokio::test]
    async fn test_scan_indexes_tasks_of_notes_never_saved_here() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let note = tmp.path().join("Pulled.md");
        std::fs::write(&note, "# Pulled\n\n- [ ] from another machine\n").unwrap();
        let meta = NoteMetadata {
            id: "id".into(),
            title: "Pulled".into(),
            path: note.to_string_lossy().into_owned(),
            workspace: ws.clone(),
            updated_at: 1000,
        };

        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        db::notes::index_note(&pool, &meta).await.unwrap();
        assert!(db::notes::open_tasks(&pool, &ws).await.unwrap().is_empty());

        index_unindexed_notes(std::slice::from_ref(&meta), &ws, &pool)
            .await
            .unwrap();
        let open = db::notes::open_tasks(&pool, &ws).await.unwrap();
        assert_eq!(open.len(), 1);
        assert_eq!(open[0].text, "from another machine");

        std::fs::write(&note, "# Pulled\n\n- [ ] a\n- [ ] b\n").unwrap();
        index_unindexed_notes(std::slice::from_ref(&meta), &ws, &pool)
            .await
            .unwrap();
        assert_eq!(
            db::notes::open_tasks(&pool, &ws).await.unwrap().len(),
            1,
            "a note already indexed at or after its mtime is not re-read"
        );

        let newer = NoteMetadata {
            updated_at: i64::MAX,
            ..meta
        };
        index_unindexed_notes(&[newer], &ws, &pool).await.unwrap();
        assert_eq!(db::notes::open_tasks(&pool, &ws).await.unwrap().len(), 2);
    }

    #[tokio::test]
    async fn test_reindex_note_picks_up_diagram_text_elements() {
        // A diagram's typed labels live in the `.excalidraw` JSON the
        // ```diagram block's jsonSrc points at, not in the note's own
        // Markdown (issue #41). This confirms `index_note_at` finds them.
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let note = tmp.path().join("Lecture 7.md");
        let sidecar = tmp.path().join("Lecture 7.diagrams");
        std::fs::create_dir_all(&sidecar).unwrap();
        let json_path = sidecar.join("diagram-1.excalidraw");
        std::fs::write(
            &json_path,
            r#"{"elements":[{"type":"text","text":"deterministic finite automaton"},{"type":"rectangle"}]}"#,
        )
        .unwrap();

        let json_src = json_path.to_string_lossy().replace('\\', "\\\\");
        let content = format!(
            "# Lecture 7\n\n```diagram\n{{\"jsonSrc\":\"{json_src}\",\"svgSrc\":\"x\",\"width\":700,\"height\":500}}\n```\n"
        );
        std::fs::write(&note, &content).unwrap();

        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        index_note_at(&note.to_string_lossy(), &ws, &content, &pool)
            .await
            .unwrap();

        let results = db::notes::search_notes(
            &pool,
            Some(&ws),
            Some("automaton"),
            None,
            None,
            None,
            None,
            SearchPaging {
                sort: SearchSort::Relevance,
                limit: 20,
                offset: 0,
            },
        )
        .await
        .unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].path, note.to_string_lossy());
    }

    #[tokio::test]
    async fn test_rename_note_at_rewrites_inbound_links_and_reindexes_both_notes() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let target = tmp.path().join("target.md");
        let source = tmp.path().join("source.md");
        std::fs::write(&target, "# Big O Notation\nWhat it means.\n").unwrap();
        std::fs::write(&source, "# Source\nSee [[Big O Notation]] for details.\n").unwrap();

        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        index_note_at(
            &target.to_string_lossy(),
            &ws,
            "# Big O Notation\nWhat it means.\n",
            &pool,
        )
        .await
        .unwrap();
        index_note_at(
            &source.to_string_lossy(),
            &ws,
            "# Source\nSee [[Big O Notation]] for details.\n",
            &pool,
        )
        .await
        .unwrap();

        let meta = rename_note_at(&target.to_string_lossy(), "Asymptotic Notation", &ws, &pool)
            .await
            .unwrap();

        assert_eq!(meta.title, "Asymptotic Notation");
        // The rename moves the file to match the new title — same as a
        // drag-and-drop move — so the old filename shouldn't survive it.
        assert_eq!(
            meta.path,
            tmp.path().join("Asymptotic Notation.md").to_string_lossy()
        );
        assert!(!target.exists());
        assert_eq!(
            std::fs::read_to_string(&meta.path).unwrap(),
            "# Asymptotic Notation\nWhat it means.\n"
        );
        assert_eq!(
            std::fs::read_to_string(&source).unwrap(),
            "# Source\nSee [[Asymptotic Notation]] for details.\n"
        );

        let old_backlinks = db::notes::backlinks_for(&pool, &ws, &target.to_string_lossy())
            .await
            .unwrap();
        assert!(old_backlinks.is_empty());
        let new_backlinks = db::notes::backlinks_for(&pool, &ws, &meta.path)
            .await
            .unwrap();
        assert_eq!(new_backlinks.len(), 1);
        assert_eq!(new_backlinks[0].path, source.to_string_lossy());
    }

    #[tokio::test]
    async fn test_rename_note_at_leaves_a_same_titled_notes_inbound_links_alone() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        for dir in ["A", "B"] {
            std::fs::create_dir(tmp.path().join(dir)).unwrap();
        }
        let sheet_a = tmp.path().join("A").join("Sheet 01.md");
        let sheet_b = tmp.path().join("B").join("Sheet 01.md");
        let source = tmp.path().join("source.md");
        let notes = [
            (
                &sheet_a,
                "# Sheet 01
",
            ),
            (
                &sheet_b,
                "# Sheet 01
",
            ),
            (
                &source,
                "# Source
[[A/Sheet 01#Q1|first]] and [[B/Sheet 01]]
",
            ),
        ];
        for (path, content) in notes {
            std::fs::write(path, content).unwrap();
            index_note_at(&path.to_string_lossy(), &ws, content, &pool)
                .await
                .unwrap();
        }

        rename_note_at(&sheet_b.to_string_lossy(), "Sheet 02", &ws, &pool)
            .await
            .unwrap();

        assert_eq!(
            std::fs::read_to_string(&source).unwrap(),
            "# Source
[[A/Sheet 01#Q1|first]] and [[B/Sheet 02]]
"
        );
    }

    #[tokio::test]
    async fn test_rename_note_at_leaves_an_unrelated_note_untouched() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let target = tmp.path().join("target.md");
        let other = tmp.path().join("other.md");
        std::fs::write(&target, "# Old Title\nbody\n").unwrap();
        std::fs::write(&other, "# Other\nSee [[Something Else]].\n").unwrap();

        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        index_note_at(&target.to_string_lossy(), &ws, "# Old Title\nbody\n", &pool)
            .await
            .unwrap();
        index_note_at(
            &other.to_string_lossy(),
            &ws,
            "# Other\nSee [[Something Else]].\n",
            &pool,
        )
        .await
        .unwrap();

        rename_note_at(&target.to_string_lossy(), "New Title", &ws, &pool)
            .await
            .unwrap();

        assert_eq!(
            std::fs::read_to_string(&other).unwrap(),
            "# Other\nSee [[Something Else]].\n"
        );
    }

    #[tokio::test]
    async fn test_rename_tag_at_rewrites_every_tagged_note_and_reindexes_it() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let tagged = tmp.path().join("tagged.md");
        let other = tmp.path().join("other.md");
        let tagged_content = "# Tagged\nStudy #agorithms tonight.\n";
        let other_content = "# Other\nNo relevant tags here.\n";
        std::fs::write(&tagged, tagged_content).unwrap();
        std::fs::write(&other, other_content).unwrap();

        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        index_note_at(&tagged.to_string_lossy(), &ws, tagged_content, &pool)
            .await
            .unwrap();
        index_note_at(&other.to_string_lossy(), &ws, other_content, &pool)
            .await
            .unwrap();

        let renamed = rename_tag_at("agorithms", "algorithms", &ws, &pool)
            .await
            .unwrap();

        assert_eq!(renamed, 1);
        assert_eq!(
            std::fs::read_to_string(&tagged).unwrap(),
            "# Tagged\nStudy #algorithms tonight.\n"
        );
        assert_eq!(std::fs::read_to_string(&other).unwrap(), other_content);

        let tags = db::notes::list_tags(&pool, &ws).await.unwrap();
        assert!(!tags.iter().any(|t| t.eq_ignore_ascii_case("agorithms")));
        assert!(tags.iter().any(|t| t.eq_ignore_ascii_case("algorithms")));
    }

    #[tokio::test]
    async fn test_rename_note_at_moves_every_sidecar_with_the_file() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        let ws = root.to_string_lossy().into_owned();
        std::fs::write(root.join("note.md"), "# Note").unwrap();
        for suffix in ["ink", "pdf", "diagrams", "assets"] {
            let dir = root.join(format!("note.{suffix}"));
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(dir.join("child"), "content").unwrap();
        }

        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let old_path = root.join("note.md").to_string_lossy().into_owned();
        index_note_at(&old_path, &ws, "# Note", &pool)
            .await
            .unwrap();

        let meta = rename_note_at(&old_path, "Renamed", &ws, &pool)
            .await
            .unwrap();

        assert!(std::path::Path::new(&meta.path).exists());
        assert!(!root.join("note.md").exists());
        for suffix in ["ink", "pdf", "diagrams", "assets"] {
            assert!(
                root.join(format!("Renamed.{suffix}"))
                    .join("child")
                    .exists(),
                "Renamed.{suffix} must travel with the note"
            );
            assert!(
                !root.join(format!("note.{suffix}")).exists(),
                "note.{suffix} must not be left behind"
            );
        }
        let notes = db::notes::list_by_workspace(&pool, &ws).await.unwrap();
        assert_eq!(notes[0].path, meta.path);
    }

    #[tokio::test]
    async fn test_rename_note_at_rewrites_sidecar_links_in_its_own_content() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        let ws = root.to_string_lossy().into_owned();
        std::fs::create_dir_all(root.join("Old Note.assets")).unwrap();
        let content = concat!(
            "# Old Note\n",
            "![fig](Old%20Note.assets/image-1.png)\n",
            "```ink\n{\"src\":\"Old Note.ink/a.svg\",\"width\":700,\"height\":400}\n```\n",
        );
        std::fs::write(root.join("Old Note.md"), content).unwrap();

        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let old_path = root.join("Old Note.md").to_string_lossy().into_owned();
        index_note_at(&old_path, &ws, content, &pool).await.unwrap();

        let meta = rename_note_at(&old_path, "New Note", &ws, &pool)
            .await
            .unwrap();

        let new_content = std::fs::read_to_string(&meta.path).unwrap();
        assert!(
            new_content.contains("New%20Note.assets/image-1.png"),
            "image link must follow the rename: {new_content}"
        );
        assert!(
            new_content.contains("\"src\":\"New Note.ink/a.svg\""),
            "ink embed link must follow the rename: {new_content}"
        );
    }

    #[tokio::test]
    async fn test_rename_note_at_rejects_a_name_already_taken() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        let ws = root.to_string_lossy().into_owned();
        std::fs::write(root.join("note.md"), "# Old Title").unwrap();
        std::fs::write(root.join("Taken.md"), "# Survivor").unwrap();

        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let old_path = root.join("note.md").to_string_lossy().into_owned();
        index_note_at(&old_path, &ws, "# Old Title", &pool)
            .await
            .unwrap();

        let result = rename_note_at(&old_path, "Taken", &ws, &pool).await;

        assert!(result.is_err());
        assert!(root.join("note.md").exists(), "source note must stay put");
        assert_eq!(
            std::fs::read_to_string(root.join("Taken.md")).unwrap(),
            "# Survivor",
            "existing note at the destination must not be overwritten"
        );
    }

    async fn seed_formula_fixture(tmp: &std::path::Path, ws: &str, pool: &DbPool) {
        let a = tmp.join("CS101").join("a.md");
        let b = tmp.join("CS102").join("b.md");
        std::fs::create_dir_all(a.parent().unwrap()).unwrap();
        std::fs::create_dir_all(b.parent().unwrap()).unwrap();

        let a_content = "# Analysis\n## Eigenvalues\n$$Av = \\lambda v$$\n\n$$Av = \\lambda v$$\n";
        let b_content = "# Networks\n$$Av = \\lambda v$$\n$$E=mc^2$$\n";
        std::fs::write(&a, a_content).unwrap();
        std::fs::write(&b, b_content).unwrap();

        index_note_at(&a.to_string_lossy(), ws, a_content, pool)
            .await
            .unwrap();
        index_note_at(&b.to_string_lossy(), ws, b_content, pool)
            .await
            .unwrap();
        db::notes::set_tags(pool, &a.to_string_lossy(), &["calc2".to_string()])
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn test_generate_formula_sheet_at_dedupes_and_groups_by_note_and_heading() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        seed_formula_fixture(tmp.path(), &ws, &pool).await;

        let meta = generate_formula_sheet_at(&ws, None, None, &pool)
            .await
            .unwrap();

        assert_eq!(meta.title, "Formula Sheet");
        let body = std::fs::read_to_string(&meta.path).unwrap();
        assert_eq!(
            body,
            "# Formula Sheet\n\n## Analysis\n\n### Eigenvalues\n\n$\nAv = \\lambda v\n$\n\n## Networks\n\n$\nE=mc^2\n$\n"
        );
    }

    #[tokio::test]
    async fn test_generate_formula_sheet_at_includes_numbered_callouts() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();

        let note = tmp.path().join("c.md");
        let content = "# Analysis\n## Fixed Points\n> [!THEOREM 3.2] Banach\n> Every contraction has one.\n\n$$E=mc^2$$\n";
        std::fs::write(&note, content).unwrap();
        index_note_at(&note.to_string_lossy(), &ws, content, &pool)
            .await
            .unwrap();

        let meta = generate_formula_sheet_at(&ws, None, None, &pool)
            .await
            .unwrap();

        let body = std::fs::read_to_string(&meta.path).unwrap();
        assert_eq!(
            body,
            "# Formula Sheet\n\n## Analysis\n\n### Fixed Points\n\n$\nE=mc^2\n$\n\n## Definitions & Theorems\n\n### Analysis\n\n#### Fixed Points\n\n> [!THEOREM 3.2] Banach\n> Every contraction has one.\n"
        );
    }

    #[tokio::test]
    async fn test_generate_formula_sheet_at_filters_by_folder() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        seed_formula_fixture(tmp.path(), &ws, &pool).await;

        let meta = generate_formula_sheet_at(&ws, Some("CS102"), None, &pool)
            .await
            .unwrap();

        assert_eq!(meta.title, "Formula Sheet - CS102");
        let body = std::fs::read_to_string(&meta.path).unwrap();
        assert_eq!(
            body,
            "# Formula Sheet - CS102\n\n## Networks\n\n$\nAv = \\lambda v\n$\n\n$\nE=mc^2\n$\n"
        );
    }

    #[tokio::test]
    async fn test_generate_formula_sheet_at_filters_by_tag() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        seed_formula_fixture(tmp.path(), &ws, &pool).await;

        let meta = generate_formula_sheet_at(&ws, None, Some("calc2"), &pool)
            .await
            .unwrap();

        assert_eq!(meta.title, "Formula Sheet - calc2");
        let body = std::fs::read_to_string(&meta.path).unwrap();
        assert_eq!(
            body,
            "# Formula Sheet - calc2\n\n## Analysis\n\n### Eigenvalues\n\n$\nAv = \\lambda v\n$\n"
        );
    }

    #[tokio::test]
    async fn test_generate_formula_sheet_at_refuses_to_overwrite_an_existing_file() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        seed_formula_fixture(tmp.path(), &ws, &pool).await;
        let existing = tmp.path().join("Formula Sheet.md");
        std::fs::write(&existing, "pre-existing content").unwrap();

        let result = generate_formula_sheet_at(&ws, None, None, &pool).await;

        assert!(result.is_err());
        assert_eq!(
            std::fs::read_to_string(&existing).unwrap(),
            "pre-existing content"
        );
    }

    #[tokio::test]
    async fn test_generate_formula_sheet_at_skips_a_note_whose_file_no_longer_exists_on_disk() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        seed_formula_fixture(tmp.path(), &ws, &pool).await;

        // A stale index row: indexed, but the file is since gone — the shape
        // index.db can end up in when a note is deleted outside the app
        // (matches `reindex_from_disk`'s own read-failure handling, which
        // also treats a missing file as "gone," not an error).
        let gone = tmp.path().join("CS103").join("gone.md");
        std::fs::create_dir_all(gone.parent().unwrap()).unwrap();
        std::fs::write(&gone, "# Gone\n$$stale$$\n").unwrap();
        index_note_at(&gone.to_string_lossy(), &ws, "# Gone\n$$stale$$\n", &pool)
            .await
            .unwrap();
        std::fs::remove_file(&gone).unwrap();

        let meta = generate_formula_sheet_at(&ws, None, None, &pool)
            .await
            .unwrap();

        let body = std::fs::read_to_string(&meta.path).unwrap();
        assert!(!body.contains("stale"));
        assert!(body.contains("Av = \\lambda v"));
    }

    #[test]
    fn test_extract_solutions_pairs_each_solution_with_its_task() {
        let content = "# Sheet 3\n\n## Task 1\n\nProve it.\n\n### Solution\n\nBy induction.\n\n#### Step\n\nBase case.\n\n## Task 2\n\n### Solution\n\nTrivial.\n";
        assert_eq!(
            extract_solutions(content),
            vec![
                (
                    Some("Task 1".to_string()),
                    "By induction.\n\n#### Step\n\nBase case.".to_string()
                ),
                (Some("Task 2".to_string()), "Trivial.".to_string()),
            ]
        );
    }

    #[test]
    fn test_extract_solutions_skips_empty_and_ink_or_diagram_only_solutions() {
        let content = "## Task 1\n\n### Solution\n\n## Task 2\n\n### Solution\n\n![Drawing](N.ink/a.svg#ink=700x400)\n\n```diagram\n{\"svgSrc\":\"N.diagrams/d.svg\"}\n```\n\n## Task 3\n\n### Solution\n\nText.\n\n![Drawing](N.ink/b.svg#ink=700x400)\n";
        assert_eq!(
            extract_solutions(content),
            vec![(Some("Task 3".to_string()), "Text.".to_string())]
        );
    }

    #[test]
    fn test_extract_solutions_ignores_headings_inside_code_fences() {
        let content = "## Task 1\n\n### Solution\n\n```md\n## not a heading\n```\n\nDone.\n";
        assert_eq!(
            extract_solutions(content),
            vec![(
                Some("Task 1".to_string()),
                "```md\n## not a heading\n```\n\nDone.".to_string()
            )]
        );
    }

    #[tokio::test]
    async fn test_generate_solutions_sheet_at_groups_by_note_and_task() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        let note = tmp.path().join("sheet.md");
        let content = "# Sheet 1\n\n## Task 1\n\nQ\n\n### Solution\n\nA1\n\n## Task 2\n\n### Solution\n\nA2\n";
        std::fs::write(&note, content).unwrap();
        index_note_at(&note.to_string_lossy(), &ws, content, &pool)
            .await
            .unwrap();

        let meta = generate_solutions_sheet_at(&ws, None, None, &pool)
            .await
            .unwrap();

        assert_eq!(meta.title, "Solutions");
        assert_eq!(
            std::fs::read_to_string(&meta.path).unwrap(),
            "# Solutions\n\n## Sheet 1\n\n### Task 1\n\nA1\n\n### Task 2\n\nA2\n"
        );
    }
}

#[cfg(test)]
mod folder_tests {
    use super::*;
    use crate::db::notes::index_note as db_index_note;
    use crate::db::schema::run_migrations;
    use tempfile::tempdir;

    // max_connections(1): an unbounded pool against `:memory:` hands out a
    // fresh, empty database per connection, so a query can silently miss the
    // migrations run_migrations just applied on a different one — see the
    // matching comment on db::notes::tests::make_pool for the full story.
    async fn make_pool() -> DbPool {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        run_migrations(&pool).await.unwrap();
        pool
    }

    fn paging() -> crate::models::SearchPaging {
        crate::models::SearchPaging {
            sort: crate::models::SearchSort::Relevance,
            limit: 10,
            offset: 0,
        }
    }

    #[tokio::test]
    async fn test_index_note_at_stores_properties_json_and_parse_error() {
        let pool = make_pool().await;
        index_note_at("/ws/a.md", "/ws", "---\nstatus: todo\n---\n# A\n", &pool)
            .await
            .unwrap();
        index_note_at("/ws/b.md", "/ws", "---\nstatus: [oops\n---\n# B\n", &pool)
            .await
            .unwrap();
        let mut rows = db::properties::all_properties(&pool, "/ws").await.unwrap();
        rows.sort();
        assert_eq!(rows[0].1, r#"{"status":"todo"}"#);
        assert_eq!(rows[0].2, None);
        assert_eq!(rows[1].1, "{}");
        assert!(rows[1].2.is_some());
    }

    #[tokio::test]
    async fn test_frontmatter_tags_merge_for_list_and_comma_string_but_not_tag_or_capital_tags_keys(
    ) {
        let pool = make_pool().await;
        for (name, content) in [
            ("flow", "---\ntags: [Calc, x]\n---\n# A #body\n"),
            ("comma", "---\ntags: one, two\n---\n# B\n"),
            ("block", "---\ntags:\n  - l1\n  - l2\n---\n# C\n"),
            ("wrongkey", "---\ntag: nope\nTags: nope2\n---\n# D\n"),
        ] {
            index_note_at(&format!("/ws/{name}.md"), "/ws", content, &pool)
                .await
                .unwrap();
        }
        let all = db::notes::all_note_tags(&pool, "/ws").await.unwrap();
        let tags_of = |name: &str| {
            let mut t: Vec<String> = all
                .iter()
                .filter(|(p, _)| p == &format!("/ws/{name}.md"))
                .map(|(_, t)| t.clone())
                .collect();
            t.sort();
            t
        };
        assert_eq!(tags_of("flow"), vec!["Calc", "body", "x"]);
        assert_eq!(tags_of("comma"), vec!["one", "two"]);
        assert_eq!(tags_of("block"), vec!["l1", "l2"]);
        assert!(tags_of("wrongkey").is_empty());
    }

    #[tokio::test]
    async fn test_bracket_links_in_property_values_become_outgoing_links_and_backlinks() {
        let pool = make_pool().await;
        let content = "---\nrelated: \"[[Target]]\"\nmore:\n  - \"[[Other|alias]]\"\n# [[Comment Link]]\n---\n# S\n";
        index_note_at("/ws/s.md", "/ws", content, &pool)
            .await
            .unwrap();
        for title in ["Target", "Other", "Comment Link"] {
            index_note_at(
                &format!("/ws/{title}.md"),
                "/ws",
                &format!(
                    "# {title}
"
                ),
                &pool,
            )
            .await
            .unwrap();
        }
        for title in ["Target", "Other"] {
            let back = db::notes::backlinks_for(&pool, "/ws", &format!("/ws/{title}.md"))
                .await
                .unwrap();
            assert_eq!(back.len(), 1, "{title}");
        }
        assert!(
            db::notes::backlinks_for(&pool, "/ws", "/ws/Comment Link.md")
                .await
                .unwrap()
                .is_empty()
        );
    }

    #[tokio::test]
    async fn test_property_values_are_fts_searchable_but_keys_are_not() {
        let pool = make_pool().await;
        index_note_at(
            "/ws/t.md",
            "/ws",
            "---\nstatus: inprogressword\n---\n# T\n",
            &pool,
        )
        .await
        .unwrap();
        let ws = Some("/ws");
        let by_value = db::notes::search_notes(
            &pool,
            ws,
            Some("inprogressword"),
            None,
            None,
            None,
            None,
            paging(),
        )
        .await
        .unwrap();
        assert_eq!(by_value.len(), 1);
        let by_key =
            db::notes::search_notes(&pool, ws, Some("status"), None, None, None, None, paging())
                .await
                .unwrap();
        assert!(by_key.is_empty());
    }

    #[tokio::test]
    async fn test_note_only_commands_refuse_a_canvas_and_leave_it_untouched() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let canvas = tmp.path().join("map.canvas");
        std::fs::write(&canvas, "{\"nodes\":[]}").unwrap();
        std::fs::create_dir_all(tmp.path().join("Dest")).unwrap();
        let path = canvas.to_string_lossy().into_owned();
        let pool = make_pool().await;

        assert!(rename_note_at(&path, "Renamed", &ws, &pool).await.is_err());
        let dest = tmp.path().join("Dest").to_string_lossy().into_owned();
        assert!(move_note_at(&path, &dest, &pool).await.is_err());
        assert!(duplicate_note_at(&path, &ws, &pool).await.is_err());

        assert_eq!(std::fs::read_to_string(&canvas).unwrap(), "{\"nodes\":[]}");
        assert!(!tmp.path().join("Renamed.md").exists());
        assert!(!tmp.path().join("Dest/map.canvas").exists());
        assert!(db::notes::list_by_workspace(&pool, &ws)
            .await
            .unwrap()
            .is_empty());
    }

    #[tokio::test]
    async fn test_list_templates_at_missing_folder_is_an_empty_list_not_an_error() {
        let tmp = tempdir().unwrap();
        let templates = list_templates_at(&tmp.path().to_string_lossy())
            .await
            .unwrap();
        assert!(templates.is_empty());
    }

    #[tokio::test]
    async fn test_list_templates_at_lists_only_markdown_files() {
        let tmp = tempdir().unwrap();
        let dir = tmp.path().join("templates");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("Exercise Sheet.md"), "# {{course}}").unwrap();
        std::fs::write(dir.join("notes.txt"), "not a template").unwrap();

        let templates = list_templates_at(&tmp.path().to_string_lossy())
            .await
            .unwrap();

        assert_eq!(templates.len(), 1);
        assert_eq!(templates[0].name, "Exercise Sheet");
    }

    #[tokio::test]
    async fn test_seed_default_templates_at_writes_the_exercise_sheet_template() {
        let tmp = tempdir().unwrap();
        let workspace = tmp.path().to_string_lossy().into_owned();

        let created = seed_default_templates_at(&workspace).await.unwrap();

        assert_eq!(created.len(), 1);
        assert_eq!(created[0].name, "Exercise Sheet");
        let content =
            std::fs::read_to_string(tmp.path().join("templates/Exercise Sheet.md")).unwrap();
        assert!(content.contains("{{course}}"));
        assert!(content.contains("## Task 1"));
    }

    // Mirrors the scaffold-notes "top up, don't replace" guarantee: a template
    // the user has since edited must survive re-running the seed command.
    #[tokio::test]
    async fn test_seed_default_templates_at_never_overwrites_an_edited_template() {
        let tmp = tempdir().unwrap();
        let workspace = tmp.path().to_string_lossy().into_owned();
        seed_default_templates_at(&workspace).await.unwrap();
        let path = tmp.path().join("templates/Exercise Sheet.md");
        std::fs::write(&path, "# my own edits").unwrap();

        let created = seed_default_templates_at(&workspace).await.unwrap();

        assert!(created.is_empty());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "# my own edits");
    }

    #[tokio::test]
    async fn test_create_note_file_with_content_writes_the_given_content_verbatim() {
        let tmp = tempdir().unwrap();

        let path = create_note_file_with_content(
            &tmp.path().to_string_lossy(),
            "Blatt 4",
            "# Analysis — Blatt 4\n\n## Task 1\n",
        )
        .await
        .unwrap();

        assert_eq!(path, tmp.path().join("Blatt 4.md"));
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "# Analysis — Blatt 4\n\n## Task 1\n"
        );
    }

    #[tokio::test]
    async fn test_create_note_file_with_content_refuses_to_overwrite_an_existing_note() {
        let tmp = tempdir().unwrap();
        std::fs::write(tmp.path().join("Blatt 4.md"), "# real work").unwrap();

        let result =
            create_note_file_with_content(&tmp.path().to_string_lossy(), "Blatt 4", "# new").await;

        assert!(result.is_err());
        assert_eq!(
            std::fs::read_to_string(tmp.path().join("Blatt 4.md")).unwrap(),
            "# real work"
        );
    }

    #[test]
    fn test_templates_dir_is_not_scanned_as_notes() {
        assert!(is_excluded_dir("templates"));
    }

    #[tokio::test]
    async fn test_create_folder_at_creates_directory() {
        let tmp = tempdir().unwrap();
        let parent = tmp.path().to_string_lossy().into_owned();
        let path = create_folder_at(&parent, "Course101").await.unwrap();
        assert!(std::path::Path::new(&path).is_dir());
    }

    #[tokio::test]
    async fn test_create_folder_at_rejects_names_that_leave_the_parent() {
        let tmp = tempdir().unwrap();
        let parent = tmp.path().to_string_lossy().into_owned();
        for name in ["", "..", "a/b", "../escape", "a\\b"] {
            assert!(create_folder_at(&parent, name).await.is_err(), "{name:?}");
        }
    }

    #[tokio::test]
    async fn test_rename_folder_at_moves_dir_and_updates_notes() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        let old_dir = root.join("Old");
        std::fs::create_dir_all(&old_dir).unwrap();
        std::fs::write(old_dir.join("note.md"), "# Note").unwrap();

        let pool = make_pool().await;
        let old_note_path = old_dir.join("note.md").to_string_lossy().into_owned();
        db_index_note(
            &pool,
            &NoteMetadata {
                id: "a".into(),
                title: "Note".into(),
                path: old_note_path,
                workspace: root.to_string_lossy().into_owned(),
                updated_at: 1000,
            },
        )
        .await
        .unwrap();

        let new_dir = root.join("New").to_string_lossy().into_owned();
        rename_folder_at(&old_dir.to_string_lossy(), &new_dir, &pool)
            .await
            .unwrap();

        assert!(std::path::Path::new(&new_dir).join("note.md").exists());
        let notes = db::notes::list_by_workspace(&pool, &root.to_string_lossy())
            .await
            .unwrap();
        let expected = std::path::Path::new(&new_dir)
            .join("note.md")
            .to_string_lossy()
            .into_owned();
        assert_eq!(notes[0].path, expected);
    }

    #[tokio::test]
    async fn test_rename_folder_at_rejects_existing_destination() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        let old_dir = root.join("Old");
        let new_dir = root.join("New");
        std::fs::create_dir_all(&old_dir).unwrap();
        std::fs::write(old_dir.join("note.md"), "# Old").unwrap();
        std::fs::create_dir_all(&new_dir).unwrap();
        std::fs::write(new_dir.join("note.md"), "# Survivor").unwrap();

        let pool = make_pool().await;
        let result = rename_folder_at(
            &old_dir.to_string_lossy(),
            &new_dir.to_string_lossy(),
            &pool,
        )
        .await;

        assert!(result.is_err());
        assert_eq!(
            std::fs::read_to_string(new_dir.join("note.md")).unwrap(),
            "# Survivor",
            "existing note at the destination must not be overwritten"
        );
    }

    #[tokio::test]
    async fn test_move_note_at_moves_file_and_every_sidecar() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        let src_dir = root.join("Src");
        let dest_dir = root.join("Dest");
        std::fs::create_dir_all(&src_dir).unwrap();
        std::fs::create_dir_all(&dest_dir).unwrap();
        std::fs::write(src_dir.join("note.md"), "# Note").unwrap();
        for suffix in ["ink", "pdf", "diagrams", "assets"] {
            let dir = src_dir.join(format!("note.{suffix}"));
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(dir.join("child"), "content").unwrap();
        }

        let pool = make_pool().await;
        let old_path = src_dir.join("note.md").to_string_lossy().into_owned();
        db_index_note(
            &pool,
            &NoteMetadata {
                id: "a".into(),
                title: "Note".into(),
                path: old_path.clone(),
                workspace: root.to_string_lossy().into_owned(),
                updated_at: 1000,
            },
        )
        .await
        .unwrap();

        let new_path = move_note_at(&old_path, &dest_dir.to_string_lossy(), &pool)
            .await
            .unwrap();

        assert!(std::path::Path::new(&new_path).exists());
        assert!(!src_dir.join("note.md").exists());
        for suffix in ["ink", "pdf", "diagrams", "assets"] {
            assert!(
                dest_dir
                    .join(format!("note.{suffix}"))
                    .join("child")
                    .exists(),
                "note.{suffix} must travel with the note"
            );
            assert!(
                !src_dir.join(format!("note.{suffix}")).exists(),
                "note.{suffix} must not be left behind"
            );
        }
        let notes = db::notes::list_by_workspace(&pool, &root.to_string_lossy())
            .await
            .unwrap();
        assert_eq!(notes[0].path, new_path);
    }

    #[tokio::test]
    async fn test_duplicate_note_at_copies_sidecars_and_rewrites_their_links() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        let ws = root.to_string_lossy().into_owned();
        std::fs::write(
            root.join("Lecture.md"),
            "# Lecture

![fig](Lecture.assets/a%20b.png)

```ink
Lecture.ink/1.svg
```
",
        )
        .unwrap();
        for suffix in ["ink", "pdf", "diagrams", "assets"] {
            let dir = root.join(format!("Lecture.{suffix}"));
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(dir.join("child"), "content").unwrap();
        }

        let pool = make_pool().await;
        let path = root.join("Lecture.md").to_string_lossy().into_owned();
        let copy = duplicate_note_at(&path, &ws, &pool).await.unwrap();

        assert_eq!(copy.title, "Lecture copy");
        assert!(copy.path.ends_with("Lecture copy.md"));
        let body = std::fs::read_to_string(&copy.path).unwrap();
        assert!(body.starts_with(
            "# Lecture copy
"
        ));
        assert!(body.contains("Lecture%20copy.assets/") || body.contains("Lecture copy.assets/"));
        assert!(!body.contains("Lecture.assets/") && !body.contains("Lecture.ink/"));
        for suffix in ["ink", "pdf", "diagrams", "assets"] {
            assert!(root
                .join(format!("Lecture copy.{suffix}"))
                .join("child")
                .exists());
            assert!(
                root.join(format!("Lecture.{suffix}"))
                    .join("child")
                    .exists(),
                "the original's sidecars must stay put"
            );
        }
        assert_eq!(
            std::fs::read_to_string(root.join("Lecture.md"))
                .unwrap()
                .lines()
                .next(),
            Some("# Lecture")
        );
        let indexed = db::notes::list_by_workspace(&pool, &ws).await.unwrap();
        assert!(indexed.iter().any(|n| n.path == copy.path));
    }

    #[tokio::test]
    async fn test_free_copy_title_takes_the_next_free_name() {
        let tmp = tempdir().unwrap();
        std::fs::write(tmp.path().join("Note copy.md"), "# Note copy").unwrap();
        std::fs::write(tmp.path().join("Note copy 2.md"), "# Note copy 2").unwrap();

        assert_eq!(
            free_copy_title(tmp.path(), "Note").await.unwrap(),
            "Note copy 3"
        );
    }

    #[test]
    fn require_note_file_refuses_anything_but_an_existing_md_inside_the_workspace() {
        let tmp = tempdir().unwrap();
        let ws = tmp.path().to_string_lossy().into_owned();
        let note = tmp.path().join("a.md");
        let exe = tmp.path().join("run.exe");
        std::fs::write(&note, "# a").unwrap();
        std::fs::write(&exe, "").unwrap();

        assert!(require_note_file(&ws, &note.to_string_lossy()).is_ok());
        assert!(require_note_file(&ws, &exe.to_string_lossy()).is_err());
        assert!(require_note_file(&ws, &tmp.path().join("gone.md").to_string_lossy()).is_err());
        assert!(require_note_file("/elsewhere", &note.to_string_lossy()).is_err());
    }

    #[tokio::test]
    async fn test_move_note_at_rejects_existing_destination() {
        let tmp = tempdir().unwrap();
        let root = tmp.path();
        let src_dir = root.join("Src");
        let dest_dir = root.join("Dest");
        std::fs::create_dir_all(&src_dir).unwrap();
        std::fs::create_dir_all(&dest_dir).unwrap();
        std::fs::write(src_dir.join("note.md"), "# Moving").unwrap();
        std::fs::write(dest_dir.join("note.md"), "# Survivor").unwrap();

        let pool = make_pool().await;
        let old_path = src_dir.join("note.md").to_string_lossy().into_owned();
        let result = move_note_at(&old_path, &dest_dir.to_string_lossy(), &pool).await;

        assert!(result.is_err());
        assert!(
            src_dir.join("note.md").exists(),
            "source note must stay put"
        );
        assert_eq!(
            std::fs::read_to_string(dest_dir.join("note.md")).unwrap(),
            "# Survivor",
            "existing note at the destination must not be overwritten"
        );
    }

    #[tokio::test]
    async fn test_move_note_at_into_own_folder_is_a_noop() {
        let tmp = tempdir().unwrap();
        let note = tmp.path().join("Test.md");
        std::fs::write(&note, "# Stay").unwrap();

        let pool = make_pool().await;
        let path = note.to_string_lossy().into_owned();
        let result = move_note_at(&path, &tmp.path().to_string_lossy(), &pool)
            .await
            .unwrap();

        assert_eq!(result, path);
        assert_eq!(std::fs::read_to_string(&note).unwrap(), "# Stay");
    }

    #[test]
    fn test_set_card_suspended_line_toggles_suspended_flag() {
        let note = "What is 2+2? :: 4\n<!-- sr due=2026-01-01 ease=2.50 interval=0 reps=0 -->\n";
        let suspended = set_card_suspended_line(note, 0, true).unwrap();
        assert!(suspended.contains("suspended=true"));

        let unsuspended = set_card_suspended_line(&suspended, 0, false).unwrap();
        assert!(!unsuspended.contains("suspended=true"));
        assert!(unsuspended.contains("<!-- sr due=2026-01-01 ease=2.50 interval=0 reps=0 -->"));
    }

    #[test]
    fn test_grade_card_line_preserves_suspended_status() {
        let note = "What is 2+2? :: 4\n<!-- sr due=2026-01-01 ease=2.50 interval=0 reps=0 suspended=true -->\n";
        let today = chrono::NaiveDate::from_ymd_opt(2026, 1, 1).unwrap();
        let graded = grade_card_line(note, 0, sm2::Grade::Good, today, Scheduler::Sm2).unwrap();
        assert!(graded.contains("suspended=true"));
    }
}
