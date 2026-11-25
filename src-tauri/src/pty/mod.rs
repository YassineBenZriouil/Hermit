//! PTY sessions: spawn, attach, write, resize, read, wait, kill (ARCHITECTURE.md §3, §9).

mod history;

use std::collections::{HashMap, VecDeque};
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, SyncSender};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use portable_pty::{ChildKiller, CommandBuilder, MasterPty, PtySize, native_pty_system};
use regex::Regex;
use serde::Serialize;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter, Manager};

use crate::platform::{self, OS, Platform};
use history::History;
pub use history::plain_text;

pub type SessionId = u32;

const READ_CHUNK: usize = 64 * 1024;
const FLUSH_EVERY: Duration = Duration::from_millis(8);
/// Bytes the webview may hold undrawn before reading pauses (PERFORMANCE.md §2.1).
const MAX_IN_FLIGHT: usize = 1024 * 1024;
/// Read chunks queued between the reader and the batcher; a full queue blocks the shell.
const QUEUED_CHUNKS: usize = 16;
/// How long an exiting session waits for its last output before the exit event goes out.
const EXIT_DRAIN: Duration = Duration::from_millis(500);
/// Exited sessions kept so their exit code and last output can still be read.
const KEPT_ENDED: usize = 32;
/// Bytes of already-searched output searched again, so a match split across batches is found.
const MATCH_OVERLAP: u64 = 4096;
const MAX_GRID: u16 = 1000;
pub const EXIT_EVENT: &str = "pty-exit";

#[derive(Debug, thiserror::Error)]
pub enum PtyError {
    #[error("no terminal session {0}")]
    NoSession(SessionId),
    #[error("terminal session {0} has exited")]
    Exited(SessionId),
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

/// What a session runs, fixed when it starts.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub id: SessionId,
    pub program: PathBuf,
    pub args: Vec<String>,
    pub cwd: PathBuf,
    pub pid: Option<u32>,
    /// Milliseconds since the Unix epoch.
    pub started_at: u64,
}

#[derive(Clone, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum SessionState {
    Running,
    /// `code` is `None` when the exit status couldn't be read.
    Exited {
        code: Option<u32>,
    },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionStatus {
    #[serde(flatten)]
    pub info: SessionInfo,
    #[serde(flatten)]
    pub state: SessionState,
    /// The foreground program's command line when it isn't the shell.
    pub foreground: Option<String>,
    /// Output offset just past the newest byte; pass it as `since` to read only what follows.
    pub output_bytes: u64,
    /// Milliseconds since the last output.
    pub quiet_ms: u64,
}

/// Output read back from a session.
pub struct OutputRead {
    /// Offset of the first byte returned; more than the `since` asked for when that part was
    /// already dropped from the history.
    pub from: u64,
    /// Offset just past the last byte returned.
    pub to: u64,
    pub bytes: Vec<u8>,
    pub state: SessionState,
}

/// What `wait` waits for. Every kind also stops when the session exits.
pub enum Until {
    Exit,
    /// Any new output after `since`.
    Output,
    /// No output for this long.
    Quiet(Duration),
    /// The plain text after `since` matches.
    Match(Regex),
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Waited {
    /// False when the timeout came first.
    pub met: bool,
    #[serde(flatten)]
    pub state: SessionState,
    pub output_bytes: u64,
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

    /// A new pane attached: what the old one never acked won't be acked now.
    fn restart(&self, in_flight: usize) {
        *self.in_flight.lock().unwrap() = in_flight;
        self.drained.notify_all();
    }

    fn close(&self) {
        self.closed.store(true, Ordering::Release);
        self.drained.notify_all();
    }
}

/// A session's output: the history, the pane drawing it (if any) and its exit.
struct Output {
    state: Mutex<OutputState>,
    changed: Condvar,
}

struct OutputState {
    history: History,
    subscriber: Option<Channel<InvokeResponseBody>>,
    exit: Option<Option<u32>>,
    last_output: Instant,
}

impl Output {
    fn new() -> Self {
        Self {
            state: Mutex::new(OutputState {
                history: History::default(),
                subscriber: None,
                exit: None,
                last_output: Instant::now(),
            }),
            changed: Condvar::new(),
        }
    }

    fn session_state(state: &OutputState) -> SessionState {
        match state.exit {
            Some(code) => SessionState::Exited { code },
            None => SessionState::Running,
        }
    }
}

struct Session {
    info: SessionInfo,
    master: Mutex<Box<dyn MasterPty + Send>>,
    writer: Mutex<Box<dyn Write + Send>>,
    killer: Mutex<Box<dyn ChildKiller + Send + Sync>>,
    flow: Arc<Flow>,
    output: Arc<Output>,
}

struct Ended {
    info: SessionInfo,
    output: Arc<Output>,
}

/// How to start a session; `spawn` checks every field.
#[derive(Clone)]
pub struct SpawnRequest {
    pub program: PathBuf,
    /// `None`: the OS's login arguments (for shells).
    pub args: Option<Vec<String>>,
    pub env: Vec<(String, String)>,
    pub cwd: Option<PathBuf>,
    pub cols: u16,
    pub rows: u16,
}

#[derive(Default)]
pub struct PtyManager {
    sessions: Mutex<HashMap<SessionId, Arc<Session>>>,
    ended: Mutex<VecDeque<(SessionId, Ended)>>,
    next_id: AtomicU32,
    /// Set in every session (the control socket's path), so programs inside can reach Hermit.
    base_env: Mutex<Vec<(String, String)>>,
}

impl PtyManager {
    pub fn set_base_env(&self, env: Vec<(String, String)>) {
        *self.base_env.lock().unwrap() = env;
    }

    /// Starts `request.program` in a new PTY. Output goes to the history and, once one attaches,
    /// to a pane; `output` attaches one right away.
    pub fn spawn(
        &self,
        app: AppHandle,
        request: SpawnRequest,
        output: Option<Channel<InvokeResponseBody>>,
    ) -> Result<SessionId, PtyError> {
        let size = grid(request.cols, request.rows)?;
        let program = existing_absolute(request.program)?;
        let cwd = match request.cwd {
            Some(path) => existing_absolute(path)?,
            None => platform::home_dir(),
        };
        let program_name = program.display().to_string();
        let spawn_error = |reason: String| PtyError::Spawn {
            shell: program_name.clone(),
            reason,
        };

        let pair = native_pty_system().openpty(size).map_err(|e| {
            spawn_error(match OS.pty_requirement() {
                Some(requirement) => format!("{e}. {requirement}"),
                None => e.to_string(),
            })
        })?;
        let args: Vec<String> = match request.args {
            Some(args) => args,
            None => OS.login_args().iter().map(|a| a.to_string()).collect(),
        };
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let mut cmd = CommandBuilder::new(&program);
        cmd.args(&args);
        cmd.cwd(&cwd);
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");
        cmd.env("TERM_PROGRAM", "Hermit");
        cmd.env("TERM_PROGRAM_VERSION", env!("CARGO_PKG_VERSION"));
        cmd.env("HERMIT_SESSION_ID", id.to_string());
        for (key, value) in self.base_env.lock().unwrap().iter() {
            cmd.env(key, value);
        }
        for (key, value) in OS.env_defaults() {
            if cmd.get_env(key).is_none() {
                cmd.env(key, value);
            }
        }
        // a profile's (or the caller's) variables win over inherited ones
        for (key, value) in &request.env {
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

        let flow = Arc::new(Flow::default());
        let out = Arc::new(Output::new());
        out.state.lock().unwrap().subscriber = output;
        let output_done = stream_output(reader, Arc::clone(&out), Arc::clone(&flow));
        let info = SessionInfo {
            id,
            program,
            args,
            cwd,
            pid: child.process_id(),
            started_at: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_or(0, |d| d.as_millis() as u64),
        };
        self.sessions.lock().unwrap().insert(
            id,
            Arc::new(Session {
                info,
                master: Mutex::new(pair.master),
                writer: Mutex::new(writer),
                killer: Mutex::new(child.clone_killer()),
                flow,
                output: out,
            }),
        );

        thread::spawn(move || {
            let code = child.wait().ok().map(|status| status.exit_code());
            let _ = output_done.recv_timeout(EXIT_DRAIN);
            app.state::<PtyManager>().finish(id, code);
            let _ = app.emit(EXIT_EVENT, PtyExit { id, code });
        });

        Ok(id)
    }

    /// Sends the session's output to `output` from now on, after replaying its history, and sizes
    /// it to the pane. A pane that was attached before stops getting output.
    pub fn attach(
        &self,
        id: SessionId,
        output: Channel<InvokeResponseBody>,
        cols: u16,
        rows: u16,
    ) -> Result<SessionInfo, PtyError> {
        let session = self.get(id)?;
        self.resize(id, cols, rows)?;
        let mut state = session.output.state.lock().unwrap();
        let replay = state.history.all();
        session.flow.restart(replay.len());
        if !replay.is_empty() {
            output
                .send(InvokeResponseBody::Raw(replay))
                .map_err(io_error)?;
        }
        state.subscriber = Some(output);
        Ok(session.info.clone())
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

    /// Ends the program; the exit event follows from the session's wait thread.
    pub fn kill(&self, id: SessionId) -> Result<(), PtyError> {
        let session = self.get(id)?;
        let mut killer = session.killer.lock().unwrap();
        killer.kill().map_err(io_error)
    }

    /// Command line of what's running in the foreground, or `None` when that's the shell itself.
    pub fn foreground_process(&self, id: SessionId) -> Result<Option<String>, PtyError> {
        let session = self.get(id)?;
        let master = session.master.lock().unwrap();
        Ok(OS.foreground_process(master.as_ref(), session.info.pid))
    }

    pub fn ack(&self, id: SessionId, len: usize) -> Result<(), PtyError> {
        self.get(id)?.flow.ack(len);
        Ok(())
    }

    /// Running sessions, then the most recently exited ones.
    pub fn list(&self) -> Vec<SessionStatus> {
        let running: Vec<_> = self.sessions.lock().unwrap().keys().copied().collect();
        let ended: Vec<_> = self
            .ended
            .lock()
            .unwrap()
            .iter()
            .map(|(id, _)| *id)
            .collect();
        let mut ids = running;
        ids.sort_unstable();
        ids.extend(ended.into_iter().rev());
        ids.into_iter()
            .filter_map(|id| self.status(id).ok())
            .collect()
    }

    pub fn status(&self, id: SessionId) -> Result<SessionStatus, PtyError> {
        let foreground = self.foreground_process(id).ok().flatten();
        let (info, output) = self.output_of(id)?;
        let state = output.state.lock().unwrap();
        Ok(SessionStatus {
            info,
            state: Output::session_state(&state),
            foreground,
            output_bytes: state.history.total(),
            quiet_ms: state.last_output.elapsed().as_millis() as u64,
        })
    }

    /// Output after offset `since` (the newest `max` bytes when `None`), at most `max` bytes.
    pub fn read(
        &self,
        id: SessionId,
        since: Option<u64>,
        max: usize,
    ) -> Result<OutputRead, PtyError> {
        let (_, output) = self.output_of(id)?;
        let state = output.state.lock().unwrap();
        let (from, bytes) = match since {
            Some(offset) => state.history.since(offset, max),
            None => state.history.tail(max),
        };
        Ok(OutputRead {
            from,
            to: from + bytes.len() as u64,
            bytes,
            state: Output::session_state(&state),
        })
    }

    /// Blocks until `until` holds for the output after `since`, the session exits, or `timeout`.
    pub fn wait(
        &self,
        id: SessionId,
        since: u64,
        until: &Until,
        timeout: Duration,
    ) -> Result<Waited, PtyError> {
        let (_, output) = self.output_of(id)?;
        let deadline = Instant::now() + timeout;
        // a match is looked for in new output only, plus some overlap for one split across reads
        let mut scanned = since;
        let mut state = output.state.lock().unwrap();
        loop {
            let now = Instant::now();
            let met = state.exit.is_some()
                || match until {
                    Until::Exit => false,
                    Until::Output => state.history.total() > since,
                    Until::Quiet(quiet) => state.last_output.elapsed() >= *quiet,
                    Until::Match(pattern) => {
                        let from = scanned.saturating_sub(MATCH_OVERLAP).max(since);
                        let (_, bytes) = state.history.since(from, usize::MAX);
                        scanned = state.history.total();
                        pattern.is_match(&plain_text(&bytes))
                    }
                };
            if met || now >= deadline {
                return Ok(Waited {
                    met,
                    state: Output::session_state(&state),
                    output_bytes: state.history.total(),
                });
            }
            let mut wake = deadline - now;
            if let Until::Quiet(quiet) = until {
                wake = wake.min(quiet.saturating_sub(state.last_output.elapsed()));
            }
            state = output.changed.wait_timeout(state, wake).unwrap().0;
        }
    }

    /// Called when the app exits so no program outlives the window.
    pub fn kill_all(&self) {
        let sessions: Vec<_> = self.sessions.lock().unwrap().values().cloned().collect();
        for session in sessions {
            let _ = session.killer.lock().unwrap().kill();
        }
    }

    fn get(&self, id: SessionId) -> Result<Arc<Session>, PtyError> {
        let session = self.sessions.lock().unwrap().get(&id).cloned();
        session.ok_or_else(|| self.gone(id))
    }

    fn output_of(&self, id: SessionId) -> Result<(SessionInfo, Arc<Output>), PtyError> {
        if let Some(session) = self.sessions.lock().unwrap().get(&id) {
            return Ok((session.info.clone(), Arc::clone(&session.output)));
        }
        let ended = self.ended.lock().unwrap();
        ended
            .iter()
            .find(|(ended_id, _)| *ended_id == id)
            .map(|(_, e)| (e.info.clone(), Arc::clone(&e.output)))
            .ok_or(PtyError::NoSession(id))
    }

    fn gone(&self, id: SessionId) -> PtyError {
        let ended = self.ended.lock().unwrap();
        if ended.iter().any(|(ended_id, _)| *ended_id == id) {
            PtyError::Exited(id)
        } else {
            PtyError::NoSession(id)
        }
    }

    fn finish(&self, id: SessionId, code: Option<u32>) {
        // take it out first: dropping a session can block (ConPTY waits for its output to drain),
        // and that mustn't happen while every other session waits on this lock
        let removed = self.sessions.lock().unwrap().remove(&id);
        let Some(session) = removed else { return };
        session.flow.close();
        {
            let mut state = session.output.state.lock().unwrap();
            state.exit = Some(code);
            state.subscriber = None;
            session.output.changed.notify_all();
        }
        let mut ended = self.ended.lock().unwrap();
        if ended.len() == KEPT_ENDED {
            ended.pop_front();
        }
        ended.push_back((
            id,
            Ended {
                info: session.info.clone(),
                output: Arc::clone(&session.output),
            },
        ));
    }
}

/// Reader thread → bounded queue → batcher thread → history and pane, flushed every 8 ms or
/// 64 KB. The returned receiver fires once all output has been delivered.
fn stream_output(
    reader: Box<dyn Read + Send>,
    output: Arc<Output>,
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
                    deliver(&mut batch, &output, &flow);
                    break;
                }
            }
            deadline = None;
            if !deliver(&mut batch, &output, &flow) {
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

/// Adds `batch` to the history and sends it to the attached pane, then clears it. False once the
/// session is closed.
fn deliver(batch: &mut Vec<u8>, output: &Output, flow: &Flow) -> bool {
    if batch.is_empty() {
        return true;
    }
    let bytes = std::mem::take(batch);
    // history and subscriber change under one lock, so an attaching pane sees each byte once
    let subscriber = {
        let mut state = output.state.lock().unwrap();
        state.history.push(&bytes);
        state.last_output = Instant::now();
        output.changed.notify_all();
        state.subscriber.clone()
    };
    let Some(channel) = subscriber else {
        return true;
    };
    if !flow.reserve(bytes.len()) {
        return false;
    }
    if channel.send(InvokeResponseBody::Raw(bytes)).is_err() {
        // the pane is gone; the session keeps running without one
        let mut state = output.state.lock().unwrap();
        if state.subscriber.as_ref().map(Channel::id) == Some(channel.id()) {
            state.subscriber = None;
        }
    }
    true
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
