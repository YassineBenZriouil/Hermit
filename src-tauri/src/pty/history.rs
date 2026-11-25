//! The last stretch of a session's output, kept in Rust so the control API can read a terminal
//! whether or not a pane shows it (ARCHITECTURE.md §9).

use std::collections::VecDeque;
use std::sync::LazyLock;

use regex::Regex;

/// Bytes kept per session; older output is dropped first.
pub const HISTORY_BYTES: usize = 1024 * 1024;

/// A byte ring that remembers how much output went through it, so readers can ask for
/// "everything after offset N" and learn when some of it was already dropped.
#[derive(Default)]
pub struct History {
    bytes: VecDeque<u8>,
    /// Bytes ever pushed; the offset just past the newest byte.
    total: u64,
}

impl History {
    pub fn push(&mut self, chunk: &[u8]) {
        self.total += chunk.len() as u64;
        if chunk.len() >= HISTORY_BYTES {
            self.bytes.clear();
            self.bytes.extend(&chunk[chunk.len() - HISTORY_BYTES..]);
            return;
        }
        let overflow = (self.bytes.len() + chunk.len()).saturating_sub(HISTORY_BYTES);
        self.bytes.drain(..overflow);
        self.bytes.extend(chunk);
    }

    pub fn total(&self) -> u64 {
        self.total
    }

    /// Offset of the oldest byte still kept.
    pub fn start(&self) -> u64 {
        self.total - self.bytes.len() as u64
    }

    /// Bytes from `offset` (clamped to what's kept) up to at most `max` of them, and the offset
    /// they start at.
    pub fn since(&self, offset: u64, max: usize) -> (u64, Vec<u8>) {
        let from = offset.clamp(self.start(), self.total);
        let skip = (from - self.start()) as usize;
        let take = (self.bytes.len() - skip).min(max);
        (from, self.bytes.range(skip..skip + take).copied().collect())
    }

    /// The newest `max` bytes and the offset they start at.
    pub fn tail(&self, max: usize) -> (u64, Vec<u8>) {
        let from = self.total.saturating_sub(max as u64);
        self.since(from, max)
    }

    pub fn all(&self) -> Vec<u8> {
        self.bytes.iter().copied().collect()
    }
}

static ESCAPES: LazyLock<Regex> = LazyLock::new(|| {
    // CSI, OSC (BEL or ST ended), DCS / SOS / PM / APC strings, then two-byte escapes
    Regex::new(
        r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[PX^_][^\x1b]*(?:\x1b\\)?|\x1b[ -/]*[0-~]",
    )
    .expect("escape pattern is valid")
});

/// Output as plain text: UTF-8 decoded (invalid bytes replaced), escape sequences removed, CRLF
/// as LF and other carriage returns dropped. Meant for agents reading a terminal, not for drawing.
pub fn plain_text(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    let text = ESCAPES.replace_all(&text, "");
    text.replace("\r\n", "\n").replace('\r', "")
}
