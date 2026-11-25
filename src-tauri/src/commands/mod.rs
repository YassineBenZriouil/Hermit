//! Tauri commands: validate input, call a module, map errors (ARCHITECTURE.md §1).

pub mod config;
pub mod control;
pub mod layouts;
pub mod pty;
pub mod shells;
pub mod system;

use serde::{Serialize, Serializer};

use crate::pty::PtyError;

// the webview shows the message as is, so errors cross IPC as their display text
impl Serialize for PtyError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}
