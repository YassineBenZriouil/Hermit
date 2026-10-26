use std::env;
use std::io;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;

use portable_pty::MasterPty;

use super::{Platform, spawn_detached};

/// Keeps rundll32 from flashing a console window.
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub struct Windows;

impl Platform for Windows {
    /// PowerShell 7, else Windows PowerShell, else cmd.
    fn default_shell(&self) -> PathBuf {
        on_path("pwsh.exe")
            .or_else(|| under_env("ProgramFiles", r"PowerShell\7\pwsh.exe"))
            .or_else(|| on_path("powershell.exe"))
            .or_else(|| {
                under_env(
                    "SystemRoot",
                    r"System32\WindowsPowerShell\v1.0\powershell.exe",
                )
            })
            .or_else(|| {
                env::var_os("ComSpec")
                    .map(PathBuf::from)
                    .filter(|path| path.is_file())
            })
            .unwrap_or_else(|| PathBuf::from(r"C:\Windows\System32\cmd.exe"))
    }

    fn pty_requirement(&self) -> Option<&'static str> {
        Some("Hermit needs Windows 10 version 1809 or later (ConPTY)")
    }

    fn open_url(&self, url: &str) -> io::Result<()> {
        // not `cmd /c start`: cmd would interpret `&` and `^` inside the URL
        let mut open = Command::new("rundll32.exe");
        open.args(["url.dll,FileProtocolHandler", url])
            .creation_flags(CREATE_NO_WINDOW);
        spawn_detached(open)
    }

    // shortcut: ConPTY exposes no foreground process group, so closing a tab never asks on
    // Windows; walk the shell's process tree (owner chose to wait) when this is needed.
    fn foreground_process(
        &self,
        _master: &dyn MasterPty,
        _shell_pid: Option<u32>,
    ) -> Option<String> {
        None
    }
}

fn on_path(exe: &str) -> Option<PathBuf> {
    env::split_paths(&env::var_os("PATH")?)
        .map(|dir| dir.join(exe))
        .find(|path| path.is_file())
}

fn under_env(var: &str, relative: &str) -> Option<PathBuf> {
    Some(PathBuf::from(env::var_os(var)?).join(relative)).filter(|path| path.is_file())
}
