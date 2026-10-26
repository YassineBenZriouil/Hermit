//! Shell lookup and process queries shared by macOS and Linux.

use std::path::PathBuf;

use portable_pty::MasterPty;

/// `$SHELL` when it's an absolute path that exists.
pub fn shell_from_env() -> Option<PathBuf> {
    std::env::var_os("SHELL")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute() && path.exists())
}

/// Absolute paths listed in `/etc/shells`.
pub fn listed_shells() -> Vec<PathBuf> {
    std::fs::read_to_string("/etc/shells")
        .map(|text| parse_etc_shells(&text))
        .unwrap_or_default()
}

/// One path per line; `#` starts a comment; blanks and repeats are dropped.
pub fn parse_etc_shells(text: &str) -> Vec<PathBuf> {
    let mut paths: Vec<PathBuf> = Vec::new();
    for line in text.lines() {
        let path = line.split('#').next().unwrap_or_default().trim();
        if path.starts_with('/') && !paths.iter().any(|p| p.as_os_str() == path) {
            paths.push(PathBuf::from(path));
        }
    }
    paths
}

/// Nix profile folders: the user's, then the system's (NixOS and nix-darwin).
pub fn nix_dirs() -> Vec<(PathBuf, &'static str)> {
    [
        super::home_dir().join(".nix-profile/bin"),
        PathBuf::from("/run/current-system/sw/bin"),
        PathBuf::from("/nix/var/nix/profiles/default/bin"),
    ]
    .into_iter()
    .map(|dir| (dir, "Nix"))
    .collect()
}

pub fn first_existing(paths: &[&str]) -> Option<PathBuf> {
    paths.iter().map(PathBuf::from).find(|path| path.exists())
}

/// The PTY's foreground process group leader, unless that's the shell.
pub fn foreground_pid(master: &dyn MasterPty, shell_pid: Option<u32>) -> Option<u32> {
    let leader = u32::try_from(master.process_group_leader()?).ok()?;
    (Some(leader) != shell_pid).then_some(leader)
}
