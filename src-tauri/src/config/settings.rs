//! The typed `config.toml` (ARCHITECTURE.md §6). Every key has a default, so a partial file works.

use serde::{Deserialize, Serialize};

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
# the shell new tabs open: an id from the Shells panel (such as "fish" or "wsl:Ubuntu") or an
# absolute path; empty uses the system's default shell. This changes Hermit only, never your
# login shell.
default_shell = ""
"#;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Settings {
    pub appearance: Appearance,
    pub terminal: Terminal,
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
        match checks.into_iter().find(|(ok, _)| !ok) {
            Some((_, message)) => Err(message.into()),
            None => Ok(()),
        }
    }
}
