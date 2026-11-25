//! The control socket (ARCHITECTURE.md §9): newline-delimited JSON-RPC 2.0 on a local socket
//! (a named pipe on Windows), never a network port. A connection's first call must be
//! `hermit.auth` with the token from `control/token`, which changes every launch.

use std::fs;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use interprocess::local_socket::{Stream, prelude::*};
use serde::Deserialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};

use super::audit::{Audit, Entry};
use super::{ControlError, ControlState, TOKEN_FILE, api};
use crate::platform;
use crate::pty::SessionId;

/// A request line longer than this closes the connection.
const MAX_LINE: u64 = 4 * 1024 * 1024;
const MAX_CONNECTIONS: usize = 64;
const AUTH_TIMEOUT: Duration = Duration::from_secs(5);
const TOKEN_BYTES: usize = 32;

#[derive(Deserialize)]
struct Request {
    #[serde(default)]
    id: Value,
    method: String,
    #[serde(default)]
    params: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AuthParams {
    token: String,
    /// A name for the audit log ("hermit-ctl", "hermit-mcp", an agent's own).
    #[serde(default)]
    client: Option<String>,
    /// `HERMIT_SESSION_ID` of the terminal the caller runs in.
    #[serde(default)]
    session_id: Option<SessionId>,
}

struct Caller {
    client: String,
    session: Option<SessionId>,
}

struct Server {
    app: AppHandle,
    token: String,
    audit: Audit,
    connections: AtomicUsize,
    next_connection: AtomicU64,
}

/// Writes a fresh token, listens on the control endpoint and serves it on a background thread.
/// Returns the endpoint, set as `HERMIT_CONTROL` in every terminal.
pub fn start(app: AppHandle, dir: &Path) -> io::Result<String> {
    fs::create_dir_all(dir)?;
    platform::restrict_to_owner(dir, true)?;
    let token = write_token(dir)?;
    let endpoint = platform::control_endpoint(dir);
    let listener = platform::control_listen(&endpoint)?;
    *app.state::<ControlState>().endpoint.lock().unwrap() = Some(endpoint.clone());

    let server = Arc::new(Server {
        app,
        token,
        audit: Audit::open(dir),
        connections: AtomicUsize::new(0),
        next_connection: AtomicU64::new(1),
    });
    thread::spawn(move || {
        for stream in listener.incoming() {
            let stream = match stream {
                Ok(stream) => stream,
                Err(e) => {
                    log::warn!("control connection failed: {e}");
                    continue;
                }
            };
            if server.connections.fetch_add(1, Ordering::AcqRel) >= MAX_CONNECTIONS {
                server.connections.fetch_sub(1, Ordering::AcqRel);
                log::warn!("control connection refused: {MAX_CONNECTIONS} already open");
                continue;
            }
            let server = Arc::clone(&server);
            thread::spawn(move || {
                let id = server.next_connection.fetch_add(1, Ordering::Relaxed);
                if let Err(e) = server.serve(&stream, id) {
                    log::info!("control connection {id} closed: {e}");
                }
                server.connections.fetch_sub(1, Ordering::AcqRel);
            });
        }
    });
    Ok(endpoint)
}

/// Removes the token and socket file when Hermit exits, so a stale one isn't mistaken for live.
pub fn stop(dir: &Path, endpoint: Option<&str>) {
    let _ = fs::remove_file(dir.join(TOKEN_FILE));
    if let Some(endpoint) = endpoint.filter(|e| Path::new(e).is_absolute()) {
        let _ = fs::remove_file(endpoint);
    }
}

fn write_token(dir: &Path) -> io::Result<String> {
    let mut bytes = [0u8; TOKEN_BYTES];
    getrandom::fill(&mut bytes).map_err(|e| io::Error::other(e.to_string()))?;
    let token: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    // made private before the token goes in, then renamed over the old one
    let temp: PathBuf = dir.join(format!("{TOKEN_FILE}.tmp"));
    fs::write(&temp, b"")?;
    platform::restrict_to_owner(&temp, false)?;
    fs::write(&temp, &token)?;
    fs::rename(&temp, dir.join(TOKEN_FILE))?;
    Ok(token)
}

impl Server {
    fn serve(&self, stream: &Stream, connection: u64) -> io::Result<()> {
        stream.set_recv_timeout(Some(AUTH_TIMEOUT))?;
        let mut reader = BufReader::new(stream);
        let mut writer = stream;
        let mut caller: Option<Caller> = None;
        let mut line = String::new();
        loop {
            line.clear();
            let read = (&mut reader).take(MAX_LINE).read_line(&mut line)?;
            if read == 0 {
                return Ok(());
            }
            if !line.ends_with('\n') && read as u64 >= MAX_LINE {
                return Err(io::Error::other("request too long"));
            }
            if line.trim().is_empty() {
                continue;
            }
            let request: Request = match serde_json::from_str(&line) {
                Ok(request) => request,
                Err(e) => {
                    let error = json!({ "code": -32700, "message": e.to_string(), "data": { "kind": "parse" } });
                    send(&mut writer, &Value::Null, Err(error))?;
                    continue;
                }
            };

            let Some(current) = &caller else {
                match self.authenticate(&request) {
                    Ok(authed) => {
                        stream.set_recv_timeout(None)?;
                        send(&mut writer, &request.id, Ok(json!({ "ok": true })))?;
                        caller = Some(authed);
                        continue;
                    }
                    Err(e) => {
                        self.record(connection, "?", None, &request, Instant::now(), Some(&e));
                        send(&mut writer, &request.id, Err(error_json(&e)))?;
                        return Err(io::Error::other("not authorized"));
                    }
                }
            };

            let started = Instant::now();
            let result = api::call(
                &self.app,
                current.session,
                &request.method,
                request.params.clone(),
            );
            self.record(
                connection,
                &current.client,
                current.session,
                &request,
                started,
                result.as_ref().err(),
            );
            // a request without an id is a notification: no answer
            if !request.id.is_null() {
                send(&mut writer, &request.id, result.map_err(|e| error_json(&e)))?;
            }
        }
    }

    fn authenticate(&self, request: &Request) -> Result<Caller, ControlError> {
        let refused =
            || ControlError::Unauthorized(super::dir().join(TOKEN_FILE).display().to_string());
        if request.method != "hermit.auth" {
            return Err(refused());
        }
        let params: AuthParams =
            serde_json::from_value(request.params.clone()).map_err(|_| refused())?;
        if !same(params.token.as_bytes(), self.token.as_bytes()) {
            return Err(refused());
        }
        Ok(Caller {
            client: params.client.unwrap_or_else(|| "unnamed".into()),
            session: params.session_id,
        })
    }

    fn record(
        &self,
        connection: u64,
        client: &str,
        caller_session: Option<SessionId>,
        request: &Request,
        started: Instant,
        error: Option<&ControlError>,
    ) {
        self.audit.record(&Entry {
            at: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_or(0, |d| d.as_millis() as u64),
            connection,
            client,
            caller_session,
            method: &request.method,
            session: request.params.get("id").and_then(Value::as_u64),
            ok: error.is_none(),
            error: error.map(ControlError::kind),
            ms: started.elapsed().as_millis() as u64,
        });
    }
}

/// Compares in time that doesn't depend on where the first difference is.
fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |diff, (x, y)| diff | (x ^ y)) == 0
}

fn error_json(error: &ControlError) -> Value {
    json!({
        "code": error.code(),
        "message": error.to_string(),
        "data": { "kind": error.kind() },
    })
}

fn send(writer: &mut &Stream, id: &Value, result: Result<Value, Value>) -> io::Result<()> {
    let message = match result {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err(error) => json!({ "jsonrpc": "2.0", "id": id, "error": error }),
    };
    let mut line = serde_json::to_vec(&message).map_err(io::Error::other)?;
    line.push(b'\n');
    writer.write_all(&line)?;
    writer.flush()
}
