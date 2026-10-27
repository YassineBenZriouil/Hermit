//! Profiles and folder rules (ARCHITECTURE.md §6): which profile a new tab uses, and where it
//! starts.

use std::path::{Path, PathBuf};

use super::settings::{Profile, Settings};

pub fn find<'a>(settings: &'a Settings, name: &str) -> Option<&'a Profile> {
    settings
        .profiles
        .iter()
        .find(|p| p.name.trim() == name.trim())
}

/// The profile of the folder rule with the longest path that contains `folder`.
pub fn for_folder<'a>(settings: &'a Settings, folder: &Path, home: &Path) -> Option<&'a Profile> {
    settings
        .folder_rules
        .iter()
        .map(|rule| (expand_home(&rule.path, home), rule))
        .filter(|(path, _)| folder.starts_with(path))
        .max_by_key(|(path, _)| path.components().count())
        .and_then(|(_, rule)| find(settings, &rule.profile))
}

/// `~` or `~/…` → the home folder; other paths unchanged.
pub fn expand_home(path: &str, home: &Path) -> PathBuf {
    let path = path.trim();
    match path.strip_prefix('~') {
        Some("") => home.to_path_buf(),
        Some(rest) if rest.starts_with(['/', '\\']) => home.join(&rest[1..]),
        _ => PathBuf::from(path),
    }
}

/// Where the profile starts: `None` for the home folder, else an absolute folder that exists.
pub fn start_folder(profile: &Profile, home: &Path) -> Result<Option<PathBuf>, String> {
    if profile.cwd.trim().is_empty() {
        return Ok(None);
    }
    let folder = expand_home(&profile.cwd, home);
    if folder.is_absolute() && folder.is_dir() {
        Ok(Some(folder))
    } else {
        Err(format!(
            "profile {}: the folder {} doesn't exist",
            profile.name, profile.cwd
        ))
    }
}
