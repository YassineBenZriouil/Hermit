//! Crash handling and "Copy diagnostics" (PHASES.md phase 10). The report holds versions, the OS,
//! detected shells and the end of the log: never environment variables or command history.

use std::fs;
use std::panic;
use std::path::PathBuf;
use std::sync::OnceLock;

use tauri::{AppHandle, Emitter, Manager};

use crate::platform::{OS, Platform};
use crate::shells::ShellsState;

/// The log file's name in the app's log folder (`hermit.log`).
pub const LOG_NAME: &str = "hermit";
/// A panic anywhere: the webview shows it and keeps running.
pub const ERROR_EVENT: &str = "app-error";
const LOG_TAIL_LINES: usize = 200;
/// The log rotates past this size, keeping a few older files.
pub const MAX_LOG_BYTES: u128 = 1024 * 1024;
pub const KEPT_LOGS: usize = 3;

static APP: OnceLock<AppHandle> = OnceLock::new();

/// Logs every panic with where it happened and tells the webview. With `panic = "unwind"` only
/// the thread that panicked stops (one command, one session reader), not the app.
pub fn install_panic_hook(app: AppHandle) {
    let _ = APP.set(app);
    let default = panic::take_hook();
    panic::set_hook(Box::new(move |info| {
        let at = info
            .location()
            .map(|l| format!(" at {}:{}", l.file(), l.line()))
            .unwrap_or_default();
        let message = info
            .payload()
            .downcast_ref::<&str>()
            .map(|s| (*s).to_string())
            .or_else(|| info.payload().downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "unknown panic".into());
        log::error!("panic{at}: {message}");
        if let Some(app) = APP.get() {
            let _ = app.emit(ERROR_EVENT, format!("{message}{at}"));
        }
        if cfg!(debug_assertions) {
            default(info);
        }
    }));
}

pub fn log_path(app: &AppHandle) -> Option<PathBuf> {
    Some(
        app.path()
            .app_log_dir()
            .ok()?
            .join(format!("{LOG_NAME}.log")),
    )
}

/// Versions, OS, detected shells and the last log lines, as plain text to paste in a report.
pub fn report(app: &AppHandle) -> String {
    let mut out = format!(
        "Hermit {}\nTauri {}\nOS: {} ({} {})\n",
        app.package_info().version,
        tauri::VERSION,
        OS.os_version(),
        std::env::consts::OS,
        std::env::consts::ARCH,
    );
    out.push_str("\nDetected shells:\n");
    let shells = app.state::<ShellsState>().detected();
    if shells.is_empty() {
        out.push_str("  (none yet)\n");
    }
    for shell in shells {
        out.push_str(&format!(
            "  {} {} · {} · {}{}\n",
            shell.name,
            shell.version.as_deref().unwrap_or("(no version)"),
            shell.path.display(),
            shell.source,
            shell.problem.map(|p| format!(" · {p}")).unwrap_or_default(),
        ));
    }
    out.push_str(&format!("\nLast {LOG_TAIL_LINES} log lines:\n"));
    let log = log_path(app)
        .and_then(|path| fs::read_to_string(path).ok())
        .unwrap_or_default();
    let lines: Vec<&str> = log.lines().collect();
    let tail = &lines[lines.len().saturating_sub(LOG_TAIL_LINES)..];
    if tail.is_empty() {
        out.push_str("  (empty)\n");
    }
    for line in tail {
        out.push_str(line);
        out.push('\n');
    }
    out
}
