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
        .setup(|app| {
            let dir = app.path().config_dir()?.join("hermit");
            app.manage(config::ConfigState::open(dir.clone())?);
            app.manage(shells::ShellsState::open(&dir));
            config::watch(app.handle().clone())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::pty::pty_spawn,
            commands::pty::pty_write,
            commands::pty::pty_resize,
            commands::pty::pty_kill,
            commands::pty::pty_ack,
            commands::pty::pty_foreground_process,
            commands::shells::shells_detect,
            commands::shells::shells_locations,
            commands::system::open_url,
            commands::config::config_load,
            commands::config::config_set,
            commands::config::config_open,
            commands::config::monospace_fonts,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Hermit")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                app.state::<pty::PtyManager>().kill_all();
            }
        });
}
