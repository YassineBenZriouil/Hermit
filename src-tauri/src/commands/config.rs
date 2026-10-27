use tauri::State;

use crate::config::settings::{FolderRule, Profile, Snippet};
use crate::config::{ConfigState, Snapshot, fonts};
use crate::platform::{OS, Platform};

#[tauri::command]
pub async fn config_load(config: State<'_, ConfigState>) -> Result<Snapshot, String> {
    Ok(config.snapshot())
}

/// Sets one setting, `key` being `section.field` as written in config.toml; `null` removes it,
/// so its default applies again.
#[tauri::command]
pub async fn config_set(
    config: State<'_, ConfigState>,
    key: String,
    value: serde_json::Value,
) -> Result<Snapshot, String> {
    config.set(&key, value)
}

/// Saves the whole profile list and folder rules (Settings → Profiles).
#[tauri::command]
pub async fn config_set_profiles(
    config: State<'_, ConfigState>,
    profiles: Vec<Profile>,
    folder_rules: Vec<FolderRule>,
) -> Result<Snapshot, String> {
    config.set_profiles(profiles, folder_rules)
}

/// Saves the whole snippet list (Settings → Snippets).
#[tauri::command]
pub async fn config_set_snippets(
    config: State<'_, ConfigState>,
    snippets: Vec<Snippet>,
) -> Result<Snapshot, String> {
    config.set_snippets(snippets)
}

/// Opens config.toml in the user's default editor.
#[tauri::command]
pub async fn config_open(config: State<'_, ConfigState>) -> Result<(), String> {
    let path = config.config_path();
    OS.open(&path.to_string_lossy())
        .map_err(|e| format!("couldn't open {}: {e}", path.display()))
}

#[tauri::command]
pub async fn monospace_fonts() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(fonts::monospace_families)
        .await
        .map_err(|e| e.to_string())
}
