// async so a slow PTY write never blocks the main (UI) thread

use std::path::PathBuf;

use serde::Serialize;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, State};

use crate::config::{ConfigState, profiles};
use crate::platform;
use crate::pty::{PtyError, PtyManager, SessionId};
use crate::shells::ShellsState;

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

/// Starts a shell in a new PTY. What runs, first match wins: `profile` (by name), `shell` (a
/// detected shell's id or an absolute path), the folder rule for `cwd` when `folder_rules` is
/// set, Hermit's default shell, the system's. `cwd` beats a profile's folder.
#[allow(clippy::too_many_arguments)] // Tauri passes each IPC argument separately
#[tauri::command]
pub async fn pty_spawn(
    app: AppHandle,
    ptys: State<'_, PtyManager>,
    shells: State<'_, ShellsState>,
    config: State<'_, ConfigState>,
    shell: Option<String>,
    profile: Option<String>,
    folder_rules: Option<bool>,
    cwd: Option<PathBuf>,
    cols: u16,
    rows: u16,
    output: Channel<InvokeResponseBody>,
) -> Result<Spawned, PtyError> {
    let settings = config.snapshot().settings;
    let home = platform::home_dir();
    // a snippet's or layout's folder may start with ~
    let cwd = cwd.map(|path| profiles::expand_home(&path.to_string_lossy(), &home));
    let profile = match (&profile, &shell) {
        (Some(name), _) => {
            Some(
                profiles::find(&settings, name).ok_or_else(|| PtyError::Spawn {
                    shell: format!("profile {name}"),
                    reason: "it isn't in config.toml anymore. Pick another profile or shell".into(),
                })?,
            )
        }
        (None, None) if folder_rules.unwrap_or(false) => cwd
            .as_deref()
            .and_then(|folder| profiles::for_folder(&settings, folder, &home)),
        _ => None,
    };

    let wanted = profile.map_or(shell, |p| Some(p.shell.clone()).filter(|s| !s.is_empty()));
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

    let id = ptys
        .spawn(
            app,
            launch.path.clone(),
            launch.args,
            &env,
            start,
            cols,
            rows,
            output,
        )
        .inspect_err(|e| log::warn!("{e}"))?;
    Ok(Spawned {
        id,
        shell: launch.path,
        shell_id: launch.id,
        shell_name: launch.name,
        fallback_from,
        profile: profile.map(|p| p.name.clone()),
    })
}

#[tauri::command]
pub async fn pty_write(
    ptys: State<'_, PtyManager>,
    id: SessionId,
    data: String,
) -> Result<(), PtyError> {
    ptys.write(id, data.as_bytes())
}

#[tauri::command]
pub async fn pty_resize(
    ptys: State<'_, PtyManager>,
    id: SessionId,
    cols: u16,
    rows: u16,
) -> Result<(), PtyError> {
    ptys.resize(id, cols, rows)
}

#[tauri::command]
pub async fn pty_kill(ptys: State<'_, PtyManager>, id: SessionId) -> Result<(), PtyError> {
    ptys.kill(id)
}

/// What's running in the foreground (`None`: just the shell), asked before closing a tab.
#[tauri::command]
pub async fn pty_foreground_process(
    ptys: State<'_, PtyManager>,
    id: SessionId,
) -> Result<Option<String>, PtyError> {
    ptys.foreground_process(id)
}

/// The webview reports bytes it has drawn, which lets a paused reader continue.
#[tauri::command]
pub async fn pty_ack(
    ptys: State<'_, PtyManager>,
    id: SessionId,
    bytes: usize,
) -> Result<(), PtyError> {
    ptys.ack(id, bytes)
}
