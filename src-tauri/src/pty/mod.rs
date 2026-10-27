//! PTY sessions: spawn, write, resize, kill (ARCHITECTURE.md §3).

use std::collections::HashMap;
use std::io::{Read, Write};
use std::mem;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, SyncSender};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use portable_pty::{ChildKiller, CommandBuilder, MasterPty, PtySize, native_pty_system};
use serde::Serialize;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter, Manager};

use crate::platform::{self, OS, Platform};

pub type SessionId = u32;

const READ_CHUNK: usize = 64 * 1024;
const FLUSH_EVERY: Duration = Duration::from_millis(8);
/// Bytes the webview may hold undrawn before reading pauses (PERFORMANCE.md §2.1).
const MAX_IN_FLIGHT: usize = 1024 * 1024;
/// Read chunks queued between the reader and the batcher; a full queue blocks the shell.
const QUEUED_CHUNKS: usize = 16;
/// How long an exiting session waits for its last output before the exit event goes out.
const EXIT_DRAIN: Duration = Duration::from_millis(500);
const MAX_GRID: u16 = 1000;
pub const EXIT_EVENT: &str = "pty-exit";

#[derive(Debug, thiserror::Error)]
pub enum PtyError {
    #[error("no terminal session {0}")]
    NoSession(SessionId),
    #[error("terminal size {cols}×{rows} is outside 1 to {MAX_GRID}")]
    InvalidSize { cols: u16, rows: u16 },
    #[error("{0} isn't an absolute path that exists")]
    InvalidPath(String),
    #[error("couldn't start {shell}: {reason}")]
    Spawn { shell: String, reason: String },
    #[error("terminal input or output failed: {0}")]
    Io(String),
}

#[derive(Clone, Serialize)]
struct PtyExit {
    id: SessionId,
    /// `None` when the exit status couldn't be read.
    code: Option<u32>,
}

/// Unacknowledged output, so a fast program can't outrun the webview and fill memory.
#[derive(Default)]
struct Flow {
    in_flight: Mutex<usize>,
    drained: Condvar,
    closed: AtomicBool,
}

impl Flow {
    /// Waits until the webview has room, then counts `len` as in flight. False once closed.
    fn reserve(&self, len: usize) -> bool {
        let mut in_flight = self.in_flight.lock().unwrap();
        while *in_flight > MAX_IN_FLIGHT {
            if self.closed.load(Ordering::Acquire) {
                return false;
            }
            in_flight = self
                .drained
                .wait_timeout(in_flight, FLUSH_EVERY * 10)
                .unwrap()
                .0;
        }
        *in_flight += len;
        !self.closed.load(Ordering::Acquire)
    }

    fn ack(&self, len: usize) {
        let mut in_flight = self.in_flight.lock().unwrap();
        *in_flight = in_flight.saturating_sub(len);
        self.drained.notify_all();
    }

    fn close(&self) {
        self.closed.store(true, Ordering::Release);
        self.drained.notify_all();
    }
}

struct Session {
    master: Mutex<Box<dyn MasterPty + Send>>,
    writer: Mutex<Box<dyn Write + Send>>,
    killer: Mutex<Box<dyn ChildKiller + Send + Sync>>,
    shell_pid: Option<u32>,
    flow: Arc<Flow>,
}

#[derive(Default)]
pub struct PtyManager {
    sessions: Mutex<HashMap<SessionId, Arc<Session>>>,
    next_id: AtomicU32,
}

impl PtyManager {
    /// Starts `shell` with `args` (`None`: the OS's login arguments) and extra `env` in a new PTY
    /// and streams its output to `output`.
    #[allow(clippy::too_many_arguments)] // one per pty_spawn argument
    pub fn spawn(
        &self,
        app: AppHandle,
        shell: PathBuf,
        args: Option<Vec<String>>,
        env: &[(String, String)],
        cwd: Option<PathBuf>,
        cols: u16,
        rows: u16,
        output: Channel<InvokeResponseBody>,
    ) -> Result<SessionId, PtyError> {
        let size = grid(cols, rows)?;
        let shell = existing_absolute(shell)?;
        let cwd = match cwd {
            Some(path) => existing_absolute(path)?,
            None => platform::home_dir(),
        };
        let shell_name = shell.display().to_string();
        let spawn_error = |reason: String| PtyError::Spawn {
            shell: shell_name.clone(),
            reason,
        };

        let pair = native_pty_system().openpty(size).map_err(|e| {
            spawn_error(match OS.pty_requirement() {
                Some(requirement) => format!("{e}. {requirement}"),
                None => e.to_string(),
            })
        })?;
        let mut cmd = CommandBuilder::new(&shell);
        match args {
            Some(args) => cmd.args(args),
            None => cmd.args(OS.login_args()),
        }
        cmd.cwd(&cwd);
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");
        cmd.env("TERM_PROGRAM", "Hermit");
        cmd.env("TERM_PROGRAM_VERSION", env!("CARGO_PKG_VERSION"));
        for (key, value) in OS.env_defaults() {
            if cmd.get_env(key).is_none() {
                cmd.env(key, value);
            }
        }
        // a profile's variables win over inherited ones
        for (key, value) in env {
            cmd.env(key, value);
        }

        let mut child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| spawn_error(e.to_string()))?;
        // the reader only sees EOF once nothing but the child holds the slave side
        drop(pair.slave);
        let reader = pair.master.try_clone_reader().map_err(io_error)?;
        let writer = pair.master.take_writer().map_err(io_error)?;

        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let flow = Arc::new(Flow::default());
        let output_done = stream_output(reader, output, Arc::clone(&flow));
        self.sessions.lock().unwrap().insert(
            id,
            Arc::new(Session {
                master: Mutex::new(pair.master),
                writer: Mutex::new(writer),
                killer: Mutex::new(child.clone_killer()),
                shell_pid: child.process_id(),
                flow,
            }),
        );

        thread::spawn(move || {
            let code = child.wait().ok().map(|status| status.exit_code());
            let _ = output_done.recv_timeout(EXIT_DRAIN);
            app.state::<PtyManager>().remove(id);
            let _ = app.emit(EXIT_EVENT, PtyExit { id, code });
        });

        Ok(id)
    }

    pub fn write(&self, id: SessionId, data: &[u8]) -> Result<(), PtyError> {
        let session = self.get(id)?;
        let mut writer = session.writer.lock().unwrap();
        writer.write_all(data).map_err(io_error)?;
        writer.flush().map_err(io_error)
    }

    pub fn resize(&self, id: SessionId, cols: u16, rows: u16) -> Result<(), PtyError> {
        let size = grid(cols, rows)?;
        let session = self.get(id)?;
        let master = session.master.lock().unwrap();
        master.resize(size).map_err(io_error)
    }

    /// Ends the shell; the exit event follows from the session's wait thread.
    pub fn kill(&self, id: SessionId) -> Result<(), PtyError> {
        let session = self.get(id)?;
        let mut killer = session.killer.lock().unwrap();
        killer.kill().map_err(io_error)
    }

    /// Command line of what's running in the foreground, or `None` when that's the shell itself.
    pub fn foreground_process(&self, id: SessionId) -> Result<Option<String>, PtyError> {
        let session = self.get(id)?;
        let master = session.master.lock().unwrap();
        Ok(OS.foreground_process(master.as_ref(), session.shell_pid))
    }

    pub fn ack(&self, id: SessionId, len: usize) -> Result<(), PtyError> {
        self.get(id)?.flow.ack(len);
        Ok(())
    }

    /// Called when the app exits so no shell outlives the window.
    pub fn kill_all(&self) {
        let sessions: Vec<_> = self.sessions.lock().unwrap().values().cloned().collect();
        for session in sessions {
            let _ = session.killer.lock().unwrap().kill();
        }
    }

    fn get(&self, id: SessionId) -> Result<Arc<Session>, PtyError> {
        self.sessions
            .lock()
            .unwrap()
            .get(&id)
            .cloned()
            .ok_or(PtyError::NoSession(id))
    }

    fn remove(&self, id: SessionId) {
        // take it out first: dropping a session can block (ConPTY waits for its output to drain),
        // and that mustn't happen while every other session waits on this lock
        let removed = self.sessions.lock().unwrap().remove(&id);
        if let Some(session) = removed {
            session.flow.close();
        }
    }
}

/// Reader thread → bounded queue → batcher thread → `output`, flushed every 8 ms or 64 KB.
/// The returned receiver fires once all output has been sent.
fn stream_output(
    reader: Box<dyn Read + Send>,
    output: Channel<InvokeResponseBody>,
    flow: Arc<Flow>,
) -> Receiver<()> {
    let (chunks_tx, chunks_rx) = mpsc::sync_channel(QUEUED_CHUNKS);
    thread::spawn(move || read_chunks(reader, chunks_tx));

    let (done_tx, done_rx) = mpsc::channel();
    thread::spawn(move || {
        let mut batch = Vec::with_capacity(READ_CHUNK);
        let mut deadline: Option<Instant> = None;
        loop {
            let next = match deadline {
                Some(at) => chunks_rx.recv_timeout(at.saturating_duration_since(Instant::now())),
                None => chunks_rx.recv().map_err(|_| RecvTimeoutError::Disconnected),
            };
            match next {
                Ok(chunk) => {
                    batch.extend_from_slice(&chunk);
                    deadline.get_or_insert_with(|| Instant::now() + FLUSH_EVERY);
                    if batch.len() < READ_CHUNK {
                        continue;
                    }
                }
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => {
                    send_batch(&mut batch, &output, &flow);
                    break;
                }
            }
            deadline = None;
            if !send_batch(&mut batch, &output, &flow) {
                break;
            }
        }
        let _ = done_tx.send(());
    });
    done_rx
}

fn read_chunks(mut reader: Box<dyn Read + Send>, chunks: SyncSender<Vec<u8>>) {
    let mut buf = vec![0; READ_CHUNK];
    let mut delivering = true;
    // Ok(0) is EOF; an error (EIO on macOS) means the shell side closed. Once the batcher is gone
    // keep draining anyway: ConPTY won't close while its output pipe is full.
    while let Ok(len @ 1..) = reader.read(&mut buf) {
        delivering = delivering && chunks.send(buf[..len].to_vec()).is_ok();
    }
}

/// Sends and clears `batch`. False when the session is closed or the webview is gone.
fn send_batch(batch: &mut Vec<u8>, output: &Channel<InvokeResponseBody>, flow: &Flow) -> bool {
    if batch.is_empty() {
        return true;
    }
    flow.reserve(batch.len())
        && output
            .send(InvokeResponseBody::Raw(mem::take(batch)))
            .is_ok()
}

fn grid(cols: u16, rows: u16) -> Result<PtySize, PtyError> {
    if !(1..=MAX_GRID).contains(&cols) || !(1..=MAX_GRID).contains(&rows) {
        return Err(PtyError::InvalidSize { cols, rows });
    }
    Ok(PtySize {
        rows,
        cols,
        pixel_width: 0,
        pixel_height: 0,
    })
}

fn existing_absolute(path: PathBuf) -> Result<PathBuf, PtyError> {
    // symlink_metadata also accepts Windows app execution aliases (`WindowsApps\winget.exe`)
    if path.is_absolute() && (path.exists() || path.symlink_metadata().is_ok()) {
        Ok(path)
    } else {
        Err(PtyError::InvalidPath(path.display().to_string()))
    }
}

fn io_error(error: impl ToString) -> PtyError {
    PtyError::Io(error.to_string())
}
