//! Shell lookup and process queries shared by macOS and Linux.

use std::ffi::OsString;
use std::fs;
use std::io;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use interprocess::local_socket::{
    GenericFilePath, Listener, ListenerOptions, Stream, ToFsName, prelude::*,
};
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

pub fn control_endpoint(dir: &Path) -> String {
    dir.join("hermit.sock").display().to_string()
}

pub fn control_listen(endpoint: &str) -> io::Result<Listener> {
    if Path::new(endpoint).exists() {
        if control_connect(endpoint).is_ok() {
            return Err(io::Error::new(
                io::ErrorKind::AddrInUse,
                "another Hermit is already listening",
            ));
        }
        fs::remove_file(endpoint)?;
    }
    // `ListenerOptions::mode` uses fchmod, which macOS refuses on sockets; the 0700 folder covers the gap.
    let listener = ListenerOptions::new()
        .name(endpoint.to_fs_name::<GenericFilePath>()?)
        .create_sync()?;
    restrict_to_owner(Path::new(endpoint), false)?;
    Ok(listener)
}

pub fn control_connect(endpoint: &str) -> io::Result<Stream> {
    Stream::connect(endpoint.to_fs_name::<GenericFilePath>()?)
}

pub fn restrict_to_owner(path: &Path, dir: bool) -> io::Result<()> {
    fs::set_permissions(
        path,
        fs::Permissions::from_mode(if dir { 0o700 } else { 0o600 }),
    )
}

/// Printed around `$PATH` so the shell's own startup output can't be mistaken for it.
const PATH_MARK: &str = "__HERMIT_PATH__";
const LOGIN_PATH_TIMEOUT: Duration = Duration::from_secs(3);

/// `$PATH` as an interactive login shell sets it (`.zprofile`, `.zshrc`…); `None` when the shell
/// fails or takes over 3 s.
pub fn login_path(shell: &Path) -> Option<OsString> {
    let mut child = Command::new(shell)
        .args([
            "-l",
            "-i",
            "-c",
            &format!("printf '{PATH_MARK}%s{PATH_MARK}' \"$PATH\""),
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if started.elapsed() < LOGIN_PATH_TIMEOUT => {
                std::thread::sleep(Duration::from_millis(20));
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    let output = child.wait_with_output().ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    let path = text.split(PATH_MARK).nth(1)?;
    (!path.is_empty()).then(|| OsString::from(path))
}
