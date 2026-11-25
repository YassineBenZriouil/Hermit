//! The control API's methods (ARCHITECTURE.md §9). Every method takes a JSON object, checks it,
//! and returns a JSON value or a `ControlError`.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::LazyLock;
use std::time::Duration;

use regex::{Regex, RegexBuilder};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};

use super::{ControlError, ControlState, PaneView, Placement, UiOp};
use crate::config::{ConfigState, profiles};
use crate::launch::{self, LaunchRequest};
use crate::platform::{self, OS, Platform};
use crate::pty::{self, PtyManager, SessionId, SpawnRequest, Until};
use crate::shells::ShellsState;

/// Size a session starts at; the pane it's shown in resizes it when it attaches.
const START_COLS: u16 = 80;
const START_ROWS: u16 = 24;
const DEFAULT_READ: usize = 64 * 1024;
const MAX_READ: usize = 1024 * 1024;
const MAX_WRITE: usize = 1024 * 1024;
const DEFAULT_WAIT: Duration = Duration::from_secs(30);
const MAX_WAIT: Duration = Duration::from_secs(600);
const MAX_NAME: usize = 100;
/// Most columns in a grid; a split can't be narrower than a tenth (`splitTree.ts`).
const MAX_COLUMNS: u8 = 10;
/// Compiled size limit for `wait` patterns, so one can't take the app's memory.
const MAX_PATTERN_BYTES: usize = 1 << 20;

static ENV_NAME: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[A-Za-z_][A-Za-z0-9_]*$").expect("env name pattern is valid"));

/// Runs `method`. `caller` is the session the calling program runs in, when it said so.
pub fn call(
    app: &AppHandle,
    caller: Option<SessionId>,
    method: &str,
    params: Value,
) -> Result<Value, ControlError> {
    let params = if params.is_null() { json!({}) } else { params };
    match method {
        "hermit.info" => info(app),
        "terminal.list" => list(app),
        "terminal.create" => create(app, caller, parse(params)?),
        "terminal.write" => write(app, parse(params)?),
        "terminal.interrupt" => interrupt(app, parse(params)?),
        "terminal.read" => read(app, parse(params)?),
        "terminal.wait" => wait(app, parse(params)?),
        "terminal.status" => status(app, parse(params)?),
        "terminal.close" => close(app, parse(params)?),
        "terminal.focus" => focus(app, parse(params)?),
        "terminal.rename" => rename(app, parse(params)?),
        "terminal.arrange" => arrange(app, caller, parse(params)?),
        "window.fullscreen" => fullscreen(app, parse(params)?),
        _ => Err(ControlError::UnknownMethod(method.into())),
    }
}

fn parse<T: DeserializeOwned>(params: Value) -> Result<T, ControlError> {
    serde_json::from_value(params).map_err(|e| ControlError::InvalidParams(e.to_string()))
}

fn invalid(message: impl Into<String>) -> ControlError {
    ControlError::InvalidParams(message.into())
}

fn info(app: &AppHandle) -> Result<Value, ControlError> {
    Ok(json!({
        "name": "Hermit",
        "version": app.package_info().version.to_string(),
        "pid": std::process::id(),
        "os": OS.os_version(),
        "endpoint": app.state::<ControlState>().endpoint(),
    }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct FullscreenParams {
    /// Defaults to true; false leaves full screen.
    #[serde(default)]
    on: Option<bool>,
}

/// Puts the Hermit window into (or out of) full screen.
fn fullscreen(app: &AppHandle, params: FullscreenParams) -> Result<Value, ControlError> {
    let on = params.on.unwrap_or(true);
    let window = app
        .webview_windows()
        .into_values()
        .next()
        .ok_or_else(|| ControlError::Ui("no Hermit window is open".into()))?;
    window
        .set_fullscreen(on)
        .map_err(|e| ControlError::Ui(e.to_string()))?;
    if on {
        let _ = window.set_focus();
    }
    Ok(json!({ "fullscreen": on }))
}

/// Every session (running first, then recently exited) with the pane showing it, if any.
fn list(app: &AppHandle) -> Result<Value, ControlError> {
    let workspace = app.state::<ControlState>().workspace();
    let terminals: Vec<Value> = app
        .state::<PtyManager>()
        .list()
        .into_iter()
        .map(|status| {
            let pane = workspace.tabs.iter().find_map(|tab| {
                tab.panes
                    .iter()
                    .find(|pane| pane.session_id == Some(status.info.id))
                    .map(|pane| pane_json(pane, tab.id, tab.focused_pane, workspace.active_tab))
            });
            let mut value = serde_json::to_value(&status).unwrap_or_default();
            value["pane"] = pane.unwrap_or(Value::Null);
            value
        })
        .collect();
    Ok(json!({ "terminals": terminals }))
}

fn pane_json(pane: &PaneView, tab: u32, focused: u32, active: Option<u32>) -> Value {
    json!({
        "tabId": tab,
        "paneId": pane.id,
        "name": pane.name,
        "title": pane.title,
        "cwd": pane.cwd,
        "focused": pane.id == focused,
        "activeTab": Some(tab) == active,
    })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct CreateParams {
    /// A detected shell's id or an absolute path.
    shell: Option<String>,
    /// A profile from `config.toml`, by name.
    profile: Option<String>,
    /// Runs this program directly instead of a shell: an absolute path or a name on `PATH`.
    program: Option<String>,
    args: Option<Vec<String>>,
    cwd: Option<PathBuf>,
    env: Option<BTreeMap<String, String>>,
    /// Typed into the shell once it starts, followed by Enter.
    command: Option<String>,
    name: Option<String>,
    #[serde(default)]
    placement: Placement,
    target: Option<SessionId>,
    #[serde(default)]
    focus: bool,
}

fn create(
    app: &AppHandle,
    caller: Option<SessionId>,
    params: CreateParams,
) -> Result<Value, ControlError> {
    if params.program.is_some() && (params.shell.is_some() || params.profile.is_some()) {
        return Err(invalid("give program, or shell / profile, not both"));
    }
    if params.args.is_some() && params.program.is_none() {
        return Err(invalid("args go with program"));
    }
    let env = checked_env(params.env.unwrap_or_default())?;
    let name = params.name.map(checked_name).transpose()?;
    if let Some(cwd) = &params.cwd
        && !cwd.is_absolute()
        && !cwd.starts_with("~")
    {
        return Err(invalid("cwd must be an absolute path (or start with ~)"));
    }

    let (mut request, shell_name) = match params.program {
        Some(program) => {
            let path = launch::find_program(&program)
                .ok_or_else(|| invalid(format!("{program} isn't an executable on PATH")))?;
            let home = platform::home_dir();
            let cwd = params
                .cwd
                .map(|cwd| profiles::expand_home(&cwd.to_string_lossy(), &home));
            let request = SpawnRequest {
                program: path,
                args: Some(params.args.unwrap_or_default()),
                env: Vec::new(),
                cwd,
                cols: START_COLS,
                rows: START_ROWS,
            };
            (request, program)
        }
        None => {
            let launch_request = LaunchRequest {
                shell: params.shell,
                profile: params.profile,
                folder_rules: false,
                cwd: params.cwd,
            };
            let resolved = launch::resolve(
                &app.state::<ShellsState>(),
                &app.state::<ConfigState>(),
                launch_request,
                START_COLS,
                START_ROWS,
            )?;
            (resolved.request, resolved.shell_name)
        }
    };
    request.env.extend(env);

    let ptys = app.state::<PtyManager>();
    let id = ptys.spawn(app.clone(), request, None)?;
    if let Some(command) = params.command {
        // the terminal keeps typed-ahead input until the shell reads it
        ptys.write(id, format!("{command}\r").as_bytes())?;
    }
    let open = UiOp::Open {
        session_id: id,
        shell_name: shell_name.clone(),
        placement: params.placement,
        target: params.target,
        caller,
        title: name,
        focus: params.focus,
    };
    // a session the window couldn't show keeps running; `terminal.focus` or a later list shows it
    let pane = app.state::<ControlState>().ui(app, &open);
    let (pane, warning) = match pane {
        Ok(pane) => (pane, Value::Null),
        Err(e) => (Value::Null, json!(e.to_string())),
    };
    Ok(json!({ "id": id, "shellName": shell_name, "pane": pane, "warning": warning }))
}

fn checked_env(env: BTreeMap<String, String>) -> Result<Vec<(String, String)>, ControlError> {
    env.into_iter()
        .map(|(key, value)| {
            if !ENV_NAME.is_match(&key) {
                return Err(invalid(format!(
                    "{key} isn't a valid environment variable name"
                )));
            }
            if key.starts_with("HERMIT_") {
                return Err(invalid(format!("{key} is set by Hermit")));
            }
            Ok((key, value))
        })
        .collect()
}

fn checked_name(name: String) -> Result<String, ControlError> {
    let name = name.trim().to_string();
    if name.chars().count() > MAX_NAME || name.chars().any(char::is_control) {
        return Err(invalid(format!(
            "a name is at most {MAX_NAME} characters, without control characters"
        )));
    }
    Ok(name)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Target {
    id: SessionId,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WriteParams {
    id: SessionId,
    text: String,
    /// Presses Enter after the text (runs a command line).
    #[serde(default)]
    enter: bool,
}

fn write(app: &AppHandle, params: WriteParams) -> Result<Value, ControlError> {
    if params.text.len() > MAX_WRITE {
        return Err(invalid(format!("text is over {MAX_WRITE} bytes")));
    }
    let mut data = params.text.into_bytes();
    if params.enter {
        data.push(b'\r');
    }
    let ptys = app.state::<PtyManager>();
    let before = ptys.status(params.id)?.output_bytes;
    ptys.write(params.id, &data)?;
    // the offset to read or wait from for this input's output
    Ok(json!({ "written": data.len(), "since": before }))
}

fn interrupt(app: &AppHandle, params: Target) -> Result<Value, ControlError> {
    app.state::<PtyManager>().write(params.id, b"\x03")?;
    Ok(json!({}))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ReadParams {
    id: SessionId,
    /// Output offset to read from (`outputBytes` from a status, `to` from a read); the newest
    /// output when omitted.
    since: Option<u64>,
    max_bytes: Option<usize>,
    /// Keeps escape sequences and carriage returns.
    #[serde(default)]
    raw: bool,
}

fn read(app: &AppHandle, params: ReadParams) -> Result<Value, ControlError> {
    let max = params.max_bytes.unwrap_or(DEFAULT_READ).clamp(1, MAX_READ);
    let out = app
        .state::<PtyManager>()
        .read(params.id, params.since, max)?;
    let text = if params.raw {
        String::from_utf8_lossy(&out.bytes).into_owned()
    } else {
        pty::plain_text(&out.bytes)
    };
    let mut value = serde_json::to_value(&out.state).unwrap_or_default();
    value["from"] = json!(out.from);
    value["to"] = json!(out.to);
    value["text"] = json!(text);
    // part of what was asked for was already dropped from the history
    value["dropped"] = json!(params.since.is_some_and(|since| since < out.from));
    Ok(value)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum WaitKind {
    Exit,
    Output,
    Quiet,
    Match,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WaitParams {
    id: SessionId,
    until: WaitKind,
    /// Output offset the wait looks after; the current end of the output when omitted.
    since: Option<u64>,
    /// For `match`: a regular expression, matched against the plain text.
    pattern: Option<String>,
    /// For `quiet`: how long without output counts as quiet.
    quiet_ms: Option<u64>,
    timeout_ms: Option<u64>,
}

fn wait(app: &AppHandle, params: WaitParams) -> Result<Value, ControlError> {
    let until = match params.until {
        WaitKind::Exit => Until::Exit,
        WaitKind::Output => Until::Output,
        WaitKind::Quiet => Until::Quiet(Duration::from_millis(
            params
                .quiet_ms
                .ok_or_else(|| invalid("quiet needs quietMs"))?,
        )),
        WaitKind::Match => {
            let pattern = params
                .pattern
                .ok_or_else(|| invalid("match needs a pattern"))?;
            Until::Match(
                RegexBuilder::new(&pattern)
                    .size_limit(MAX_PATTERN_BYTES)
                    .build()
                    .map_err(|e| invalid(e.to_string()))?,
            )
        }
    };
    let timeout = params
        .timeout_ms
        .map_or(DEFAULT_WAIT, Duration::from_millis)
        .min(MAX_WAIT);
    let ptys = app.state::<PtyManager>();
    let since = match params.since {
        Some(since) => since,
        None => ptys.status(params.id)?.output_bytes,
    };
    let waited = ptys.wait(params.id, since, &until, timeout)?;
    Ok(serde_json::to_value(waited).unwrap_or_default())
}

fn status(app: &AppHandle, params: Target) -> Result<Value, ControlError> {
    let status = app.state::<PtyManager>().status(params.id)?;
    Ok(serde_json::to_value(status).unwrap_or_default())
}

/// Closes the session's pane (which ends the session); a session without a pane is ended.
fn close(app: &AppHandle, params: Target) -> Result<Value, ControlError> {
    let ptys = app.state::<PtyManager>();
    ptys.status(params.id)?;
    // the window knows best whether a pane shows it (its last report may be 100 ms old)
    let closed = app.state::<ControlState>().ui(
        app,
        &UiOp::Close {
            session_id: params.id,
        },
    );
    match ptys.kill(params.id) {
        Ok(()) | Err(pty::PtyError::NoSession(_) | pty::PtyError::Exited(_)) => {}
        Err(e) if closed.is_err() => return Err(e.into()),
        Err(_) => {}
    }
    Ok(json!({ "paneClosed": closed.is_ok() }))
}

fn focus(app: &AppHandle, params: Target) -> Result<Value, ControlError> {
    app.state::<PtyManager>().status(params.id)?;
    app.state::<ControlState>().ui(
        app,
        &UiOp::Focus {
            session_id: params.id,
        },
    )
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct RenameParams {
    id: SessionId,
    /// Empty shows the program's own title again.
    name: String,
}

fn rename(app: &AppHandle, params: RenameParams) -> Result<Value, ControlError> {
    let name = checked_name(params.name)?;
    app.state::<PtyManager>().status(params.id)?;
    app.state::<ControlState>().ui(
        app,
        &UiOp::Rename {
            session_id: params.id,
            name,
        },
    )
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ArrangeParams {
    /// A session in the tab to arrange; the caller's own, else the active tab, when omitted.
    id: Option<SessionId>,
    /// Columns in the grid; the shape that suits the window when omitted.
    columns: Option<u8>,
}

fn arrange(
    app: &AppHandle,
    caller: Option<SessionId>,
    params: ArrangeParams,
) -> Result<Value, ControlError> {
    if params
        .columns
        .is_some_and(|c| !(1..=MAX_COLUMNS).contains(&c))
    {
        return Err(invalid(format!("columns is 1 to {MAX_COLUMNS}")));
    }
    if let Some(id) = params.id {
        app.state::<PtyManager>().status(id)?;
    }
    app.state::<ControlState>().ui(
        app,
        &UiOp::Arrange {
            session_id: params.id.or(caller),
            columns: params.columns,
        },
    )
}
