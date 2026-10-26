use tauri::{AppHandle, Emitter, Manager};

use crate::shells::{DetectedShell, ShellsState, UPDATED_EVENT, detect};

/// Finds installed shells and emits `shells-updated`. `force` (Rescan) ignores cached versions.
#[tauri::command]
pub async fn shells_detect(app: AppHandle, force: bool) -> Result<Vec<DetectedShell>, String> {
    let handle = app.clone();
    let shells =
        tauri::async_runtime::spawn_blocking(move || handle.state::<ShellsState>().detect(force))
            .await
            .map_err(|e| format!("shell detection stopped: {e}"))?;
    let _ = app.emit(UPDATED_EVENT, &shells);
    Ok(shells)
}

/// Where detection looks, shown while it runs.
#[tauri::command]
pub async fn shells_locations() -> Vec<String> {
    detect::locations()
}
