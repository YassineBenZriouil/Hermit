use std::io;
use std::path::PathBuf;
use std::process::Command;

use portable_pty::MasterPty;

use super::{Platform, spawn_detached, unix};

pub struct MacOs;

impl Platform for MacOs {
    /// `$SHELL`, else zsh (the default since macOS 10.15), else sh.
    fn default_shell(&self) -> PathBuf {
        unix::shell_from_env()
            .or_else(|| unix::first_existing(&["/bin/zsh", "/bin/sh"]))
            .unwrap_or_else(|| PathBuf::from("/bin/sh"))
    }

    /// macOS terminals start login shells, so PATH from `.zprofile` / `.bash_profile` is loaded.
    fn login_args(&self) -> &'static [&'static str] {
        &["-l"]
    }

    /// Apps opened from Finder get no LANG, and shells then fall back to ASCII.
    fn env_defaults(&self) -> &'static [(&'static str, &'static str)] {
        &[("LANG", "en_US.UTF-8")]
    }

    fn open(&self, target: &str) -> io::Result<()> {
        let mut open = Command::new("/usr/bin/open");
        open.arg(target);
        spawn_detached(open)
    }

    fn foreground_process(&self, master: &dyn MasterPty, shell_pid: Option<u32>) -> Option<String> {
        let pid = unix::foreground_pid(master, shell_pid)?;
        let output = Command::new("/bin/ps")
            .args(["-o", "args=", "-p", &pid.to_string()])
            .output()
            .ok()?;
        let args = String::from_utf8_lossy(&output.stdout).trim().to_string();
        (!args.is_empty()).then_some(args)
    }
}
