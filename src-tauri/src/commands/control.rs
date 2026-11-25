//! The webview's side of the control API: answering layout requests and reporting its tabs.

use serde_json::Value;
use tauri::State;

use crate::control::{ControlState, Workspace};

/// The window's answer to a `control-request`: `result` when applied, else `error`.
#[tauri::command]
pub fn control_respond(
    control: State<'_, ControlState>,
    id: u64,
    result: Option<Value>,
    error: Option<String>,
) {
    control.respond(
        id,
        error.map_or_else(|| Ok(result.unwrap_or(Value::Null)), Err),
    );
}

/// The window's tabs and panes, sent after each change so `terminal.list` can say where each
/// session shows.
#[tauri::command]
pub fn control_sync(control: State<'_, ControlState>, workspace: Workspace) {
    control.set_workspace(workspace);
}
