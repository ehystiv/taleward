use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::HashSet;

/// Result of a Markdown export: the folder written and how many files it holds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownExport {
    pub path: String,
    pub files: u32,
}

/// Not allowed in a file name on some OS.
const OS_FORBIDDEN: &str = "<>:\"/\\|?*";
/// Also break an Obsidian link.
const LINK_FORBIDDEN: &str = "[]#^";
/// Device names Windows refuses as a file name, with or without an extension.
const RESERVED: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];
/// Leaves room for a ` (2)` suffix under the 255 bytes most file systems allow.
const MAX_NAME_BYTES: usize = 120;
/// Extensions Obsidian resolves as files of their own.
const FILE_EXTENSIONS: [&str; 6] = ["md", "png", "jpg", "jpeg", "webp", "gif"];

fn sanitize(name: &str, fallback: &str, forbidden: impl Fn(char) -> bool) -> String {
    let mut bytes = 0;
    let replaced: String = name
        .chars()
        .map(|c| {
            if c.is_control() || forbidden(c) {
                '-'
            } else {
                c
            }
        })
        .take_while(|c| {
            bytes += c.len_utf8();
            bytes <= MAX_NAME_BYTES
        })
        .collect();
    // Windows drops trailing dots and spaces; a leading dot hides the file on Unix.
    let trimmed = replaced.trim_matches(|c: char| c == '.' || c.is_whitespace());
    let stem = trimmed.split('.').next().unwrap_or_default();
    if trimmed.is_empty() {
        fallback.into()
    } else if RESERVED.iter().any(|r| r.eq_ignore_ascii_case(stem)) {
        format!("{trimmed}_")
    } else {
        trimmed.into()
    }
}

/// Turns a trailing `.md`, `.png`… into `-md`, `-png`, so a note or folder never looks like a file
/// of that type to a `[[link]]`.
pub fn fold_extension(name: String) -> String {
    match name.rsplit_once('.') {
        Some((head, ext)) if FILE_EXTENSIONS.iter().any(|e| e.eq_ignore_ascii_case(ext)) => {
            format!("{head}-{ext}")
        }
        _ => name,
    }
}

/// A name valid for a folder on every OS.
pub fn safe_folder_name(name: &str) -> String {
    sanitize(name, "Untitled", |c| OS_FORBIDDEN.contains(c))
}

/// A name valid for a file on every OS and usable in an Obsidian `[[link]]`.
pub fn safe_file_name(name: &str) -> String {
    sanitize(name, "Untitled", |c| {
        OS_FORBIDDEN.contains(c) || LINK_FORBIDDEN.contains(c)
    })
}

/// Claims `base` in `taken`, or `base (2)`, `base (3)`… when its lowercase form is taken
/// (Windows and macOS ignore case).
pub fn unique_in(taken: &mut HashSet<String>, base: &str) -> String {
    let mut name = base.to_owned();
    let mut n = 1;
    while !taken.insert(name.to_lowercase()) {
        n += 1;
        name = format!("{base} ({n})");
    }
    name
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;

    #[rstest]
    #[case::plain("The Drowned Lantern", "The Drowned Lantern")]
    #[case::os_characters("a<b>c:d\"e/f\\g|h?i*j", "a-b-c-d-e-f-g-h-i-j")]
    #[case::trailing_dots_and_spaces("Mine. . ", "Mine")]
    #[case::leading_dot(".hidden", "hidden")]
    #[case::reserved("con", "con_")]
    #[case::reserved_with_extension("NUL.txt", "NUL.txt_")]
    #[case::empty("  ", "Untitled")]
    #[case::control("a\nb", "a-b")]
    #[case::brackets_are_fine_in_a_folder("[Act 1] #2", "[Act 1] #2")]
    fn folder_names_are_valid_everywhere(#[case] name: &str, #[case] expected: &str) {
        assert_eq!(safe_folder_name(name), expected);
    }

    #[rstest]
    #[case::links("[Act 1] #2 ^x|y", "-Act 1- -2 -x-y")]
    #[case::reserved("Com3", "Com3_")]
    #[case::long(&"é".repeat(150), &"é".repeat(60))]
    fn file_names_can_be_linked(#[case] name: &str, #[case] expected: &str) {
        assert_eq!(safe_file_name(name), expected);
    }

    #[rstest]
    #[case::markdown("Notes.md", "Notes-md")]
    #[case::image("Map.PNG", "Map-PNG")]
    #[case::other_dot("St. Mary", "St. Mary")]
    #[case::no_dot("Map", "Map")]
    fn names_do_not_end_like_files(#[case] name: &str, #[case] expected: &str) {
        assert_eq!(fold_extension(name.into()), expected);
    }

    #[test]
    fn unique_names_ignore_case() {
        let mut taken = HashSet::new();

        let names: Vec<String> = ["Aria", "ARIA", "aria", "Bo"]
            .iter()
            .map(|n| unique_in(&mut taken, n))
            .collect();

        assert_eq!(names, ["Aria", "ARIA (2)", "aria (3)", "Bo"]);
    }
}
