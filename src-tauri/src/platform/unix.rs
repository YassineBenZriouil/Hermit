//! Shell lookup and process queries shared by macOS and Linux.

use std::path::PathBuf;

use portable_pty::MasterPty;

/// `$SHELL` when it's an absolute path that exists.
pub fn shell_from_env() -> Option<PathBuf> {
    std::env::var_os("SHELL")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute() && path.exists())
}

pub fn first_existing(paths: &[&str]) -> Option<PathBuf> {
    paths.iter().map(PathBuf::from).find(|path| path.exists())
}

/// The PTY's foreground process group leader, unless that's the shell.
pub fn foreground_pid(master: &dyn MasterPty, shell_pid: Option<u32>) -> Option<u32> {
    let leader = u32::try_from(master.process_group_leader()?).ok()?;
    (Some(leader) != shell_pid).then_some(leader)
}
