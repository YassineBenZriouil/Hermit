//! Saved layouts (`layouts/<name>.toml`, FEATURES.md §8): tabs, split trees, shells or profiles,
//! folders and titles. Opening one starts new shells; nothing about the old processes is kept.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};

use super::profiles;
use super::settings::Settings;

pub const DIR: &str = "layouts";

const MIN_RATIO: f64 = 0.1;
const MAX_RATIO: f64 = 0.9;
/// Deeper trees than this are refused: they can't come from Hermit and would only be a bad file.
const MAX_DEPTH: usize = 32;

static NAME: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$").expect("layout name pattern")
});

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Layout {
    pub tabs: Vec<LayoutTab>,
    /// Index of the tab that was active.
    pub active: usize,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LayoutTab {
    pub tree: LayoutNode,
    /// Index of the focused pane, in reading order.
    #[serde(default)]
    pub focused: usize,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum LayoutNode {
    Pane {
        /// A detected shell's id or an absolute path; empty is the default shell.
        #[serde(default)]
        shell: String,
        /// A profile name; wins over `shell`.
        #[serde(default)]
        profile: String,
        #[serde(default)]
        cwd: String,
        #[serde(default)]
        title: String,
    },
    Split {
        /// `row` (side by side) or `column` (stacked).
        direction: String,
        ratio: f64,
        a: Box<LayoutNode>,
        b: Box<LayoutNode>,
    },
}

/// A layout ready to open, with what had to change because it's missing here.
#[derive(Clone, Debug, Serialize)]
pub struct Loaded {
    pub layout: Layout,
    pub problems: Vec<String>,
}

pub fn check_name(name: &str) -> Result<(), String> {
    if NAME.is_match(name) {
        Ok(())
    } else {
        Err(format!(
            "`{name}` can't be a layout name: use letters, digits, spaces, dots, dashes or underscores (64 at most)"
        ))
    }
}

/// Saved layout names, sorted.
pub fn list(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "toml"))
        .filter_map(|path| Some(path.file_stem()?.to_string_lossy().into_owned()))
        .filter(|name| check_name(name).is_ok())
        .collect();
    names.sort();
    names
}

pub fn path(dir: &Path, name: &str) -> Result<PathBuf, String> {
    check_name(name)?;
    Ok(dir.join(format!("{name}.toml")))
}

pub fn to_toml(layout: &Layout) -> Result<String, String> {
    validate(layout)?;
    toml::to_string(layout).map_err(|e| format!("couldn't write the layout: {e}"))
}

pub fn from_toml(text: &str) -> Result<Layout, String> {
    let layout: Layout = toml::from_str(text).map_err(|e| e.message().to_string())?;
    validate(&layout)?;
    Ok(layout)
}

pub fn save(dir: &Path, name: &str, layout: &Layout) -> Result<(), String> {
    let path = path(dir, name)?;
    let text = to_toml(layout)?;
    fs::create_dir_all(dir).map_err(|e| format!("couldn't create {}: {e}", dir.display()))?;
    let temp = path.with_extension("toml.tmp");
    fs::write(&temp, text)
        .and_then(|()| fs::rename(&temp, &path))
        .map_err(|e| format!("couldn't save {}: {e}", path.display()))
}

pub fn load(dir: &Path, name: &str) -> Result<Layout, String> {
    let path = path(dir, name)?;
    let text =
        fs::read_to_string(&path).map_err(|e| format!("couldn't read {}: {e}", path.display()))?;
    from_toml(&text).map_err(|e| format!("{} isn't a valid layout: {e}", path.display()))
}

/// Replaces what's missing on this machine with the defaults (default shell, home folder) and
/// says what was replaced, tab by tab. `installed` tells whether a shell id or path resolves.
pub fn check(
    mut layout: Layout,
    settings: &Settings,
    home: &Path,
    installed: &dyn Fn(&str) -> bool,
) -> Loaded {
    let mut problems = Vec::new();
    for (index, tab) in layout.tabs.iter_mut().enumerate() {
        let at = format!("tab {}", index + 1);
        fix(&mut tab.tree, settings, home, installed, &at, &mut problems);
    }
    Loaded { layout, problems }
}

fn fix(
    node: &mut LayoutNode,
    settings: &Settings,
    home: &Path,
    installed: &dyn Fn(&str) -> bool,
    at: &str,
    problems: &mut Vec<String>,
) {
    match node {
        LayoutNode::Split { a, b, .. } => {
            fix(a, settings, home, installed, at, problems);
            fix(b, settings, home, installed, at, problems);
        }
        LayoutNode::Pane {
            shell,
            profile,
            cwd,
            ..
        } => {
            if !profile.is_empty() && profiles::find(settings, profile).is_none() {
                problems.push(format!(
                    "Profile {profile} ({at}) isn't in config.toml; the default shell opened instead."
                ));
                profile.clear();
            }
            if profile.is_empty() && !shell.is_empty() && !installed(shell) {
                problems.push(format!(
                    "{shell} ({at}) isn't installed; the default shell opened instead."
                ));
                shell.clear();
            }
            if !cwd.is_empty() && !profiles::expand_home(cwd, home).is_dir() {
                problems.push(format!(
                    "The folder {cwd} ({at}) doesn't exist; the shell started in your home folder."
                ));
                cwd.clear();
            }
        }
    }
}

fn validate(layout: &Layout) -> Result<(), String> {
    if layout.tabs.is_empty() {
        return Err("a layout needs at least one tab".into());
    }
    layout
        .tabs
        .iter()
        .try_for_each(|tab| validate_node(&tab.tree, 0))
}

fn validate_node(node: &LayoutNode, depth: usize) -> Result<(), String> {
    if depth > MAX_DEPTH {
        return Err(format!("splits nest deeper than {MAX_DEPTH}"));
    }
    match node {
        LayoutNode::Pane { .. } => Ok(()),
        LayoutNode::Split {
            direction,
            ratio,
            a,
            b,
        } => {
            if direction != "row" && direction != "column" {
                return Err(format!(
                    "`{direction}` isn't a split direction (row or column)"
                ));
            }
            if !(MIN_RATIO..=MAX_RATIO).contains(ratio) {
                return Err(format!("a split ratio must be {MIN_RATIO} to {MAX_RATIO}"));
            }
            validate_node(a, depth + 1)?;
            validate_node(b, depth + 1)
        }
    }
}
