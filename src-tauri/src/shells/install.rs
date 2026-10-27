//! Installs a manifest shell through the OS package manager (ARCHITECTURE.md §5). Hermit only
//! builds the argv; it runs in a visible terminal tab, so `sudo` and UAC prompt where they
//! normally do. Nothing goes through a shell string.

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use regex::Regex;
use serde::Serialize;

use super::detect::expand_vars;
use super::manifest::{self, Entry, Method};
use crate::platform::{OS, Platform};

static PACKAGE_NAME: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[A-Za-z0-9._+-]+$").expect("package name pattern"));

/// What an install runs, shown to the user before it runs.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallPlan {
    pub shell_id: String,
    pub shell_name: String,
    pub license: String,
    /// The manifest's `via`: `brew`, `winget`, `apt`, `dnf`, `pacman` or `zypper`.
    pub method: String,
    /// The package manager's name for people: "Homebrew".
    pub manager: String,
    /// Exactly what runs; the first item is an absolute path when the manager was found.
    pub argv: Vec<String>,
    /// Prefixed with `sudo` (apt, dnf, pacman, zypper); winget asks for UAC itself.
    pub needs_admin: bool,
    pub package_manager_found: bool,
    /// The manager's official install page, for when it isn't found.
    pub install_page: String,
}

struct Manager {
    via: &'static str,
    name: &'static str,
    program: &'static str,
    /// Arguments between the program and the package name.
    install_args: &'static [&'static str],
    needs_sudo: bool,
    /// Where it lives besides `PATH`; `%VAR%` expands.
    known_paths: &'static [&'static str],
    install_page: &'static str,
}

const MANAGERS: [Manager; 6] = [
    Manager {
        via: "brew",
        name: "Homebrew",
        program: "brew",
        install_args: &["install"],
        needs_sudo: false,
        known_paths: &[
            "/opt/homebrew/bin/brew",
            "/usr/local/bin/brew",
            "/home/linuxbrew/.linuxbrew/bin/brew",
        ],
        install_page: "https://brew.sh",
    },
    Manager {
        via: "winget",
        name: "winget",
        program: "winget",
        install_args: &["install", "--exact", "--id"],
        needs_sudo: false,
        known_paths: &[r"%LOCALAPPDATA%\Microsoft\WindowsApps\winget.exe"],
        install_page: "https://learn.microsoft.com/windows/package-manager/winget/",
    },
    Manager {
        via: "apt",
        name: "APT",
        program: "apt",
        install_args: &["install"],
        needs_sudo: true,
        known_paths: &["/usr/bin/apt"],
        install_page: "https://wiki.debian.org/Apt",
    },
    Manager {
        via: "dnf",
        name: "DNF",
        program: "dnf",
        install_args: &["install"],
        needs_sudo: true,
        known_paths: &["/usr/bin/dnf"],
        install_page: "https://dnf.readthedocs.io",
    },
    Manager {
        via: "pacman",
        name: "pacman",
        program: "pacman",
        install_args: &["-S"],
        needs_sudo: true,
        known_paths: &["/usr/bin/pacman"],
        install_page: "https://wiki.archlinux.org/title/Pacman",
    },
    Manager {
        via: "zypper",
        name: "zypper",
        program: "zypper",
        install_args: &["install"],
        needs_sudo: true,
        known_paths: &["/usr/bin/zypper"],
        install_page: "https://en.opensuse.org/Portal:Zypper",
    },
];

const SUDO_PATHS: &[&str] = &["/usr/bin/sudo", "/bin/sudo"];

/// Which Linux family uses which manager, matched against `/etc/os-release` `ID` and `ID_LIKE`.
const DISTRO_MANAGERS: [(&str, &str); 12] = [
    ("debian", "apt"),
    ("ubuntu", "apt"),
    ("fedora", "dnf"),
    ("rhel", "dnf"),
    ("centos", "dnf"),
    ("arch", "pacman"),
    ("manjaro", "pacman"),
    ("endeavouros", "pacman"),
    ("opensuse", "zypper"),
    ("suse", "zypper"),
    ("sles", "zypper"),
    ("opensuse-tumbleweed", "zypper"),
];

/// The plan for installing manifest shell `shell_id` on this machine.
pub fn plan_install(shell_id: &str) -> Result<InstallPlan, String> {
    let entry = manifest::entry(shell_id)
        .ok_or_else(|| format!("Hermit doesn't know a shell `{shell_id}`"))?;
    let distro = fs::read_to_string("/etc/os-release")
        .map(|text| distro_ids(&text))
        .unwrap_or_default();
    plan(entry, OS.manifest_key(), &distro, &locate)
}

/// Every manifest shell that has an install method on this OS and isn't in `installed`
/// (manifest ids of detected shells).
pub fn installable(installed: &[String]) -> Vec<InstallPlan> {
    manifest::ENTRIES
        .iter()
        .filter(|entry| !installed.contains(&entry.id))
        .filter(|entry| !methods(entry, OS.manifest_key()).is_empty())
        .filter_map(|entry| plan_install(&entry.id).ok())
        .collect()
}

/// Picks a method and builds its argv. `os` is the manifest key, `distro` the os-release ids
/// (Linux), `locate` finds a program. Every `via` and package name is checked here, so a bad
/// manifest entry never reaches a command line.
pub fn plan(
    entry: &Entry,
    os: &str,
    distro: &[String],
    locate: &dyn Fn(&str, &[&str]) -> Option<PathBuf>,
) -> Result<InstallPlan, String> {
    let methods = methods(entry, os);
    if methods.is_empty() {
        return Err(format!("{} has no install method on this OS", entry.name));
    }
    for method in methods {
        validate(method)?;
    }

    // the distro's own manager, else the first one present, else the first listed
    let distro_pick = methods.iter().find(|method| {
        DISTRO_MANAGERS
            .iter()
            .any(|(id, via)| *via == method.via && distro.iter().any(|d| d == id))
    });
    let present = |method: &&Method| {
        let manager = manager(&method.via).expect("validated");
        locate(manager.program, manager.known_paths).is_some()
    };
    let method = distro_pick
        .or_else(|| methods.iter().find(present))
        .unwrap_or(&methods[0]);
    let manager = manager(&method.via).expect("validated");

    let program = locate(manager.program, manager.known_paths);
    let sudo = if manager.needs_sudo {
        locate("sudo", SUDO_PATHS)
    } else {
        None
    };
    let found = program.is_some() && (!manager.needs_sudo || sudo.is_some());

    let mut argv = Vec::new();
    if manager.needs_sudo {
        argv.push(display(sudo, "sudo"));
    }
    argv.push(display(program, manager.program));
    argv.extend(manager.install_args.iter().map(|arg| (*arg).to_string()));
    argv.push(method.package.clone());

    Ok(InstallPlan {
        shell_id: entry.id.clone(),
        shell_name: entry.name.clone(),
        license: entry.license.clone(),
        method: method.via.clone(),
        manager: manager.name.into(),
        argv,
        needs_admin: manager.needs_sudo,
        package_manager_found: found,
        install_page: manager.install_page.into(),
    })
}

/// `ID` and the words of `ID_LIKE` from `/etc/os-release`, lowercased.
pub fn distro_ids(os_release: &str) -> Vec<String> {
    let mut ids = Vec::new();
    for line in os_release.lines() {
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        if key.trim() == "ID" || key.trim() == "ID_LIKE" {
            let value = value.trim().trim_matches(|c| c == '"' || c == '\'');
            ids.extend(value.split_whitespace().map(str::to_ascii_lowercase));
        }
    }
    ids
}

fn methods<'a>(entry: &'a Entry, os: &str) -> &'a [Method] {
    entry.install.get(os).map_or(&[], Vec::as_slice)
}

fn manager(via: &str) -> Option<&'static Manager> {
    MANAGERS.iter().find(|manager| manager.via == via)
}

fn validate(method: &Method) -> Result<(), String> {
    if manager(&method.via).is_none() {
        return Err(format!(
            "`{}` isn't a package manager Hermit uses",
            method.via
        ));
    }
    if !PACKAGE_NAME.is_match(&method.package) {
        return Err(format!("`{}` isn't a valid package name", method.package));
    }
    Ok(())
}

fn display(path: Option<PathBuf>, program: &str) -> String {
    path.map_or_else(|| program.to_string(), |p| p.display().to_string())
}

/// `program` on `PATH`, else the first of `known` that exists.
fn locate(program: &str, known: &[&str]) -> Option<PathBuf> {
    let exe = format!("{program}{}", env::consts::EXE_SUFFIX);
    env::var_os("PATH")
        .into_iter()
        .flat_map(|path| env::split_paths(&path).collect::<Vec<_>>())
        .filter(|dir| dir.is_absolute())
        .map(|dir| dir.join(&exe))
        .chain(
            known
                .iter()
                .filter_map(|path| expand_vars(path))
                .map(PathBuf::from),
        )
        .find(|path| present(path))
}

/// Exists, counting Windows app execution aliases (`WindowsApps\winget.exe`), which can't be
/// followed like a normal file.
fn present(path: &Path) -> bool {
    path.is_file() || fs::symlink_metadata(path).is_ok()
}
