//! Theme files (`themes/*.toml`): the 16 ANSI colors plus foreground, background, cursor and
//! selection, and optional overrides of the app's color tokens (ARCHITECTURE.md §6).

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use serde::Serialize;

pub const BUILT_IN: [(&str, &str); 2] = [
    (
        "hermit-paper",
        include_str!("../../resources/themes/hermit-paper.toml"),
    ),
    (
        "hermit-graphite",
        include_str!("../../resources/themes/hermit-graphite.toml"),
    ),
];

const REQUIRED_COLORS: [&str; 20] = [
    "background",
    "foreground",
    "cursor",
    "selection",
    "black",
    "red",
    "green",
    "yellow",
    "blue",
    "magenta",
    "cyan",
    "white",
    "bright_black",
    "bright_red",
    "bright_green",
    "bright_yellow",
    "bright_blue",
    "bright_magenta",
    "bright_cyan",
    "bright_white",
];
const OPTIONAL_COLORS: [&str; 1] = ["cursor_accent"];
/// DESIGN.md §3 token names a theme may override.
const CHROME_TOKENS: [&str; 12] = [
    "bg",
    "surface",
    "raised",
    "text",
    "text-muted",
    "accent-text",
    "accent-fill",
    "on-accent-fill",
    "danger",
    "success",
    "control",
    "divider",
];

#[derive(Clone, Debug, Serialize)]
pub struct Theme {
    /// File name without `.toml`; what `appearance.terminal_theme` refers to.
    pub id: String,
    pub name: String,
    /// `light` or `dark`.
    pub mode: String,
    pub colors: BTreeMap<String, String>,
    pub chrome: BTreeMap<String, String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct ThemeIssue {
    pub file: String,
    pub message: String,
    /// True when the theme couldn't be loaded; false for a warning (an ignored key).
    pub fatal: bool,
}

/// Every theme in `dir`, plus a built-in one when its file is missing.
pub fn load_all(dir: &Path) -> (Vec<Theme>, Vec<ThemeIssue>) {
    let mut themes = Vec::new();
    let mut issues = Vec::new();
    let mut files: Vec<_> = fs::read_dir(dir)
        .map(|entries| entries.flatten().map(|entry| entry.path()).collect())
        .unwrap_or_default();
    files.sort();
    for path in files
        .iter()
        .filter(|path| path.extension().is_some_and(|ext| ext == "toml"))
    {
        let Some(id) = path.file_stem().and_then(|stem| stem.to_str()) else {
            continue;
        };
        let file = format!("{id}.toml");
        match fs::read_to_string(path) {
            Ok(text) => {
                let (theme, mut found) = parse(id, &text);
                themes.extend(theme);
                issues.append(&mut found);
            }
            Err(e) => issues.push(issue(&file, e.to_string(), true)),
        }
    }
    for (id, text) in BUILT_IN {
        if !themes.iter().any(|theme| theme.id == id) {
            themes.extend(parse(id, text).0);
        }
    }
    (themes, issues)
}

/// Parses one theme file. Bad colors and missing keys reject the theme and name the key;
/// unknown keys are warnings.
pub fn parse(id: &str, text: &str) -> (Option<Theme>, Vec<ThemeIssue>) {
    let file = format!("{id}.toml");
    let mut issues = Vec::new();
    let table: toml::Table = match toml::from_str(text) {
        Ok(table) => table,
        Err(e) => return (None, vec![issue(&file, e.message().to_string(), true)]),
    };

    for key in table.keys() {
        if !["name", "mode", "colors", "chrome"].contains(&key.as_str()) {
            issues.push(issue(&file, format!("ignored unknown key `{key}`"), false));
        }
    }
    let name = table
        .get("name")
        .and_then(|value| value.as_str())
        .unwrap_or(id)
        .to_string();
    let mode = match table.get("mode").and_then(|value| value.as_str()) {
        Some(mode @ ("light" | "dark")) => mode.to_string(),
        _ => {
            return (
                None,
                with(
                    issues,
                    issue(&file, "`mode` must be \"light\" or \"dark\"".into(), true),
                ),
            );
        }
    };

    let colors = match color_table(&table, "colors", &file, &mut issues, |key| {
        REQUIRED_COLORS.contains(&key) || OPTIONAL_COLORS.contains(&key)
    }) {
        Ok(colors) => colors,
        Err(fatal) => return (None, with(issues, fatal)),
    };
    if let Some(missing) = REQUIRED_COLORS
        .iter()
        .find(|key| !colors.contains_key(**key))
    {
        return (
            None,
            with(
                issues,
                issue(&file, format!("`colors.{missing}` is missing"), true),
            ),
        );
    }
    let chrome = match color_table(&table, "chrome", &file, &mut issues, |key| {
        CHROME_TOKENS.contains(&key)
    }) {
        Ok(chrome) => chrome,
        Err(fatal) => return (None, with(issues, fatal)),
    };

    let theme = Theme {
        id: id.to_string(),
        name,
        mode,
        colors,
        chrome,
    };
    (Some(theme), issues)
}

/// Reads `[section]` as key → `#RRGGBB`. Keys `allowed` rejects are warnings; a bad color is fatal.
fn color_table(
    table: &toml::Table,
    section: &str,
    file: &str,
    issues: &mut Vec<ThemeIssue>,
    allowed: impl Fn(&str) -> bool,
) -> Result<BTreeMap<String, String>, ThemeIssue> {
    let mut colors = BTreeMap::new();
    let Some(entries) = table.get(section) else {
        return Ok(colors);
    };
    let Some(entries) = entries.as_table() else {
        return Err(issue(file, format!("`{section}` must be a table"), true));
    };
    for (key, value) in entries {
        if !allowed(key) {
            issues.push(issue(
                file,
                format!("ignored unknown key `{section}.{key}`"),
                false,
            ));
            continue;
        }
        match value.as_str().filter(|color| is_hex_color(color)) {
            Some(color) => {
                colors.insert(key.clone(), color.to_ascii_lowercase());
            }
            None => {
                return Err(issue(
                    file,
                    format!("`{section}.{key}` must be a color like \"#1F1D1A\""),
                    true,
                ));
            }
        }
    }
    Ok(colors)
}

fn is_hex_color(value: &str) -> bool {
    value.len() == 7 && value.starts_with('#') && value[1..].chars().all(|c| c.is_ascii_hexdigit())
}

fn issue(file: &str, message: String, fatal: bool) -> ThemeIssue {
    ThemeIssue {
        file: file.to_string(),
        message,
        fatal,
    }
}

fn with(mut issues: Vec<ThemeIssue>, last: ThemeIssue) -> Vec<ThemeIssue> {
    issues.push(last);
    issues
}
