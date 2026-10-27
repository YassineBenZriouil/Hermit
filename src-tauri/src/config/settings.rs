//! The typed `config.toml` (ARCHITECTURE.md §6). Every key has a default, so a partial file works.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Icon names a profile may use; `src/components/ProfileIcon.tsx` maps each to the icon set.
pub const PROFILE_ICONS: [&str; 10] = [
    "terminal",
    "code",
    "folder",
    "briefcase",
    "house",
    "cloud",
    "database",
    "flask",
    "gear",
    "star",
];

/// Written on first run. Keep it in step with the defaults below.
pub const DEFAULT_CONFIG: &str = r#"# Hermit settings. Saved changes apply right away. The Settings screen (⌘, or Ctrl+,) edits this
# same file and keeps your comments.

[appearance]
# system, light or dark
mode = "system"
# a theme from the themes folder by file name, such as "hermit-graphite"; empty follows light / dark
terminal_theme = ""
font_family = "IBM Plex Mono"
# 6 to 72
font_size = 14
# 1.0 to 2.0
line_height = 1.2
# needs a font with ligatures, such as Fira Code or JetBrains Mono
ligatures = false
# 0.3 to 1.0; below 1.0 the terminal background shows what's behind the window (new tabs)
background_opacity = 1.0
# blurs what's behind a see-through background (macOS and Windows)
background_blur = false

[terminal]
# block, bar or underline
cursor_style = "block"
cursor_blink = true
# lines kept above the screen, 0 to 100000
scrollback = 10000
# none, visual or sound
bell = "visual"
# macOS: the left / right Option key sends Meta (Esc prefix) instead of typing special characters
option_as_meta_left = false
option_as_meta_right = false
# ask before pasting more than one line
confirm_multiline_paste = true
# lets screen readers (VoiceOver, NVDA) read terminal output; costs some speed, so it's off
screen_reader = false
# the shell new tabs open: an id from the Shells panel (such as "fish" or "wsl:Ubuntu") or an
# absolute path; empty uses the system's default shell. This changes Hermit only, never your
# login shell.
default_shell = ""
# reopen the tabs and panes you had (new shells, same folders) the next time Hermit starts
restore_last_layout = false

[app]
# look for a new Hermit version at start, at most once a day; it never installs without asking
check_for_updates = true

# Profiles: a shell with its own arguments, folder, environment, theme and icon. The shell picker
# lists them above plain shells, and a folder rule picks one for new tabs opened in its folder.
#
# [[profiles]]
# name = "work"
# # a shell id from the Shells panel or an absolute path; empty uses the default shell
# shell = "pwsh"
# args = ["-NoLogo"]
# # where it starts (~ is your home folder); empty is the home folder
# cwd = "~/work"
# env = { NODE_ENV = "development" }
# # a theme file name; empty follows the app's theme
# theme = "hermit-graphite"
# # terminal, code, folder, briefcase, house, cloud, database, flask, gear or star
# icon = "briefcase"
#
# [[folder_rules]]
# # new tabs opened in this folder or below it use the profile; the longest matching path wins
# path = "~/work/win"
# profile = "work"

# Snippets: saved commands for the command palette (⌘⇧P or Ctrl+Shift+P). Nothing runs on its own.
#
# [[snippets]]
# name = "Git status"
# command = "git status"
# # a shell id from the Shells panel, or "any"; another shell opens a new tab in this one
# shell = "bash"
# # where that new tab starts; empty is the home folder
# cwd = ""
# # press Enter after pasting it into the current pane
# run = false

# Shortcuts you changed in Settings → Keyboard shortcuts; an empty value removes the shortcut.
# [keybindings]
# splitRight = "Cmd+KeyD"
"#;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Settings {
    pub appearance: Appearance,
    pub terminal: Terminal,
    pub app: App,
    pub profiles: Vec<Profile>,
    pub folder_rules: Vec<FolderRule>,
    pub snippets: Vec<Snippet>,
    /// Action id → shortcut (`Cmd+Shift+KeyD`); empty removes the default. The webview checks ids.
    pub keybindings: BTreeMap<String, String>,
}

/// A saved command, run from the command palette.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Snippet {
    pub name: String,
    pub command: String,
    /// A detected shell's id, or `any`.
    pub shell: String,
    /// Where a new tab for it starts; empty is the home folder.
    pub cwd: String,
    /// Press Enter after pasting it into a pane that already runs the shell.
    pub run: bool,
}

impl Default for Snippet {
    fn default() -> Self {
        Self {
            name: String::new(),
            command: String::new(),
            shell: "any".into(),
            cwd: String::new(),
            run: false,
        }
    }
}

/// A shell started with its own arguments, folder, environment, theme and icon.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Profile {
    pub name: String,
    /// A detected shell's id or an absolute path; empty uses the default shell.
    pub shell: String,
    /// Replaces the shell's own arguments when not empty.
    pub args: Vec<String>,
    /// `~` expands to the home folder; empty starts in the home folder.
    pub cwd: String,
    pub env: BTreeMap<String, String>,
    /// A theme id; empty follows the app's theme.
    pub theme: String,
    /// One of `PROFILE_ICONS`; empty shows none.
    pub icon: String,
}

/// New tabs opened in `path` (or below it) use `profile`.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct FolderRule {
    pub path: String,
    pub profile: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Appearance {
    pub mode: Mode,
    pub terminal_theme: String,
    pub font_family: String,
    pub font_size: u16,
    pub line_height: f64,
    pub ligatures: bool,
    pub background_opacity: f64,
    pub background_blur: bool,
}

impl Default for Appearance {
    fn default() -> Self {
        Self {
            mode: Mode::System,
            terminal_theme: String::new(),
            font_family: "IBM Plex Mono".into(),
            font_size: 14,
            line_height: 1.2,
            ligatures: false,
            background_opacity: 1.0,
            background_blur: false,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Terminal {
    pub cursor_style: CursorStyle,
    pub cursor_blink: bool,
    pub scrollback: u32,
    pub bell: Bell,
    pub option_as_meta_left: bool,
    pub option_as_meta_right: bool,
    pub confirm_multiline_paste: bool,
    pub default_shell: String,
    pub restore_last_layout: bool,
    pub screen_reader: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct App {
    pub check_for_updates: bool,
}

impl Default for App {
    fn default() -> Self {
        Self {
            check_for_updates: true,
        }
    }
}

impl Default for Terminal {
    fn default() -> Self {
        Self {
            cursor_style: CursorStyle::Block,
            cursor_blink: true,
            scrollback: 10_000,
            bell: Bell::Visual,
            option_as_meta_left: false,
            option_as_meta_right: false,
            confirm_multiline_paste: true,
            default_shell: String::new(),
            restore_last_layout: false,
            screen_reader: false,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    System,
    Light,
    Dark,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CursorStyle {
    Block,
    Bar,
    Underline,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Bell {
    None,
    Visual,
    Sound,
}

impl Settings {
    /// Range checks serde can't express. The message names the key as it's written in the file.
    pub fn validate(&self) -> Result<(), String> {
        let a = &self.appearance;
        let checks = [
            (
                (6..=72).contains(&a.font_size),
                "appearance.font_size must be 6 to 72",
            ),
            (
                (1.0..=2.0).contains(&a.line_height),
                "appearance.line_height must be 1.0 to 2.0",
            ),
            (
                (0.3..=1.0).contains(&a.background_opacity),
                "appearance.background_opacity must be 0.3 to 1.0",
            ),
            (
                !a.font_family.trim().is_empty(),
                "appearance.font_family can't be empty",
            ),
            (
                self.terminal.scrollback <= 100_000,
                "terminal.scrollback must be 0 to 100000",
            ),
        ];
        if let Some((_, message)) = checks.into_iter().find(|(ok, _)| !ok) {
            return Err(message.into());
        }
        self.validate_profiles()
    }

    /// Profile names are unique and set, icons and env names are valid, and every folder rule
    /// names a profile. Shells and folders are checked when a profile starts (they can come and go).
    pub fn validate_profiles(&self) -> Result<(), String> {
        for (index, profile) in self.profiles.iter().enumerate() {
            let name = profile.name.trim();
            if name.is_empty() {
                return Err(format!("profiles: profile {} has no name", index + 1));
            }
            if self.profiles[..index].iter().any(|p| p.name.trim() == name) {
                return Err(format!("profiles: the name `{name}` is used twice"));
            }
            if !profile.icon.is_empty() && !PROFILE_ICONS.contains(&profile.icon.as_str()) {
                return Err(format!(
                    "profiles: `{}` (profile {name}) isn't an icon; use one of {}",
                    profile.icon,
                    PROFILE_ICONS.join(", ")
                ));
            }
            if let Some(key) = profile
                .env
                .keys()
                .find(|key| key.is_empty() || key.contains('=') || key.contains('\0'))
            {
                return Err(format!(
                    "profiles: `{key}` (profile {name}) isn't a valid variable name"
                ));
            }
        }
        for (index, snippet) in self.snippets.iter().enumerate() {
            let name = snippet.name.trim();
            if name.is_empty() {
                return Err(format!("snippets: snippet {} has no name", index + 1));
            }
            if self.snippets[..index].iter().any(|s| s.name.trim() == name) {
                return Err(format!("snippets: the name `{name}` is used twice"));
            }
            if snippet.command.trim().is_empty() {
                return Err(format!("snippets: `{name}` has no command"));
            }
            if snippet.shell.trim().is_empty() {
                return Err(format!(
                    "snippets: `{name}` has no shell; use a shell id or \"any\""
                ));
            }
        }
        for rule in &self.folder_rules {
            if rule.path.trim().is_empty() {
                return Err("folder_rules: a rule has no path".into());
            }
            if !self
                .profiles
                .iter()
                .any(|p| p.name.trim() == rule.profile.trim())
            {
                return Err(format!(
                    "folder_rules: no profile named `{}` (rule for {})",
                    rule.profile, rule.path
                ));
            }
        }
        Ok(())
    }
}
