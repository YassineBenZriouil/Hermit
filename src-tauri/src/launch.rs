//! What a new terminal runs, for panes the user opens and for the control API alike
//! (ARCHITECTURE.md §3): first match wins, `profile`, `shell`, the folder rule for `cwd`,
//! Hermit's default shell, the system's.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use serde::Serialize;

use crate::config::{ConfigState, profiles};
use crate::platform::{self, OS, Platform};
use crate::pty::{PtyError, SessionId, SpawnRequest};
use crate::shells::ShellsState;

/// What the caller asked to run; every field optional.
#[derive(Default)]
pub struct LaunchRequest {
    pub shell: Option<String>,
    pub profile: Option<String>,
    /// Lets a folder rule for `cwd` pick the profile when neither is given (new tabs).
    pub folder_rules: bool,
    pub cwd: Option<PathBuf>,
}

/// A resolved launch: the spawn request plus what the pane shows about it.
pub struct Resolved {
    pub request: SpawnRequest,
    pub shell_id: Option<String>,
    pub shell_name: String,
    pub fallback_from: Option<String>,
    pub profile: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Spawned {
    pub id: SessionId,
    /// Absolute path of the shell that was started.
    pub shell: PathBuf,
    /// The detected shell's id, so a restart runs the same shell.
    pub shell_id: Option<String>,
    pub shell_name: String,
    /// Hermit's default shell setting, when it named a shell that isn't installed and the
    /// system's default started instead.
    pub fallback_from: Option<String>,
    /// The profile it started with (picked, or from a folder rule).
    pub profile: Option<String>,
}

impl Resolved {
    pub fn spawned(self, id: SessionId) -> Spawned {
        Spawned {
            id,
            shell: self.request.program,
            shell_id: self.shell_id,
            shell_name: self.shell_name,
            fallback_from: self.fallback_from,
            profile: self.profile,
        }
    }
}

pub fn resolve(
    shells: &ShellsState,
    config: &ConfigState,
    request: LaunchRequest,
    cols: u16,
    rows: u16,
) -> Result<Resolved, PtyError> {
    let settings = config.snapshot().settings;
    let home = platform::home_dir();
    // a snippet's or layout's folder may start with ~
    let cwd = request
        .cwd
        .map(|path| profiles::expand_home(&path.to_string_lossy(), &home));
    let profile = match (&request.profile, &request.shell) {
        (Some(name), _) => {
            Some(
                profiles::find(&settings, name).ok_or_else(|| PtyError::Spawn {
                    shell: format!("profile {name}"),
                    reason: "it isn't in config.toml anymore. Pick another profile or shell".into(),
                })?,
            )
        }
        (None, None) if request.folder_rules => cwd
            .as_deref()
            .and_then(|folder| profiles::for_folder(&settings, folder, &home)),
        _ => None,
    };

    let wanted = profile.map_or(request.shell, |p| {
        Some(p.shell.clone()).filter(|s| !s.is_empty())
    });
    let (mut launch, fallback_from) = match wanted {
        Some(key) => {
            let launch = shells.resolve(&key).ok_or_else(|| PtyError::Spawn {
                reason: "it isn't installed anymore. Rescan in Shells, or pick another shell"
                    .into(),
                shell: key,
            })?;
            (launch, None)
        }
        None => {
            let wanted = settings.terminal.default_shell.clone();
            match shells.resolve(&wanted) {
                Some(launch) => (launch, None),
                None => (
                    shells.system_default(),
                    (!wanted.is_empty()).then_some(wanted),
                ),
            }
        }
    };

    let mut env = Vec::new();
    let mut start = cwd;
    if let Some(profile) = profile {
        if !profile.args.is_empty() {
            launch.args = Some(profile.args.clone());
        }
        env.extend(profile.env.clone());
        if start.is_none() {
            start = profiles::start_folder(profile, &home).map_err(|reason| PtyError::Spawn {
                shell: format!("profile {}", profile.name),
                reason,
            })?;
        }
    }

    Ok(Resolved {
        request: SpawnRequest {
            program: launch.path,
            args: launch.args,
            env,
            cwd: start,
            cols,
            rows,
        },
        shell_id: launch.id,
        shell_name: launch.name,
        fallback_from,
        profile: profile.map(|p| p.name.clone()),
    })
}

/// `PATH` as the user's terminals see it: an app opened from the Dock or Finder inherits a
/// shorter one, so it's read from a login shell once.
static SEARCH_PATH: LazyLock<Option<OsString>> =
    LazyLock::new(|| OS.login_path().or_else(|| std::env::var_os("PATH")));

/// `program` as an absolute path: as given when it's absolute, else the first match on the
/// user's `PATH` (with `.exe` tried too, for Windows).
pub fn find_program(program: &str) -> Option<PathBuf> {
    let path = Path::new(program);
    if path.is_absolute() {
        return path.is_file().then(|| path.to_path_buf());
    }
    if path.components().count() != 1 {
        return None;
    }
    let dirs = SEARCH_PATH.as_ref()?;
    std::env::split_paths(dirs)
        .flat_map(|dir| [dir.join(program), dir.join(format!("{program}.exe"))])
        .find(|candidate| candidate.is_file())
}
