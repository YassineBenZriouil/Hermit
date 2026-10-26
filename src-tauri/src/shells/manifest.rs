//! `resources/shells.json`: every shell Hermit knows (ARCHITECTURE.md §5). Adding a shell is a
//! data change; `resources/shells.schema.json` describes the format.

use std::collections::HashMap;
use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Deserializer};

const BUNDLED: &str = include_str!("../../resources/shells.json");

pub static ENTRIES: LazyLock<Vec<Entry>> =
    LazyLock::new(|| parse(BUNDLED).expect("resources/shells.json is invalid"));

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Entry {
    pub id: String,
    pub name: String,
    #[allow(dead_code)] // shown by the installer (phase 7)
    pub license: String,
    /// Replaces the OS's login arguments when set.
    pub args: Option<Vec<String>>,
    pub detect: Detect,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Detect {
    pub names: Vec<String>,
    pub version_args: Vec<String>,
    #[serde(default, deserialize_with = "regex")]
    pub version_regex: Option<Regex>,
    /// Extra paths by OS key (`macos`, `windows`, `linux`).
    #[serde(default)]
    pub paths: HashMap<String, Vec<String>>,
}

/// Parses a manifest and checks what serde can't: ids are unique.
pub fn parse(text: &str) -> Result<Vec<Entry>, String> {
    let entries: Vec<Entry> = serde_json::from_str(text).map_err(|e| e.to_string())?;
    for (index, entry) in entries.iter().enumerate() {
        if entries[..index].iter().any(|other| other.id == entry.id) {
            return Err(format!("shell id `{}` appears twice", entry.id));
        }
    }
    Ok(entries)
}

pub fn entry(id: &str) -> Option<&'static Entry> {
    ENTRIES.iter().find(|entry| entry.id == id)
}

fn regex<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<Regex>, D::Error> {
    Option::<String>::deserialize(deserializer)?
        .map(|pattern| Regex::new(&pattern).map_err(serde::de::Error::custom))
        .transpose()
}
