use tauri::State;

use crate::config::ConfigState;
use crate::config::layouts::{self, Layout, Loaded};
use crate::platform;
use crate::shells::ShellsState;

/// Saved layout names, sorted.
#[tauri::command]
pub async fn layout_list(config: State<'_, ConfigState>) -> Result<Vec<String>, String> {
    Ok(layouts::list(&config.layouts_dir()))
}

#[tauri::command]
pub async fn layout_save(
    config: State<'_, ConfigState>,
    name: String,
    layout: Layout,
) -> Result<(), String> {
    layouts::save(&config.layouts_dir(), &name, &layout)
}

/// The layout with missing shells, profiles and folders replaced by defaults, and a sentence for
/// each replacement.
#[tauri::command]
pub async fn layout_load(
    config: State<'_, ConfigState>,
    shells: State<'_, ShellsState>,
    name: String,
) -> Result<Loaded, String> {
    let layout = layouts::load(&config.layouts_dir(), &name)?;
    let settings = config.snapshot().settings;
    Ok(layouts::check(
        layout,
        &settings,
        &platform::home_dir(),
        &|shell| shells.resolve(shell).is_some(),
    ))
}
