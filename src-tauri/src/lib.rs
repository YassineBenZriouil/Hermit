// Layers from ARCHITECTURE.md §1; each module fills in during its phase (PHASES.md).
mod commands;
mod config;
mod platform;
mod pty;
mod shells;

use tauri::{Manager, RunEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(pty::PtyManager::default())
        .invoke_handler(tauri::generate_handler![
            commands::pty::pty_spawn,
            commands::pty::pty_write,
            commands::pty::pty_resize,
            commands::pty::pty_kill,
            commands::pty::pty_ack,
            commands::pty::pty_foreground_process,
            commands::system::open_url,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Hermit")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                app.state::<pty::PtyManager>().kill_all();
            }
        });
}
