//! Settings, themes and file watching (ARCHITECTURE.md §6). `config.toml` is the one source of
//! settings: the Settings screen edits it in place, and edits made elsewhere are picked up live.

pub mod fonts;
pub mod layouts;
pub mod profiles;
pub mod settings;
pub mod theme;

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use toml_edit::{DocumentMut, Item};

use crate::shells;
use settings::{DEFAULT_CONFIG, FolderRule, Profile, Settings, Snippet};
use theme::{Theme, ThemeIssue};

pub const CHANGED_EVENT: &str = "config-changed";
const CONFIG_FILE: &str = "config.toml";
const THEMES_DIR: &str = "themes";
/// Editors save in bursts (temp file, rename, chmod); wait for quiet before reloading.
const DEBOUNCE: Duration = Duration::from_millis(100);

/// What the webview needs: the settings in effect, why the file was rejected (if it was), and the
/// themes it can pick from.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    /// The last settings that parsed; kept while the file has an error.
    pub settings: Settings,
    pub error: Option<ConfigError>,
    pub themes: Vec<Theme>,
    pub theme_issues: Vec<ThemeIssue>,
    pub path: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct ConfigError {
    pub line: Option<usize>,
    pub column: Option<usize>,
    pub message: String,
}

pub struct ConfigState {
    dir: PathBuf,
    snapshot: Mutex<Snapshot>,
    watcher: Mutex<Option<RecommendedWatcher>>,
}

impl ConfigState {
    /// Creates the config folder on first run (commented defaults, built-in themes), then loads.
    pub fn open(dir: PathBuf) -> io::Result<Self> {
        let themes = dir.join(THEMES_DIR);
        if !themes.exists() {
            fs::create_dir_all(&themes)?;
            for (id, text) in theme::BUILT_IN {
                fs::write(themes.join(format!("{id}.toml")), text)?;
            }
        }
        let config = dir.join(CONFIG_FILE);
        if !config.exists() {
            write_atomic(&config, DEFAULT_CONFIG)?;
        }
        let snapshot = read(&dir, Settings::default());
        Ok(Self {
            dir,
            snapshot: Mutex::new(snapshot),
            watcher: Mutex::new(None),
        })
    }

    pub fn snapshot(&self) -> Snapshot {
        self.snapshot.lock().unwrap().clone()
    }

    pub fn config_path(&self) -> PathBuf {
        self.dir.join(CONFIG_FILE)
    }

    /// Re-reads the file and themes; a broken file keeps the previous settings.
    pub fn reload(&self) -> Snapshot {
        let mut snapshot = self.snapshot.lock().unwrap();
        *snapshot = read(&self.dir, snapshot.settings.clone());
        snapshot.clone()
    }

    /// Sets `section.key` to `value`, editing the file in place so comments and order survive.
    /// Refuses while the file has an error: Hermit never overwrites a file it can't read.
    pub fn set(&self, key: &str, value: serde_json::Value) -> Result<Snapshot, String> {
        let mut snapshot = self.snapshot.lock().unwrap();
        let path = self.config_path();
        let text = fs::read_to_string(&path).unwrap_or_default();
        let mut doc: DocumentMut = text.parse().map_err(|_| broken_file_message(&snapshot))?;
        if snapshot.error.is_some() {
            return Err(broken_file_message(&snapshot));
        }

        let (section, field) = key
            .split_once('.')
            .ok_or_else(|| format!("unknown setting `{key}`"))?;
        let table = doc
            .as_table_mut()
            .entry(section)
            .or_insert(toml_edit::table())
            .as_table_like_mut()
            .ok_or_else(|| format!("`{section}` in config.toml isn't a table"))?;
        // null removes the key, so its default applies again (reset a shortcut)
        if value.is_null() {
            table.remove(field);
            let edited = doc.to_string();
            let settings = parse(&edited).map_err(|e| e.message)?;
            write_atomic(&path, &edited).map_err(|e| format!("couldn't save config.toml: {e}"))?;
            snapshot.settings = settings;
            return Ok(snapshot.clone());
        }
        let new_value = toml_value(&value, is_float_setting(section, field))
            .ok_or_else(|| format!("`{key}` can't be set to {value}"))?;
        match table.get_mut(field).and_then(Item::as_value_mut) {
            Some(existing) => {
                let decor = existing.decor().clone();
                *existing = new_value;
                *existing.decor_mut() = decor;
            }
            None => {
                table.insert(field, Item::Value(new_value));
            }
        }

        let edited = doc.to_string();
        let settings = parse(&edited).map_err(|e| e.message)?;
        write_atomic(&path, &edited).map_err(|e| format!("couldn't save config.toml: {e}"))?;
        snapshot.settings = settings;
        Ok(snapshot.clone())
    }
}

impl ConfigState {
    /// Replaces every `[[profiles]]` and `[[folder_rules]]` table in one write.
    pub fn set_profiles(
        &self,
        profiles: Vec<Profile>,
        folder_rules: Vec<FolderRule>,
    ) -> Result<Snapshot, String> {
        self.set_lists(&[
            ("profiles", toml::Value::try_from(&profiles)),
            ("folder_rules", toml::Value::try_from(&folder_rules)),
        ])
    }

    /// Replaces every `[[snippets]]` table.
    pub fn set_snippets(&self, snippets: Vec<Snippet>) -> Result<Snapshot, String> {
        self.set_lists(&[("snippets", toml::Value::try_from(&snippets))])
    }

    /// Replaces arrays of tables at the top of the file in one write. The rest of the file keeps
    /// its comments; comments inside those tables don't survive.
    fn set_lists(
        &self,
        lists: &[(&str, Result<toml::Value, toml::ser::Error>)],
    ) -> Result<Snapshot, String> {
        let mut snapshot = self.snapshot.lock().unwrap();
        let path = self.config_path();
        let text = fs::read_to_string(&path).unwrap_or_default();
        let mut doc: DocumentMut = text.parse().map_err(|_| broken_file_message(&snapshot))?;
        if snapshot.error.is_some() {
            return Err(broken_file_message(&snapshot));
        }

        for (key, list) in lists {
            let list = list
                .as_ref()
                .map_err(|e| format!("couldn't save {key}: {e}"))?;
            doc.remove(key);
            if list.as_array().is_some_and(|items| !items.is_empty()) {
                let mut table = toml::Table::new();
                table.insert((*key).into(), list.clone());
                let rendered = toml::to_string(&table).map_err(|e| e.to_string())?;
                let parsed: DocumentMut = rendered.parse().map_err(|e| format!("{e}"))?;
                if let Some(item) = parsed.get(key) {
                    doc.insert(key, item.clone());
                }
            }
        }

        let edited = doc.to_string();
        let settings = parse(&edited).map_err(|e| e.message)?;
        write_atomic(&path, &edited).map_err(|e| format!("couldn't save config.toml: {e}"))?;
        snapshot.settings = settings;
        Ok(snapshot.clone())
    }

    /// The folder saved layouts live in (`layouts/` next to config.toml).
    pub fn layouts_dir(&self) -> PathBuf {
        self.dir.join(layouts::DIR)
    }
}

/// Watches the config folder and emits `config-changed` with a fresh snapshot after each burst
/// of changes. Edits from the Settings screen come back this way too, which is harmless.
pub fn watch(app: AppHandle) -> notify::Result<()> {
    let (changed_tx, changed_rx) = mpsc::channel();
    let control_dir = app
        .state::<ConfigState>()
        .dir
        .join(crate::control::CONTROL_FOLDER);
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        // the shells cache and the control socket, token and audit log live here too, and
        // writing them isn't a settings change
        let settings_changed = |event: &notify::Event| {
            !matches!(event.kind, EventKind::Access(_))
                && !event.paths.iter().all(|path| {
                    path.file_name() == Some(shells::CACHE_FILE.as_ref())
                        || path.starts_with(&control_dir)
                })
        };
        if event.is_ok_and(|event| settings_changed(&event)) {
            let _ = changed_tx.send(());
        }
    })?;
    let state = app.state::<ConfigState>();
    watcher.watch(&state.dir, RecursiveMode::Recursive)?;
    *state.watcher.lock().unwrap() = Some(watcher);

    thread::spawn(move || {
        while changed_rx.recv().is_ok() {
            while changed_rx.recv_timeout(DEBOUNCE).is_ok() {}
            let snapshot = app.state::<ConfigState>().reload();
            let _ = app.emit(CHANGED_EVENT, snapshot);
        }
    });
    Ok(())
}

fn read(dir: &Path, last_good: Settings) -> Snapshot {
    let path = dir.join(CONFIG_FILE);
    let (settings, error) = match fs::read_to_string(&path) {
        Ok(text) => match parse(&text) {
            Ok(settings) => (settings, None),
            Err(error) => {
                log::warn!("config.toml rejected: {}", error.message);
                (last_good, Some(error))
            }
        },
        // a deleted file means defaults, not an error
        Err(e) if e.kind() == io::ErrorKind::NotFound => (Settings::default(), None),
        Err(e) => (
            last_good,
            Some(ConfigError {
                line: None,
                column: None,
                message: e.to_string(),
            }),
        ),
    };
    let (themes, theme_issues) = theme::load_all(&dir.join(THEMES_DIR));
    Snapshot {
        settings,
        error,
        themes,
        theme_issues,
        path: path.display().to_string(),
    }
}

fn parse(text: &str) -> Result<Settings, ConfigError> {
    let settings: Settings = toml::from_str(text).map_err(|e| {
        let (line, column) = e
            .span()
            .map(|span| line_and_column(text, span.start))
            .unzip();
        ConfigError {
            line,
            column,
            message: e.message().to_string(),
        }
    })?;
    settings.validate().map_err(|message| ConfigError {
        line: None,
        column: None,
        message,
    })?;
    Ok(settings)
}

/// 1-based line and column of byte `offset`.
fn line_and_column(text: &str, offset: usize) -> (usize, usize) {
    let before = &text[..offset.min(text.len())];
    let line = before.matches('\n').count() + 1;
    let column = before.len() - before.rfind('\n').map_or(0, |i| i + 1) + 1;
    (line, column)
}

fn broken_file_message(snapshot: &Snapshot) -> String {
    let at = snapshot
        .error
        .as_ref()
        .and_then(|e| e.line)
        .map(|line| format!(" on line {line}"))
        .unwrap_or_default();
    format!("config.toml has an error{at}. Fix it in the file first; Hermit won't overwrite it.")
}

/// Whether the default value at `section.field` is a float, so `1` from the webview is
/// written as `1.0` (TOML keeps integers and floats apart).
fn is_float_setting(section: &str, field: &str) -> bool {
    toml::Value::try_from(Settings::default())
        .ok()
        .and_then(|defaults| defaults.get(section)?.get(field).cloned())
        .is_some_and(|value| value.is_float())
}

fn toml_value(value: &serde_json::Value, float: bool) -> Option<toml_edit::Value> {
    match value {
        serde_json::Value::Bool(b) => Some((*b).into()),
        serde_json::Value::String(s) => Some(s.as_str().into()),
        serde_json::Value::Number(n) if float => n.as_f64().map(Into::into),
        serde_json::Value::Number(n) => n.as_i64().map(Into::into),
        _ => None,
    }
}

/// Writes next to the target, then renames over it, so a crash never leaves half a file.
fn write_atomic(path: &Path, text: &str) -> io::Result<()> {
    let temp = path.with_extension("toml.tmp");
    fs::write(&temp, text)?;
    fs::rename(&temp, path)
}
