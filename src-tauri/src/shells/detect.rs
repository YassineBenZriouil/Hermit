//! Finds installed shells (ARCHITECTURE.md §4). Read-only: it never changes the system's default
//! shell. Only paths from known locations and manifest names are run, with a timeout and no shell
//! in between.

use std::env::{self, consts::EXE_SUFFIX};
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant, UNIX_EPOCH};

use regex::Regex;

use super::DetectedShell;
use super::manifest::{self, ENTRIES};
use crate::platform::{self, OS, Platform};

pub const WSL_ID_PREFIX: &str = "wsl:";
const CHECK_TIMEOUT: Duration = Duration::from_secs(2);
const POLL: Duration = Duration::from_millis(10);

struct Candidate {
    /// Index into the manifest; `None` for an OS default shell the manifest doesn't know.
    entry: Option<usize>,
    path: PathBuf,
    source: &'static str,
}

/// Every installed shell, without versions. `with_wsl` also asks WSL for its distros.
pub fn discover(with_wsl: bool) -> Vec<DetectedShell> {
    let mut candidates = Vec::new();
    let mut add = |entry: Option<usize>, path: PathBuf, source: &'static str| {
        if path.is_file() && !OS.is_launcher_alias(&path) {
            candidates.push(Candidate {
                entry,
                path,
                source,
            });
        }
    };

    let system_default = OS.default_shell();
    add(
        entry_for(&system_default),
        system_default.clone(),
        "system default",
    );
    for path in OS.listed_shells() {
        if let Some(entry) = entry_for(&path) {
            add(Some(entry), path, "/etc/shells");
        }
    }
    for (dir, source) in search_dirs() {
        for (index, entry) in ENTRIES.iter().enumerate() {
            for name in &entry.detect.names {
                add(Some(index), dir.join(format!("{name}{EXE_SUFFIX}")), source);
            }
        }
    }
    for (index, entry) in ENTRIES.iter().enumerate() {
        for pattern in entry
            .detect
            .paths
            .get(OS.manifest_key())
            .into_iter()
            .flatten()
        {
            for path in expand(pattern) {
                add(Some(index), path, "known location");
            }
        }
    }

    let default_real = fs::canonicalize(&system_default).ok();
    let mut shells: Vec<(Option<usize>, DetectedShell)> = dedupe(candidates)
        .into_iter()
        .map(|(candidate, real)| {
            let entry = candidate.entry.map(|index| &ENTRIES[index]);
            let shell = DetectedShell {
                id: entry.map_or_else(|| file_stem(&candidate.path), |e| e.id.clone()),
                name: entry.map_or_else(|| file_stem(&candidate.path), |e| e.name.clone()),
                args: entry.and_then(|e| e.args.clone()),
                version: None,
                problem: None,
                source: candidate.source.into(),
                system_default: Some(&real) == default_real.as_ref(),
                mtime: mtime(&candidate.path),
                manifest_id: entry.map(|e| e.id.clone()),
                path: candidate.path,
            };
            (candidate.entry, shell)
        })
        .collect();
    // system default first, then manifest order
    shells.sort_by_key(|(entry, shell)| (!shell.system_default, entry.unwrap_or(usize::MAX)));

    let mut shells: Vec<DetectedShell> = shells.into_iter().map(|(_, shell)| shell).collect();
    unique_ids(&mut shells);
    if with_wsl {
        shells.extend(wsl_shells());
    }
    shells
}

/// Fills in versions, in parallel. A shell whose path and mtime match `cached` keeps its cached
/// result instead of being run again.
pub fn check_versions(shells: &mut [DetectedShell], cached: &[DetectedShell]) {
    thread::scope(|scope| {
        for shell in shells.iter_mut() {
            let hit = cached
                .iter()
                .find(|c| c.path == shell.path && c.mtime.is_some() && c.mtime == shell.mtime);
            if let Some(hit) = hit {
                shell.version.clone_from(&hit.version);
                shell.problem.clone_from(&hit.problem);
                continue;
            }
            let Some(entry) = shell.manifest_id.as_deref().and_then(manifest::entry) else {
                continue;
            };
            if entry.detect.version_args.is_empty() {
                continue;
            }
            scope.spawn(move || match run(&shell.path, &entry.detect.version_args) {
                Ok(output) => {
                    let mut text = String::from_utf8_lossy(&output.stdout).into_owned();
                    text.push_str(&String::from_utf8_lossy(&output.stderr));
                    shell.version = extract_version(entry.detect.version_regex.as_ref(), &text);
                }
                Err(reason) => shell.problem = Some(format!("Version check failed: {reason}.")),
            });
        }
    });
}

/// The folders and files detection looks at, for the "Looking for shells…" state.
pub fn locations() -> Vec<String> {
    let mut locations: Vec<String> = Vec::new();
    if !OS.listed_shells().is_empty() {
        locations.push("/etc/shells".into());
    }
    locations.extend(
        search_dirs()
            .into_iter()
            .map(|(dir, _)| dir.display().to_string()),
    );
    for entry in ENTRIES.iter() {
        for pattern in entry
            .detect
            .paths
            .get(OS.manifest_key())
            .into_iter()
            .flatten()
        {
            locations.extend(expand_vars(pattern));
        }
    }
    if OS.wsl().is_some() {
        locations.push("WSL distros (wsl.exe -l)".into());
    }
    let mut unique = Vec::new();
    for location in locations {
        if !unique.contains(&location) {
            unique.push(location);
        }
    }
    unique
}

/// The version in a version check's output: the regex's first group, else its whole match;
/// without a regex, the first non-empty line.
pub fn extract_version(regex: Option<&Regex>, output: &str) -> Option<String> {
    let version = match regex {
        Some(regex) => {
            let captures = regex.captures(output)?;
            captures.get(1).or_else(|| captures.get(0))?.as_str()
        }
        None => output.lines().find(|line| !line.trim().is_empty())?,
    };
    Some(version.trim().to_string()).filter(|v| !v.is_empty())
}

/// Distro names from `wsl.exe -l -q`, which prints UTF-16LE (UTF-8 when `WSL_UTF8=1`).
pub fn parse_wsl_list(bytes: &[u8]) -> Vec<String> {
    let text = if bytes.contains(&0) {
        let units: Vec<u16> = bytes
            .as_chunks::<2>()
            .0
            .iter()
            .map(|pair| u16::from_le_bytes(*pair))
            .collect();
        String::from_utf16_lossy(&units)
    } else {
        String::from_utf8_lossy(bytes).into_owned()
    };
    text.lines()
        .map(|line| {
            line.trim_matches(|c: char| c == '\0' || c == '\u{feff}' || c.is_whitespace())
                .to_string()
        })
        .filter(|line| !line.is_empty())
        .collect()
}

/// One candidate per real file (symlinks resolved), keeping the shortest path to it, in the
/// order first seen.
fn dedupe(candidates: Vec<Candidate>) -> Vec<(Candidate, PathBuf)> {
    let mut kept: Vec<(Candidate, PathBuf)> = Vec::new();
    for candidate in candidates {
        let Ok(real) = fs::canonicalize(&candidate.path) else {
            continue;
        };
        match kept.iter_mut().find(|(_, other)| *other == real) {
            Some((existing, _)) => {
                if candidate.path.as_os_str().len() < existing.path.as_os_str().len() {
                    existing.path = candidate.path;
                    existing.source = candidate.source;
                }
                // a known shell wins over the unknown OS default it turned out to be
                if existing.entry.is_none() {
                    existing.entry = candidate.entry;
                }
            }
            None => kept.push((candidate, real)),
        }
    }
    kept
}

/// The first copy of a shell keeps the manifest id (`bash`); others get `bash:<path>`.
fn unique_ids(shells: &mut [DetectedShell]) {
    for index in 0..shells.len() {
        if shells[..index].iter().any(|s| s.id == shells[index].id) {
            shells[index].id = format!("{}:{}", shells[index].id, shells[index].path.display());
        }
    }
}

fn wsl_shells() -> Vec<DetectedShell> {
    let Some(wsl) = OS.wsl() else {
        return Vec::new();
    };
    // fails cleanly when WSL isn't installed or has no distros: the stub exits non-zero
    let Ok(output) = run(&wsl, &["-l".into(), "-q".into()]) else {
        return Vec::new();
    };
    if !output.status.success() {
        return Vec::new();
    }
    parse_wsl_list(&output.stdout)
        .into_iter()
        // Docker Desktop's internal distros aren't shells
        .filter(|distro| !distro.starts_with("docker-desktop"))
        .map(|distro| DetectedShell {
            id: format!("{WSL_ID_PREFIX}{distro}"),
            name: format!("{distro} (WSL)"),
            path: wsl.clone(),
            args: Some(vec!["-d".into(), distro]),
            version: None,
            problem: None,
            source: "WSL".into(),
            system_default: false,
            mtime: None,
            manifest_id: None,
        })
        .collect()
}

/// `PATH` (absolute folders only), then the OS's shell folders.
fn search_dirs() -> Vec<(PathBuf, &'static str)> {
    let path = env::var_os("PATH").unwrap_or_default();
    let mut dirs: Vec<(PathBuf, &'static str)> = env::split_paths(&path)
        .filter(|dir| dir.is_absolute())
        .map(|dir| (dir, "PATH"))
        .collect();
    dirs.extend(OS.shell_dirs());
    dirs
}

/// The manifest entry whose executable names include this file's name.
fn entry_for(path: &Path) -> Option<usize> {
    let stem = file_stem(path);
    ENTRIES
        .iter()
        .position(|entry| entry.detect.names.contains(&stem))
}

/// `/bin/zsh` → `zsh`, `C:\…\pwsh.exe` → `pwsh`.
pub fn file_stem(path: &Path) -> String {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    name.strip_suffix(EXE_SUFFIX).unwrap_or(&name).to_string()
}

fn mtime(path: &Path) -> Option<u64> {
    let modified = fs::metadata(path).ok()?.modified().ok()?;
    Some(modified.duration_since(UNIX_EPOCH).ok()?.as_secs())
}

/// A manifest path: `%VAR%` and a leading `~` expanded, each `*` segment matching any folder.
fn expand(pattern: &str) -> Vec<PathBuf> {
    let Some(text) = expand_vars(pattern) else {
        return Vec::new();
    };
    let path = match text.strip_prefix("~/") {
        Some(rest) => platform::home_dir().join(rest),
        None => PathBuf::from(text),
    };
    let mut paths = vec![PathBuf::new()];
    for component in path.components() {
        if component == Component::Normal("*".as_ref()) {
            paths = paths
                .iter()
                .flat_map(|base| fs::read_dir(base).into_iter().flatten().flatten())
                .map(|entry| entry.path())
                .filter(|dir| dir.is_dir())
                .collect();
            paths.sort();
        } else {
            paths.iter_mut().for_each(|path| path.push(component));
        }
    }
    paths.retain(|path| path.is_absolute());
    paths
}

/// `%ProgramFiles%\PowerShell` → `C:\Program Files\PowerShell`; `None` when a variable is unset.
pub(super) fn expand_vars(pattern: &str) -> Option<String> {
    let mut parts = pattern.split('%');
    let mut text = parts.next()?.to_string();
    while let Some(name) = parts.next() {
        let rest = parts.next()?;
        text.push_str(&env::var(name).ok()?);
        text.push_str(rest);
    }
    Some(text)
}

/// Runs `path args` directly (no shell), with stdin closed, for at most `CHECK_TIMEOUT`.
fn run(path: &Path, args: &[String]) -> Result<Output, String> {
    let mut command = Command::new(path);
    command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    OS.hide_console(&mut command);
    let mut child = command
        .spawn()
        .map_err(|e| format!("couldn't run it ({e})"))?;
    let (Some(mut stdout), Some(mut stderr)) = (child.stdout.take(), child.stderr.take()) else {
        return Err("its output couldn't be read".into());
    };
    // version output is a line or two, so reading one pipe after the other can't fill either
    let (output_tx, output_rx) = mpsc::channel();
    thread::spawn(move || {
        let (mut out, mut err) = (Vec::new(), Vec::new());
        let _ = stdout.read_to_end(&mut out);
        let _ = stderr.read_to_end(&mut err);
        let _ = output_tx.send((out, err));
    });

    let started = Instant::now();
    let timed_out = || format!("it didn't answer within {} s", CHECK_TIMEOUT.as_secs());
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if started.elapsed() < CHECK_TIMEOUT => thread::sleep(POLL),
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(timed_out());
            }
            Err(e) => return Err(e.to_string()),
        }
    };
    // a child it started may still hold the pipes open
    let (stdout, stderr) = output_rx
        .recv_timeout(CHECK_TIMEOUT.saturating_sub(started.elapsed()).max(POLL))
        .map_err(|_| timed_out())?;
    Ok(Output {
        status,
        stdout,
        stderr,
    })
}
