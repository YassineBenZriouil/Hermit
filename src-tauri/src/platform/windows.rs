use std::env;
use std::io;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use portable_pty::MasterPty;

use super::{Platform, spawn_detached};

/// Keeps rundll32 and version checks from flashing a console window.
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

    fn open(&self, target: &str) -> io::Result<()> {
        // not `cmd /c start`: cmd would interpret `&` and `^` inside a URL
        let mut open = Command::new("rundll32.exe");
        open.args(["url.dll,FileProtocolHandler", target])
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

    fn manifest_key(&self) -> &'static str {
        "windows"
    }

    fn shell_dirs(&self) -> Vec<(PathBuf, &'static str)> {
        let mut dirs = Vec::new();
        if let Some(home) = env::var_os("USERPROFILE") {
            dirs.push((PathBuf::from(home).join(r"scoop\shims"), "Scoop"));
        }
        if let Some(local) = env::var_os("LOCALAPPDATA") {
            dirs.push((
                PathBuf::from(local).join(r"Microsoft\WinGet\Links"),
                "winget",
            ));
        }
        dirs
    }

    /// `System32\bash.exe` starts the default WSL distro, which is listed by name instead.
    fn is_launcher_alias(&self, path: &Path) -> bool {
        let system32 = env::var_os("SystemRoot").map(|root| PathBuf::from(root).join("System32"));
        path.file_name()
            .is_some_and(|name| name.eq_ignore_ascii_case("bash.exe"))
            && path
                .parent()
                .zip(system32)
                .is_some_and(|(dir, system32)| dir.as_os_str().eq_ignore_ascii_case(&system32))
    }

    fn wsl(&self) -> Option<PathBuf> {
        under_env("SystemRoot", r"System32\wsl.exe")
    }

    fn hide_console(&self, command: &mut Command) {
        command.creation_flags(CREATE_NO_WINDOW);
    }

    /// `%APPDATA%` (Roaming), as Tauri's `config_dir`.
    fn config_dir(&self) -> PathBuf {
        env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| super::home_dir().join("AppData").join("Roaming"))
    }

    /// `ver` prints "Microsoft Windows [Version 10.0.22631.4317]".
    fn os_version(&self) -> String {
        let mut ver = Command::new("cmd.exe");
        ver.args(["/d", "/c", "ver"])
            .creation_flags(CREATE_NO_WINDOW);
        ver.output()
            .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_string())
            .ok()
            .filter(|text| !text.is_empty())
            .unwrap_or_else(|| "Windows".into())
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

/// Pipes live in one machine-wide namespace, so the name carries the user.
pub fn control_endpoint(_dir: &Path) -> String {
    let user = env::var("USERNAME").unwrap_or_default();
    let user: String = user.chars().filter(char::is_ascii_alphanumeric).collect();
    format!("hermit-control-{user}")
}

pub fn control_listen(endpoint: &str) -> io::Result<interprocess::local_socket::Listener> {
    use interprocess::local_socket::{GenericNamespaced, ListenerOptions, ToNsName};
    ListenerOptions::new()
        .name(endpoint.to_ns_name::<GenericNamespaced>()?)
        .create_sync()
}

pub fn control_connect(endpoint: &str) -> io::Result<interprocess::local_socket::Stream> {
    use interprocess::local_socket::{GenericNamespaced, Stream, ToNsName, prelude::*};
    Stream::connect(endpoint.to_ns_name::<GenericNamespaced>()?)
}
