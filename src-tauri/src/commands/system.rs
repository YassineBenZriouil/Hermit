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
    OS.open_url(&url)
        .map_err(|e| format!("couldn't open {url}: {e}"))
}
