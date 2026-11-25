use std::io;
use std::path::PathBuf;
use std::process::Command;

use portable_pty::MasterPty;

use super::{Platform, spawn_detached, unix};

pub struct Linux;

impl Platform for Linux {
    /// `$SHELL`, else the user's entry in `/etc/passwd`, else bash, else sh.
    fn default_shell(&self) -> PathBuf {
        unix::shell_from_env()
            .or_else(passwd_shell)
            .or_else(|| unix::first_existing(&["/bin/bash", "/bin/sh"]))
            .unwrap_or_else(|| PathBuf::from("/bin/sh"))
    }

    fn open(&self, target: &str) -> io::Result<()> {
        let mut open = Command::new("xdg-open");
        open.arg(target);
        spawn_detached(open)
    }

    fn foreground_process(&self, master: &dyn MasterPty, shell_pid: Option<u32>) -> Option<String> {
        let pid = unix::foreground_pid(master, shell_pid)?;
        // arguments are NUL-separated, with a trailing NUL
        let cmdline = std::fs::read(format!("/proc/{pid}/cmdline")).ok()?;
        let args = String::from_utf8_lossy(&cmdline)
            .replace('\0', " ")
            .trim()
            .to_string();
        (!args.is_empty()).then_some(args)
    }

    fn manifest_key(&self) -> &'static str {
        "linux"
    }

    /// Homebrew on Linux (shared, then per user), then Nix.
    fn shell_dirs(&self) -> Vec<(PathBuf, &'static str)> {
        let mut dirs = vec![
            (PathBuf::from("/home/linuxbrew/.linuxbrew/bin"), "Homebrew"),
            (super::home_dir().join(".linuxbrew/bin"), "Homebrew"),
        ];
        dirs.extend(unix::nix_dirs());
        dirs
    }

    fn listed_shells(&self) -> Vec<PathBuf> {
        unix::listed_shells()
    }

    fn login_path(&self) -> Option<std::ffi::OsString> {
        unix::login_path(&self.default_shell())
    }

    /// `$XDG_CONFIG_HOME` when absolute, else `~/.config`, as Tauri's `config_dir`.
    fn config_dir(&self) -> PathBuf {
        std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .filter(|dir| dir.is_absolute())
            .unwrap_or_else(|| super::home_dir().join(".config"))
    }

    /// `PRETTY_NAME` from `/etc/os-release`.
    fn os_version(&self) -> String {
        std::fs::read_to_string("/etc/os-release")
            .ok()
            .and_then(|text| {
                text.lines()
                    .find_map(|line| line.strip_prefix("PRETTY_NAME="))
                    .map(|value| value.trim_matches('"').to_string())
            })
            .unwrap_or_else(|| "Linux".into())
    }
}

fn passwd_shell() -> Option<PathBuf> {
    let user = std::env::var("USER")
        .or_else(|_| std::env::var("LOGNAME"))
        .ok()?;
    let passwd = std::fs::read_to_string("/etc/passwd").ok()?;
    shell_for_user(&passwd, &user)
        .map(PathBuf::from)
        .filter(|path| path.is_absolute() && path.exists())
}

/// The shell field (7th) of `user`'s line in passwd-format text.
fn shell_for_user<'a>(passwd: &'a str, user: &str) -> Option<&'a str> {
    passwd.lines().find_map(|line| {
        let fields: Vec<&str> = line.split(':').collect();
        (fields.len() == 7 && fields[0] == user).then(|| fields[6])
    })
}
