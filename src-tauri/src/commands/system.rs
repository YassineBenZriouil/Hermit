use tauri::AppHandle;

use crate::diagnostics;
use crate::platform::{OS, Platform};

/// Schemes a link in terminal output may open (ARCHITECTURE.md §8).
const OPENABLE_SCHEMES: [&str; 3] = ["http://", "https://", "file://"];

#[tauri::command]
pub async fn open_url(url: String) -> Result<(), String> {
    let lower = url.to_ascii_lowercase();
    if !OPENABLE_SCHEMES
        .iter()
        .any(|scheme| lower.starts_with(scheme))
        || url.chars().any(char::is_control)
    {
        return Err(format!(
            "Hermit only opens http, https and file links, not {url}"
        ));
    }
    OS.open(&url)
        .map_err(|e| format!("couldn't open {url}: {e}"))
}

/// Versions, OS, detected shells and the last log lines, for "Copy diagnostics".
#[tauri::command]
pub async fn diagnostics(app: AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || diagnostics::report(&app))
        .await
        .map_err(|e| e.to_string())
}
