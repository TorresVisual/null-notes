//! The prompt pack: the dialect and note-writing rules the model is given, kept
//! as data files in `prompts/note-pack/` and bundled into the binary. Bump
//! `version.txt` when a prompt changes meaning; it is logged with every call.

pub const VERSION: &str = include_str!("../../prompts/note-pack/version.txt");
pub const GENERATE: &str = include_str!("../../prompts/note-pack/generate.md");
pub const JUDGE: &str = include_str!("../../prompts/note-pack/judge.md");
pub const EVALUATE: &str = include_str!("../../prompts/note-pack/evaluate.md");

pub fn version() -> &'static str {
    VERSION.trim()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_is_a_whole_number() {
        assert!(version().parse::<u32>().is_ok(), "{VERSION:?}");
    }

    #[test]
    fn generate_prompt_teaches_the_conventions() {
        for needle in [
            "<!--s12-->",
            "<!--src:ai-->",
            "pseudocode",
            "[[",
            "$$",
            "language",
        ] {
            assert!(GENERATE.contains(needle), "{needle}");
        }
    }
}
