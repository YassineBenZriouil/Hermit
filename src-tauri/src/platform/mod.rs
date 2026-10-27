//! Per-OS code behind one trait (ARCHITECTURE.md §1). The only place `cfg(target_os)` may appear.

use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;

use portable_pty::MasterPty;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(unix)]
mod unix;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "linux")]
pub use linux::Linux as Os;
#[cfg(target_os = "macos")]
pub use macos::MacOs as Os;
#[cfg(target_os = "windows")]
pub use windows::Windows as Os;

#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
compile_error!("Hermit supports macOS, Windows and Linux");

/// The running OS.
pub const OS: Os = Os;

pub trait Platform {
    /// The shell a new terminal starts when the user hasn't picked one.
    fn default_shell(&self) -> PathBuf;

    /// Arguments that start a shell the way this OS's own terminals do.
    fn login_args(&self) -> &'static [&'static str] {
        &[]
    }

    /// Environment variables set only when the inherited environment lacks them.
    fn env_defaults(&self) -> &'static [(&'static str, &'static str)] {
        &[]
    }

    /// What this OS needs for PTYs, added to the error when one can't be opened.
    fn pty_requirement(&self) -> Option<&'static str> {
        None
    }

    /// Opens a URL or a file path with the OS's default app. Callers check URL schemes first.
    fn open(&self, target: &str) -> io::Result<()>;

    /// Command line of the PTY's foreground process when it isn't the shell (`shell_pid`).
    fn foreground_process(&self, master: &dyn MasterPty, shell_pid: Option<u32>) -> Option<String>;

    /// This OS's key in the per-OS lists of `shells.json`.
    fn manifest_key(&self) -> &'static str;

    /// Folders searched for shells besides `PATH`, each with where it comes from.
    fn shell_dirs(&self) -> Vec<(PathBuf, &'static str)> {
        Vec::new()
    }

    /// Shells the OS lists itself (`/etc/shells`).
    fn listed_shells(&self) -> Vec<PathBuf> {
        Vec::new()
    }

    /// Executables that look like a shell but launch one listed another way.
    fn is_launcher_alias(&self, _path: &Path) -> bool {
        false
    }

    /// `wsl.exe`, when this OS can have WSL distros.
    fn wsl(&self) -> Option<PathBuf> {
        None
    }

    /// Keeps a helper process (version checks) from opening a console window.
    fn hide_console(&self, _command: &mut Command) {}

    /// The OS name and version for diagnostics ("macOS 15.1", "Ubuntu 24.04 LTS").
    fn os_version(&self) -> String;
}

/// Starts `command` and reaps it in the background so no zombie is left behind.
fn spawn_detached(mut command: Command) -> io::Result<()> {
    let mut child = command.spawn()?;
    thread::spawn(move || child.wait());
    Ok(())
}

pub fn home_dir() -> PathBuf {
    std::env::home_dir().unwrap_or_else(|| PathBuf::from("/"))
}
