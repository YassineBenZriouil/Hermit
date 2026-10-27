//! Shell detection, manifest and installer (ARCHITECTURE.md §4, §5).

pub mod detect;
pub mod install;
pub mod manifest;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use crate::platform::{OS, Platform};

pub const UPDATED_EVENT: &str = "shells-updated";
/// Last detection, kept in the config dir so versions show at once and only changed shells are
/// checked again.
pub const CACHE_FILE: &str = "shells-cache.json";

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedShell {
    /// The manifest id (`zsh`), `id:path` for a second copy, or `wsl:<distro>`.
    pub id: String,
    pub name: String,
    pub path: PathBuf,
    /// `None`: the OS's login arguments.
    pub args: Option<Vec<String>>,
    pub version: Option<String>,
    /// Why the version check failed; the shell is still listed and openable.
    pub problem: Option<String>,
    /// Where it was found: `/etc/shells`, `PATH`, `Homebrew`, `WSL`…
    pub source: String,
    /// The shell the OS starts for this user (`$SHELL`, or PowerShell on Windows).
    pub system_default: bool,
    /// Seconds since the epoch; a changed mtime means the version is checked again.
    pub mtime: Option<u64>,
    pub manifest_id: Option<String>,
}

/// What a new tab runs.
pub struct Launch {
    pub path: PathBuf,
    pub args: Option<Vec<String>>,
    /// The detected shell's id, when it was detected.
    pub id: Option<String>,
    pub name: String,
}

impl DetectedShell {
    fn launch(&self) -> Launch {
        Launch {
            path: self.path.clone(),
            args: self.args.clone(),
            id: Some(self.id.clone()),
            name: self.name.clone(),
        }
    }
}

pub struct ShellsState {
    cache: PathBuf,
    shells: Mutex<Vec<DetectedShell>>,
    /// One detection at a time; a second request waits and then runs on fresh results.
    detecting: Mutex<()>,
}

impl ShellsState {
    pub fn open(config_dir: &Path) -> Self {
        let cache = config_dir.join(CACHE_FILE);
        // an unreadable cache only means versions are checked again
        let shells = fs::read(&cache)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        Self {
            cache,
            shells: Mutex::new(shells),
            detecting: Mutex::new(()),
        }
    }

    /// Finds every shell; `force` (Rescan) checks every version again instead of trusting the
    /// cache.
    pub fn detect(&self, force: bool) -> Vec<DetectedShell> {
        let _one_at_a_time = self.detecting.lock().unwrap();
        let mut found = detect::discover(true);
        let cached = if force {
            Vec::new()
        } else {
            self.shells.lock().unwrap().clone()
        };
        detect::check_versions(&mut found, &cached);
        *self.shells.lock().unwrap() = found.clone();
        if let Ok(json) = serde_json::to_vec_pretty(&found) {
            let _ = fs::write(&self.cache, json);
        }
        found
    }

    /// The shell `key` names: a detected shell's id, or an absolute path to an executable.
    /// `None` when it isn't installed (anymore).
    pub fn resolve(&self, key: &str) -> Option<Launch> {
        let mut shells = self.shells.lock().unwrap();
        // first launch, before detection has run: a quick look without versions or WSL
        if shells.is_empty() {
            *shells = detect::discover(false);
        }
        if let Some(shell) = shells.iter().find(|shell| shell.id == key) {
            return shell.path.is_file().then(|| shell.launch());
        }
        let path = Path::new(key);
        if !path.is_absolute() || !path.is_file() {
            return None;
        }
        let real = fs::canonicalize(path).ok();
        let detected = shells.iter().find(|shell| {
            !shell.id.starts_with(detect::WSL_ID_PREFIX)
                && fs::canonicalize(&shell.path).ok() == real
        });
        Some(match detected {
            Some(shell) => shell.launch(),
            None => Launch {
                path: path.to_path_buf(),
                args: None,
                id: None,
                name: detect::file_stem(path),
            },
        })
    }

    /// The last detection's results (empty before the first one).
    pub fn detected(&self) -> Vec<DetectedShell> {
        self.shells.lock().unwrap().clone()
    }

    /// Manifest ids of the shells the last detection found.
    pub fn installed_ids(&self) -> Vec<String> {
        self.shells
            .lock()
            .unwrap()
            .iter()
            .filter_map(|shell| shell.manifest_id.clone())
            .collect()
    }

    /// The OS's own default shell (`$SHELL`, PowerShell…), detected or not.
    pub fn system_default(&self) -> Launch {
        let path = OS.default_shell();
        self.resolve(&path.to_string_lossy())
            .unwrap_or_else(|| Launch {
                name: detect::file_stem(&path),
                path,
                args: None,
                id: None,
            })
    }
}
