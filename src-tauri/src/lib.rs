// Layers from ARCHITECTURE.md §1; each module fills in during its phase (PHASES.md).
pub mod cli;
mod commands;
mod config;
mod control;
mod diagnostics;
mod launch;
mod platform;
mod pty;
mod shells;

use tauri::{Manager, RunEvent};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let log = tauri_plugin_log::Builder::new()
        .clear_targets()
        .target(Target::new(TargetKind::LogDir {
            file_name: Some(diagnostics::LOG_NAME.into()),
        }))
        .max_file_size(diagnostics::MAX_LOG_BYTES)
        .rotation_strategy(RotationStrategy::KeepSome(diagnostics::KEPT_LOGS))
        .level(log::LevelFilter::Info);
    // the terminal that runs `tauri dev` shows the log too
    let log = if cfg!(debug_assertions) {
        log.target(Target::new(TargetKind::Stdout))
    } else {
        log
    };

    tauri::Builder::default()
        .plugin(log.build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(pty::PtyManager::default())
        .manage(control::ControlState::default())
        .setup(|app| {
            diagnostics::install_panic_hook(app.handle().clone());
            log::info!("Hermit {} starting", app.package_info().version);
            let dir = app.path().config_dir()?.join("hermit");
            app.manage(config::ConfigState::open(dir.clone())?);
            app.manage(shells::ShellsState::open(&dir));
            config::watch(app.handle().clone())?;
            // the app works without the control API, so a socket that can't open is logged only
            match control::start(app.handle().clone(), &control::dir()) {
                Ok(endpoint) => app
                    .state::<pty::PtyManager>()
                    .set_base_env(vec![("HERMIT_CONTROL".into(), endpoint)]),
                Err(e) => log::warn!("control API not started: {e}"),
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::pty::pty_spawn,
            commands::pty::pty_attach,
            commands::pty::pty_write,
            commands::pty::pty_resize,
            commands::pty::pty_kill,
            commands::pty::pty_ack,
            commands::pty::pty_foreground_process,
            commands::shells::shells_detect,
            commands::shells::shells_locations,
            commands::shells::shells_installable,
            commands::shells::shells_install,
            commands::system::open_url,
            commands::system::diagnostics,
            commands::config::config_load,
            commands::config::config_set,
            commands::config::config_set_profiles,
            commands::config::config_set_snippets,
            commands::layouts::layout_list,
            commands::layouts::layout_save,
            commands::layouts::layout_load,
            commands::config::config_open,
            commands::config::monospace_fonts,
            commands::control::control_respond,
            commands::control::control_sync,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Hermit")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                app.state::<pty::PtyManager>().kill_all();
                let endpoint = app.state::<control::ControlState>().endpoint();
                control::stop(&control::dir(), endpoint.as_deref());
            }
        });
}
