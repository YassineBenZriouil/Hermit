// async so a slow PTY write never blocks the main (UI) thread

use std::path::PathBuf;

use serde::Serialize;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, State};

use crate::config::ConfigState;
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
}

/// Starts `shell` (a detected shell's id or an absolute path), else Hermit's default shell, else
/// the system's.
#[allow(clippy::too_many_arguments)] // Tauri passes each IPC argument separately
#[tauri::command]
pub async fn pty_spawn(
    app: AppHandle,
    ptys: State<'_, PtyManager>,
    shells: State<'_, ShellsState>,
    config: State<'_, ConfigState>,
    shell: Option<String>,
    cwd: Option<PathBuf>,
    cols: u16,
    rows: u16,
    output: Channel<InvokeResponseBody>,
) -> Result<Spawned, PtyError> {
    let (launch, fallback_from) = match shell {
        Some(key) => {
            let launch = shells.resolve(&key).ok_or_else(|| PtyError::Spawn {
                reason: "it isn't installed anymore. Rescan in Shells, or pick another shell"
                    .into(),
                shell: key,
            })?;
            (launch, None)
        }
        None => {
            let wanted = config.snapshot().settings.terminal.default_shell;
            match shells.resolve(&wanted) {
                Some(launch) => (launch, None),
                None => (
                    shells.system_default(),
                    (!wanted.is_empty()).then_some(wanted),
                ),
            }
        }
    };
    let id = ptys.spawn(
        app,
        launch.path.clone(),
        launch.args,
        cwd,
        cols,
        rows,
        output,
    )?;
    Ok(Spawned {
        id,
        shell: launch.path,
        shell_id: launch.id,
        shell_name: launch.name,
        fallback_from,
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
