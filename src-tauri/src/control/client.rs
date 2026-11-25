//! A control API client for programs outside the window: `hermit ctl` now, the MCP adapter in
//! phase 12. It finds the endpoint and token the running Hermit wrote to `control/`.

use std::fs;
use std::io::{BufRead, BufReader, Write};

use interprocess::local_socket::Stream;
use serde_json::{Value, json};

use super::{TOKEN_FILE, dir};
use crate::platform;

/// A JSON-RPC error from Hermit, or a local one (`kind` "connect" / "io").
#[derive(Debug)]
pub struct CallError {
    pub message: String,
    pub kind: String,
}

impl CallError {
    fn local(kind: &str, message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            kind: kind.into(),
        }
    }
}

impl std::fmt::Display for CallError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

pub struct Client {
    stream: BufReader<Stream>,
    next_id: u64,
}

impl Client {
    /// Connects to the running Hermit and authenticates as `client`.
    pub fn connect(client: &str) -> Result<Self, CallError> {
        let dir = dir();
        let not_running = || CallError::local("connect", "Hermit isn't running: open it first");
        let token = fs::read_to_string(dir.join(TOKEN_FILE)).map_err(|_| not_running())?;
        let stream = platform::control_connect(&platform::control_endpoint(&dir))
            .map_err(|_| not_running())?;
        let mut this = Self {
            stream: BufReader::new(stream),
            next_id: 1,
        };
        let session: Option<u32> = std::env::var("HERMIT_SESSION_ID")
            .ok()
            .and_then(|id| id.parse().ok());
        this.call(
            "hermit.auth",
            json!({ "token": token.trim(), "client": client, "sessionId": session }),
        )?;
        Ok(this)
    }

    pub fn call(&mut self, method: &str, params: Value) -> Result<Value, CallError> {
        let id = self.next_id;
        self.next_id += 1;
        let request = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        let mut line =
            serde_json::to_vec(&request).map_err(|e| CallError::local("io", e.to_string()))?;
        line.push(b'\n');
        let io = |e: std::io::Error| {
            CallError::local("io", format!("lost the connection to Hermit: {e}"))
        };
        self.stream.get_mut().write_all(&line).map_err(io)?;
        let mut answer = String::new();
        if self.stream.read_line(&mut answer).map_err(io)? == 0 {
            return Err(CallError::local("io", "Hermit closed the connection"));
        }
        let mut answer: Value =
            serde_json::from_str(&answer).map_err(|e| CallError::local("io", e.to_string()))?;
        if let Some(error) = answer.get("error") {
            return Err(CallError {
                message: error["message"].as_str().unwrap_or("unknown error").into(),
                kind: error["data"]["kind"].as_str().unwrap_or("unknown").into(),
            });
        }
        Ok(answer["result"].take())
    }
}
