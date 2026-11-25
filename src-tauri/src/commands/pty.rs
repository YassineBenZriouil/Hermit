// async so a slow PTY write never blocks the main (UI) thread

use std::path::PathBuf;

use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, State};

use crate::config::ConfigState;
use crate::launch::{self, LaunchRequest, Spawned};
use crate::pty::{PtyError, PtyManager, SessionId, SessionInfo};
use crate::shells::ShellsState;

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
    let request = LaunchRequest {
        shell,
        profile,
        folder_rules: folder_rules.unwrap_or(false),
        cwd,
    };
    let resolved = launch::resolve(&shells, &config, request, cols, rows)?;
    let id = ptys
        .spawn(app, resolved.request.clone(), Some(output))
        .inspect_err(|e| log::warn!("{e}"))?;
    Ok(resolved.spawned(id))
}

/// Shows a session that's already running (one the control API started) in a pane: replays its
/// output history, then streams the rest.
#[tauri::command]
pub async fn pty_attach(
    ptys: State<'_, PtyManager>,
    id: SessionId,
    cols: u16,
    rows: u16,
    output: Channel<InvokeResponseBody>,
) -> Result<SessionInfo, PtyError> {
    ptys.attach(id, output, cols, rows)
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
