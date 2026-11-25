//! The control API (ARCHITECTURE.md §9): one set of operations on terminals, used by programs
//! through the local socket (`server`), `hermit ctl` (`client`) and, from phase 12, the MCP
//! adapter. Sessions live in `pty`; where they show (tab, pane) is the window's, so layout
//! changes go to the webview as requests it answers.

mod api;
mod audit;
pub mod client;
mod server;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter};

use crate::platform::{OS, Platform};
use crate::pty::{PtyError, SessionId};

pub use server::{start, stop};

/// Event that carries a layout request to the webview.
const REQUEST_EVENT: &str = "control-request";
/// How long the window gets to apply a layout request.
const UI_TIMEOUT: Duration = Duration::from_secs(5);

/// `<config dir>/hermit/control/`: the socket (macOS, Linux), the token and the audit log. The
/// config watcher skips this folder.
pub fn dir() -> PathBuf {
    OS.config_dir().join("hermit").join(CONTROL_FOLDER)
}

pub const CONTROL_FOLDER: &str = "control";
const TOKEN_FILE: &str = "token";

#[derive(Debug, thiserror::Error)]
pub enum ControlError {
    #[error("unknown method {0}")]
    UnknownMethod(String),
    #[error("invalid params: {0}")]
    InvalidParams(String),
    #[error(transparent)]
    Pty(#[from] PtyError),
    #[error("the Hermit window didn't apply it: {0}")]
    Ui(String),
    #[error("not authorized: connect with the token from {0}")]
    Unauthorized(String),
}

impl ControlError {
    /// JSON-RPC error code: the reserved ones for protocol errors, -32000 for the rest.
    pub fn code(&self) -> i64 {
        match self {
            Self::UnknownMethod(_) => -32601,
            Self::InvalidParams(_) => -32602,
            _ => -32000,
        }
    }

    /// A stable name for the error, so callers branch on it instead of the message.
    pub fn kind(&self) -> &'static str {
        match self {
            Self::UnknownMethod(_) => "unknown_method",
            Self::InvalidParams(_) => "invalid_params",
            Self::Pty(PtyError::NoSession(_)) => "no_session",
            Self::Pty(PtyError::Exited(_)) => "exited",
            Self::Pty(PtyError::InvalidSize { .. }) => "invalid_params",
            Self::Pty(PtyError::InvalidPath(_)) => "invalid_path",
            Self::Pty(PtyError::Spawn { .. }) => "spawn_failed",
            Self::Pty(PtyError::Io(_)) => "io",
            Self::Ui(_) => "ui",
            Self::Unauthorized(_) => "unauthorized",
        }
    }
}

/// Where a new terminal goes: its own tab, beside / below a pane, or into a tab kept as a grid
/// of equal cells.
#[derive(Clone, Copy, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Placement {
    #[default]
    Tab,
    Right,
    Down,
    Grid,
}

/// A change only the window can make, sent as `control-request` with an id it answers through
/// `control_respond`.
#[derive(Clone, Serialize)]
#[serde(tag = "op", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum UiOp {
    Open {
        session_id: SessionId,
        shell_name: String,
        placement: Placement,
        /// The session whose pane to split (or whose tab to add to, for a grid).
        target: Option<SessionId>,
        /// The calling program's own session, used when there's no `target`: agents' terminals
        /// go next to the agent. The focused pane when neither shows.
        caller: Option<SessionId>,
        title: Option<String>,
        focus: bool,
    },
    /// Arranges the tab showing `session_id` (the active tab when `None`) as a grid.
    Arrange {
        session_id: Option<SessionId>,
        columns: Option<u8>,
    },
    Close {
        session_id: SessionId,
    },
    Focus {
        session_id: SessionId,
    },
    Rename {
        session_id: SessionId,
        name: String,
    },
}

#[derive(Clone, Serialize)]
struct UiRequest<'a> {
    id: u64,
    #[serde(flatten)]
    op: &'a UiOp,
}

/// The window's tabs and panes as it last reported them (`control_sync`).
#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub active_tab: Option<u32>,
    pub tabs: Vec<TabView>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TabView {
    pub id: u32,
    pub focused_pane: u32,
    pub panes: Vec<PaneView>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaneView {
    pub id: u32,
    pub session_id: Option<SessionId>,
    /// Set by the program (OSC 0 / 2).
    pub title: String,
    /// Set through the control API; shown instead of the title.
    pub name: String,
    /// From OSC 7, when the shell reports it.
    pub cwd: String,
}

type UiAnswer = Result<Value, String>;

#[derive(Default)]
pub struct ControlState {
    workspace: Mutex<Workspace>,
    pending: Mutex<HashMap<u64, mpsc::SyncSender<UiAnswer>>>,
    next_request: AtomicU64,
    /// The endpoint the server listens on, once it does.
    endpoint: Mutex<Option<String>>,
}

impl ControlState {
    pub fn set_workspace(&self, workspace: Workspace) {
        *self.workspace.lock().unwrap() = workspace;
    }

    pub fn workspace(&self) -> Workspace {
        self.workspace.lock().unwrap().clone()
    }

    pub fn endpoint(&self) -> Option<String> {
        self.endpoint.lock().unwrap().clone()
    }

    /// Asks the window to apply `op` and waits for its answer.
    pub fn ui(&self, app: &AppHandle, op: &UiOp) -> Result<Value, ControlError> {
        let id = self.next_request.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = mpsc::sync_channel(1);
        self.pending.lock().unwrap().insert(id, tx);
        let sent = app.emit(REQUEST_EVENT, UiRequest { id, op });
        let answer = match sent {
            Ok(()) => rx
                .recv_timeout(UI_TIMEOUT)
                .unwrap_or_else(|_| Err("no answer in time".into())),
            Err(e) => Err(e.to_string()),
        };
        self.pending.lock().unwrap().remove(&id);
        answer.map_err(ControlError::Ui)
    }

    /// The window's answer to request `id`; late answers are dropped.
    pub fn respond(&self, id: u64, answer: UiAnswer) {
        if let Some(tx) = self.pending.lock().unwrap().remove(&id) {
            let _ = tx.try_send(answer);
        }
    }
}
