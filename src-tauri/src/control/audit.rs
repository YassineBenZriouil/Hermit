//! `control/audit.log`: one JSON line per control call (who, what, which session, the outcome).
//! Never the text written to a terminal or read from one.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::Serialize;

use crate::platform;

const AUDIT_FILE: &str = "audit.log";
const MAX_BYTES: u64 = 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry<'a> {
    /// Milliseconds since the Unix epoch.
    pub at: u64,
    pub connection: u64,
    pub client: &'a str,
    pub caller_session: Option<u32>,
    pub method: &'a str,
    /// The session the call was about, when it named one.
    pub session: Option<u64>,
    pub ok: bool,
    pub error: Option<&'static str>,
    pub ms: u64,
}

pub struct Audit {
    path: PathBuf,
    file: Mutex<Option<File>>,
}

impl Audit {
    pub fn open(dir: &std::path::Path) -> Self {
        Self {
            path: dir.join(AUDIT_FILE),
            file: Mutex::new(None),
        }
    }

    /// Appends `entry`; the log rolls over to `audit.log.1` past 1 MB. Failures are logged once
    /// per file open, never returned: auditing mustn't stop a call.
    pub fn record(&self, entry: &Entry) {
        let Ok(mut line) = serde_json::to_vec(entry) else {
            return;
        };
        line.push(b'\n');
        let mut file = self.file.lock().unwrap();
        if file.is_none() {
            *file = self.open_file();
        }
        let Some(open) = file.as_mut() else { return };
        if open.write_all(&line).is_err() {
            *file = None;
            return;
        }
        if open.metadata().is_ok_and(|meta| meta.len() > MAX_BYTES) {
            *file = None;
            let _ = fs::rename(&self.path, self.path.with_extension("log.1"));
        }
    }

    fn open_file(&self) -> Option<File> {
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.path)
            .inspect_err(|e| log::warn!("can't open the control audit log: {e}"))
            .ok()?;
        let _ = platform::restrict_to_owner(&self.path, false);
        Some(file)
    }
}
