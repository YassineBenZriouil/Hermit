# PERFORMANCE.md

Speed, efficiency and resource budgets for Hermit. The method (measure first, release builds
only, median of 5 runs, baseline before the first change) is fixed:
no number, no claim.

---

## 1. Budgets

Measured on a release build, on an Apple Silicon Mac and a mid-range Windows laptop.

| Metric | Budget | How |
| --- | --- | --- |
| Cold start to a typing prompt | < 500 ms (shell's own startup excluded) | timestamp at process start vs. first PTY byte drawn, logged in release |
| New tab to prompt | < 100 ms + the shell's own startup | same log |
| Keystroke to echo on screen | < 16 ms (one frame) | `typometer` or a high-speed camera |
| Throughput | `cat` of a 100 MB file finishes and the UI stays responsive | `time cat big.txt` in Hermit vs. Terminal.app |
| Idle CPU, 10 tabs open | < 1% | Activity Monitor / Task Manager after 1 min idle |
| Memory, 1 tab | < 150 MB total (app + webview) | Activity Monitor |
| Memory per extra tab | < 15 MB at 10,000 lines of scrollback | same |
| Shell detection | < 1 s on a typical machine | log |
| Installer size | < 15 MB | CI artifact size |

A change is kept only if it moves its metric, and no claim is made without a number.

---

## 2. Rules

### 2.1 PTY to screen

- PTY output goes over a Tauri `Channel` as **raw bytes**, never JSON strings or per-chunk events
  (`ARCHITECTURE.md` §3).
- Batch reads: flush every 8 ms or 64 KB, whichever comes first. One IPC message per batch.
- Back-pressure: pause reading when xterm.js has more than ~1 MB queued; resume when it drains.
- Use `@xterm/addon-webgl`; fall back to the DOM renderer on context loss, not to canvas.
- Background tabs keep their PTY reading (shells must not block) but skip rendering;
  xterm.js buffers and draws once when the tab shows again.

### 2.2 Input

- Keystrokes go straight to `pty_write`. No React state update, no store write per key.
- Resize is debounced to one `pty_resize` per animation frame.

### 2.3 UI

- xterm.js instances live outside React's render cycle (created once per pane, held in a ref).
  React re-renders the chrome, never the terminal.
- Tab bar and status bar read narrow store selectors so output in one tab doesn't re-render the
  others.
- Fonts are bundled `woff2`; no network request at startup.

### 2.4 Backend

- One reader thread per PTY, blocked on `read`. No polling loops, no timers when idle.
- Shell version checks run in parallel with a 2 s timeout each, off the main thread, and are
  cached with the binary's mtime.
- File watching (`notify`) covers only `config.toml` and `themes/`.

### 2.5 Memory

- Scrollback is capped (setting, default 10,000 lines). Closing a tab disposes its xterm.js
  instance and its WebGL context, and kills the child.
- WebGL contexts are limited per page (~16 in WebKit), and hidden tabs keep theirs. The 8 oldest
  panes in the window draw with WebGL; newer ones use the DOM renderer and move up when an older
  pane closes (`MAX_GPU_PANES` in `TerminalView.tsx`).

---

## 3. Release build

- Rust: `profile.release` with `lto = "thin"`, `codegen-units = 1`, `strip = true`,
  `panic = "unwind"`. Unwind (phase 10) instead of abort: a panic stops one command or session
  thread and the app keeps running, at a small cost in binary size.
- Frontend: Vite production build, no source maps shipped, tree-shaken xterm addons (import only
  the ones used).

---

## 4. Tracking

| # | Item | Found at (file:line) | Expected impact | Status |
| --- | --- | --- | --- | --- |
| | | | | |

| Metric | Baseline macOS | Baseline Windows | After macOS | After Windows |
| --- | --- | --- | --- | --- |
| Cold start to prompt | | | | |
| Keystroke to echo | | | | |
| `cat` 100 MB | | | | |
| Idle CPU, 10 tabs | | | | |
| Memory, 1 tab | | | | |
| Installer size | | | | |
