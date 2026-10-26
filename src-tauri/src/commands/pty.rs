// async so a slow PTY write never blocks the main (UI) thread

use std::path::PathBuf;

use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, State};

use crate::pty::{PtyError, PtyManager, SessionId, Spawned};

#[tauri::command]
pub async fn pty_spawn(
    app: AppHandle,
    ptys: State<'_, PtyManager>,
    shell: Option<PathBuf>,
    cwd: Option<PathBuf>,
    cols: u16,
    rows: u16,
    output: Channel<InvokeResponseBody>,
) -> Result<Spawned, PtyError> {
    ptys.spawn(app, shell, cwd, cols, rows, output)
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
