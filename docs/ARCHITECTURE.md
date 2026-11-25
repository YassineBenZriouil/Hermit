# ARCHITECTURE.md

How Hermit is structured and how the parts talk to each other. Stack: `TECH_STACK.md`.

---

## 1. Layers

```
┌──────────────────────────── webview (TypeScript) ────────────────────────────┐
│  UI: tabs, panes, shells panel, palette, settings          (React + tokens)  │
│  Terminal view: one xterm.js instance per pane                                │
│  Stores: tabs/panes, shells, settings                       (zustand)        │
└───────────────▲──────────────────────────────────────────────┬───────────────┘
                │ Channel<bytes> (PTY output), events           │ invoke(...)
┌───────────────┴──────────────────────────────────────────────▼───────────────┐
│  Commands (Rust, src-tauri/src/commands/)                                     │
├──────────────────────┬────────────────────────┬──────────────────────────────┤
│  pty: sessions        │  shells: detect,        │  config: settings, themes,   │
│  (spawn, attach,      │  manifest, install      │  file watching               │
│  write, read, wait)   │                         │  control: local API (§9)     │
├──────────────────────┴────────────────────────┴──────────────────────────────┤
│  platform: per-OS code behind one trait (macos.rs / windows.rs / linux.rs)    │
├──────────────────────────────────────────────────────────────────────────────┤
│  portable-pty: openpty (Unix) / ConPTY (Windows)                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

Each layer works on its own: `pty` is usable without `shells`, `shells` is usable without the
installer. The UI never touches the OS directly; everything goes through a command.

---

## 2. Folder layout

```
hermit/
├── src/                          # webview
│   ├── components/ui/            # Button, Input, Icon, Menu, Dialog (no product knowledge)
│   ├── components/               # TabBar, Pane, ShellPicker, CommandPalette, StatusBar
│   ├── features/terminal/        # TerminalView (xterm.js wrapper), usePty, FindBar, registry
│   ├── features/tabs/            # TabPanel, actions (close, cycle, move), useShortcuts
│   ├── features/shells/          # ShellsPanel, InstallDialog, useShells
│   ├── features/settings/
│   ├── stores/                   # tabs.ts, confirm.ts, shells.ts, settings.ts
│   ├── lib/                      # ipc.ts (every invoke lives here), keybindings.ts, types.ts
│   ├── theme/tokens.css          # DESIGN.md §3 to §5
│   └── assets/fonts/
├── src-tauri/
│   ├── src/
│   │   ├── main.rs / lib.rs      # builder, state, command registration
│   │   ├── commands/             # thin: validate input, call a module, map errors
│   │   ├── pty/                  # PtyManager, Session, history (output ring)
│   │   ├── launch.rs             # what a new terminal runs (profile, shell, folder rule)
│   │   ├── control/              # control API: api, server (socket), client, audit
│   │   ├── cli.rs                # `hermit ctl`
│   │   ├── shells/               # detect.rs, manifest.rs, install.rs
│   │   ├── config/               # settings.rs, theme.rs, watch.rs
│   │   └── platform/             # mod.rs (trait) + macos.rs, windows.rs, linux.rs, unix.rs (shared)
│   ├── resources/shells.json
│   ├── resources/themes/         # hermit-paper.toml, hermit-graphite.toml
│   └── tauri.conf.json
└── docs/                         # RULES, COMPONENTIZE, UNVIBECODED, PERFORMANCE (house guides)
```

---

## 3. PTY flow

```
user types ─► xterm.onData ─► invoke('pty_write', {id, data}) ─► PtyManager ─► session.writer
                                                                                │
xterm.write(bytes) ◄─ Channel.onmessage ◄─ reader thread (batches ≤ 8 ms / 64 KB) ◄─ PTY master
```

- **`pty_spawn({ shell?, profile?, folderRules?, cwd?, cols, rows, output })` →
  `{ id, shell, shellId, shellName, fallbackFrom, profile }`.** First match wins: `profile` (a
  name from `config.toml`), `shell` (a detected shell's id or an absolute path), the folder rule
  for `cwd` when `folderRules` is set (new tabs only), Hermit's default shell. Rust resolves the
  profile's shell, arguments, env and start folder (`config/profiles.rs`), so the webview never
  passes arguments or env. `cwd` beats a profile's folder; a profile whose shell is missing or
  whose folder doesn't exist fails to start with that reason. Without `shell` it uses `terminal.default_shell`, else the system's default
  (`$SHELL`); a default that isn't installed falls back to the system's and comes back as
  `fallbackFrom`. Rust opens the PTY
  at the given size and spawns the shell (login shell on macOS unless the manifest gives `args`) with
  `TERM=xterm-256color`, `COLORTERM=truecolor`, `TERM_PROGRAM=Hermit`, and `LANG` when unset.
  A profile's `env` is set last, so it wins over inherited variables.
- **Output:** a reader thread reads the master in 64 KB chunks into a bounded queue; a batcher
  thread flushes to the `Channel` as raw bytes (never JSON-encoded strings) when 8 ms pass or
  64 KB fill, whichever is first. UTF-8 is decoded by xterm.js, so a split multi-byte character
  across reads is safe.
- **`pty_write(id, data)`**, **`pty_resize(id, cols, rows)`** (from xterm's `onResize` after the
  fit addon runs, at most once per animation frame), **`pty_kill(id)`**, **`pty_ack(id, bytes)`**.
- **Exit:** a wait thread gets the exit code, waits up to 500 ms for the last output, drops the
  session, then emits `pty-exit { id, code }`. The pane shows the exit state (`DESIGN.md` §8).
- **Sessions without a pane:** `spawn` takes an optional `Channel`. Every batch also goes into
  the session's history (1 MB ring, `pty/history.rs`) with a running byte offset.
  **`pty_attach({ id, cols, rows, output })`** replays the history to a pane, then streams; the
  history and the attached channel change under one lock, so no byte is lost or doubled. Flow
  control applies only while a pane is attached. An exited session's info, exit code and history
  stay readable (the last 32).
- **State:** `PtyManager` is `Mutex<HashMap<SessionId, Arc<Session>>>` in Tauri state, with a
  lock per session for the writer, master and killer so one blocked write doesn't stall other
  sessions. App exit kills every child (no orphan shells). Persistent sessions come later (§7).
- **Flow control:** the webview acks bytes once xterm has drawn them (`pty_ack`). Over 1 MB
  unacked, the batcher waits on a condition variable; the bounded queue then fills and the reader
  stops reading, so the shell blocks instead of `cat` of a huge file eating memory.
- **Commands run async** so a slow PTY write never blocks Tauri's main thread.

---

## 4. Shell detection

`shells_detect(force)` returns `Vec<DetectedShell { id, name, path, args, version, problem,
source, systemDefault, mtime }>` and emits `shells-updated` with the same list;
`shells_locations()` lists where it looks, for the loading state. It runs on launch, on "Rescan"
(`force`), and after an install. Results are cached in `<config dir>/shells-cache.json`; without
`force`, a shell whose path and mtime match the cache keeps its cached version (the config watcher
ignores this file).

- **Ids:** the manifest id (`zsh`), `id:path` for a second copy of the same shell, `wsl:<distro>`
  for WSL. `terminal.default_shell` and `pty_spawn` take an id or an absolute path.
- **Dedupe:** symlinks resolved; one entry per real file, keeping the shortest path. The system
  default comes first, then manifest order, then WSL distros.
- **Per-OS code** (`platform/`): `shell_dirs` (Homebrew, Nix; Scoop shims, winget links),
  `listed_shells` (`/etc/shells`), `wsl`, `is_launcher_alias` (`System32\bash.exe` is skipped:
  each distro is listed instead), `hide_console` (no console window for version checks).

| OS | Where it looks |
| --- | --- |
| macOS / Linux | `/etc/shells`, `PATH` (`which`), Homebrew prefixes (`/opt/homebrew/bin`, `/usr/local/bin`), `$SHELL` as the default |
| Windows | `cmd.exe` (`%ComSpec%`), `powershell.exe`, `pwsh.exe` on `PATH` and under `Program Files\PowerShell\*`, Git Bash (`Program Files\Git\bin\bash.exe`), WSL distros from `wsl.exe -l -q` (UTF-16LE output), `nu`, `fish` on `PATH` |

- **Version:** runs the manifest's version command (`bash --version`, `$PSVersionTable`…) with a
  2 s timeout, in parallel, directly (no shell in between), only for paths found in known
  locations under manifest names. A shell whose check fails is still listed with the version
  blank and the reason in `problem`. WSL distros (`wsl.exe -l -q`, UTF-16LE) get no version check;
  Docker Desktop's internal distros are skipped.
- Detection is read-only. It never changes the system default shell (`PROJECT.md` §10).

---

## 5. Shell manifest and installer

`shells.json` is the single list of shells Hermit knows. Adding a shell is a data change.

```json
{
  "id": "fish",
  "name": "fish",
  "license": "GPL-2.0",
  "detect": {
    "names": ["fish"],
    "version_args": ["--version"],
    "version_regex": "version (\\d+\\.\\d+(?:\\.\\d+)?)",
    "paths": { "windows": ["%ProgramFiles%\\fish\\fish.exe"] }
  },
  "install": {
    "macos":   [{ "via": "brew",   "package": "fish" }],
    "windows": [{ "via": "winget", "package": "fish.fish" }],
    "linux":   [{ "via": "apt", "package": "fish" }, { "via": "dnf", "package": "fish" },
                { "via": "pacman", "package": "fish" }]
  }
}
```

- **Detect fields:** `names` are looked up on `PATH` and in the OS's shell folders (`.exe` added
  on Windows); `version_args` empty skips the check; `version_regex` takes its first group, else
  the whole match; `paths` per OS expand `%VAR%`, a leading `~` and `*` folder segments. An
  optional top-level `args` replaces the OS's login arguments (Git Bash: `--login -i`; Elvish has
  no `-l`). The format is `resources/shells.schema.json`.
- **Thin wrapper:** Hermit builds the package-manager command and **runs it in a visible
  terminal pane**. The user sees the real output, and `sudo` / UAC prompts happen where they
  normally do. Hermit never stores a password or asks for admin rights on its own.
- **Allow-list:** `via` must be one of `brew`, `winget`, `apt`, `dnf`, `pacman`, `zypper`; the
  `package` field is validated against `^[A-Za-z0-9._+-]+$` before it goes anywhere near a
  command line. Arguments are passed as an argv list, never through a shell string.
- **Missing package manager:** say which one is needed and link to its install page. Don't
  install package managers silently.
- **Direct downloads** (later): `{ "via": "download", "url", "sha256" }`. Download to a temp dir,
  verify SHA-256, refuse on mismatch, then unpack to the app's data dir. HTTPS only.
- After the command exits 0, rerun detection for that shell and offer "Open in new tab".

**Implementation (`shells/install.rs`, phase 7):**

- `shells_installable()` → `Vec<InstallPlan { shellId, shellName, license, method, manager, argv,
  needsAdmin, packageManagerFound, installPage }>`: manifest shells with a method on this OS and
  no detected copy (matched by `manifestId`). It's refreshed after every `shells-updated`.
- **Picking a method:** on Linux, `/etc/os-release` `ID` / `ID_LIKE` pick the distro's manager
  (debian / ubuntu → apt, fedora / rhel → dnf, arch → pacman, opensuse / suse → zypper); else the
  first listed manager that's present; else the first listed one (shown as missing).
- **Presence:** the program on `PATH`, then known locations (`/opt/homebrew/bin/brew`,
  `/usr/local/bin/brew`, `/home/linuxbrew/.linuxbrew/bin/brew`,
  `%LOCALAPPDATA%\Microsoft\WindowsApps\winget.exe`, `/usr/bin/<manager>`). apt, dnf, pacman and
  zypper also need `sudo`.
- **argv:** absolute paths when found: `brew install <pkg>`, `winget install --exact --id <pkg>`,
  `sudo apt install <pkg>`, `sudo dnf install <pkg>`, `sudo pacman -S <pkg>`,
  `sudo zypper install <pkg>`. No `-y`: the manager's own confirmation shows in the tab.
- `shells_install(shellId, argv, cols, rows, output)` rebuilds the plan in Rust and refuses when
  its argv differs from the one the dialog showed, or when the manager is missing. It runs through
  `PtyManager::spawn` like a shell and returns the same `Spawned`; the exit comes as `pty-exit`.
- **Webview:** the plan rides on the tab (`Tab.install`); `usePty` calls `shellsInstall` instead
  of `ptySpawn`. On exit 0 the tab reruns detection and counts the shell as installed only when
  it's found. Closing a tab mid-install asks first.

---

## 6. Config and themes

- **Where:** `<OS config dir>/hermit/` (`~/Library/Application Support/hermit`,
  `%APPDATA%\hermit`, `~/.config/hermit`), from Tauri's path API. First run writes a commented
  `config.toml` (`config/settings.rs` → `DEFAULT_CONFIG`) and copies the built-in themes
  (`src-tauri/resources/themes/`, embedded with `include_str!`) into `themes/`.
- **Reading:** `config.toml` parses into a typed `Settings` (`serde(default, deny_unknown_fields)`,
  then range checks), so a partial file works and a misspelled key is an error with its line and
  column. An invalid file keeps the last good settings; the error rides along in the snapshot.
- **Writing:** the Settings screen calls `config_set("section.field", value)`. Rust edits the file
  with `toml_edit` (comments, order and inline comments kept), re-parses the result before saving,
  and writes atomically (temp file, then rename). It refuses while the file has an error, so a
  hand-edited file is never overwritten. The webview applies a change at once and saves after
  200 ms of quiet.
- **Watching:** `notify` watches the folder (config and themes); after 100 ms of quiet Rust
  re-reads both and emits `config-changed` with a full snapshot (settings, error, themes, theme
  issues, path).
- **Themes:** `themes/<id>.toml` with `name`, `mode`, a `[colors]` table (the 16 ANSI colors,
  background, foreground, cursor, selection, optional cursor_accent) and an optional `[chrome]`
  table of DESIGN.md §3 token names. A bad color or missing key rejects the theme and names the
  key; an unknown key is a warning. The built-ins are always listed, even if their files are
  deleted. The UI applies `[chrome]` as CSS variables on `:root`.
- **See-through background:** the window is created transparent (`macOSPrivateApi` on macOS); it
  stays opaque until `background_opacity` < 1 sets `[data-translucent]`. xterm's
  `allowTransparency` is fixed when a terminal is created, so opacity changes reach new tabs.
  Blur uses Tauri's window effects (macOS, Windows; Linux has none).
- Profiles: `[[profiles]]` with `name`, `shell`, `args`, `cwd`, `env`, `theme`, `icon` (one of
  `PROFILE_ICONS` in `config/settings.rs`, mirrored in `components/ProfileIcon.tsx`). A folder
  rule (`[[folder_rules]] path = "~/work/win" profile = "work"`) picks the profile for a new tab
  opened in that folder or below it; the longest matching path wins (compared by path
  components, as written: no symlink resolving, case-sensitive). Validation on load: names set
  and unique, known icons, valid env names, every rule names an existing profile. Shells and
  folders are checked when the profile starts. `config_set_profiles(profiles, folderRules)`
  rewrites both lists in one write (comments inside those tables are lost; the rest of the file
  keeps them).
- **Snippets and keybindings:** `[[snippets]]` (`name`, `command`, `shell` id or `any`, `cwd`,
  `run`) saved by `config_set_snippets`; `[keybindings]` maps an action id to a shortcut such as
  `Cmd+Shift+KeyD` (`KeyboardEvent.code` plus modifiers; empty removes it), set and reset
  (`null` removes the key) through `config_set`. Rust only stores keybindings; the webview checks
  ids against the action table (`src/lib/actions.ts`).
- **Layouts:** `layout_list()`, `layout_save(name, layout)`, `layout_load(name)` →
  `{ layout, problems }` (`config/layouts.rs`). Names match `^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$`,
  so a name can't leave the `layouts/` folder; files are written atomically. A layout is
  `{ tabs: [{ tree, focused }], active }` with `tree` a `pane { shell, profile, cwd, title }` or
  `split { direction, ratio, a, b }` node (ratios 0.1 to 0.9, depth 32 at most). Loading replaces
  missing profiles, shells and folders with defaults and returns a sentence for each.
- **Panes (phase 8):** each tab holds a split tree (`lib/splitTree.ts`: `leaf { paneId }` or
  `split { direction, ratio, a, b }`); pane state (session, shell, profile, folder, size,
  install) lives in `stores/tabs.ts` → `panes`, keyed by id. `SplitView` lays the panes out as one
  flat keyed list placed by computed rects, so a split or close never remounts (and restarts) a
  running pane. A new tab starts in the focused pane's folder (OSC 7) and may get a profile from
  a folder rule; a split runs the same profile or shell in the same folder.

---

## 7. Later: persistent sessions

A separate `hermitd` process owns the PTYs and talks to the window over a local socket (Unix
domain socket / named pipe). The window becomes a client; closing it leaves shells running. Not
before 1.0. The `PtyManager` interface stays the same so the UI doesn't change.

---

## 8. Security boundaries

- Tauri capabilities allow only Hermit's own commands; no `shell:allow-execute`, no `fs` plugin
  scope for the webview.
- Every command validates its input in Rust (session ids exist, sizes are within 1..=1000,
  paths are absolute and exist).
- The webview loads only bundled assets (strict CSP in `tauri.conf.json`: scripts `'self'` only, no `unsafe-eval`; styles allow `'unsafe-inline'` because xterm.js injects `<style>` elements at runtime).
- `freezePrototype` stays off: React and xterm.js assign to properties `Object.prototype` defines
  (`constructor`, `toString`), which throws once it's frozen and leaves a blank window.
- Links in terminal output open through the OS opener only for `http`, `https` and `file`.
- Capabilities beyond core: window close and blur effects, clipboard text read / write,
  `updater:allow-check`, `updater:allow-download-and-install`, `process:allow-restart`. Nothing else.
- **Updates (phase 10):** `tauri-plugin-updater` reads `latest.json` from the latest GitHub
  Release and installs only a build whose signature matches `plugins.updater.pubkey` (Tauri's
  minisign key, not Apple or Windows code signing). The webview checks at start (setting
  `app.check_for_updates`, at most once a day) and installs only after the user confirms.
  Updater artifacts are built only in the `Release` workflow (`tauri.release.conf.json`), so local
  builds need no key.
- **Crashes and logs (phase 10):** `diagnostics.rs` sets a panic hook that logs the panic with its
  location and emits `app-error`; with `panic = "unwind"` only the panicking thread stops. A
  panic while a lock is held poisons it, so later calls through that lock fail too: restart
  Hermit after one. `tauri-plugin-log` writes `hermit.log` in the app log folder (info and up,
  1 MB per file, 3 old files kept). `diagnostics()` returns versions, the OS, detected shells and
  the last 200 log lines, never environment variables or command history.

---

## 9. Control API (phase 11)

One set of terminal operations in Rust (`control/api.rs`), used by programs through a local
socket and, from phase 12, by `hermit mcp`. The MCP adapter only translates; it never manages
terminals itself.

```
agent / script ─► hermit ctl | hermit mcp ─► local socket ─► control::server ─► control::api
                                                                                 │
                         PtyManager (sessions, history, wait) ◄──────────────────┤
                         webview (tabs, panes) ◄── control-request / control_respond
```

- **Endpoint:** `<config dir>/hermit/control/hermit.sock` (`0600`, folder `0700`) on macOS and
  Linux; named pipe `hermit-control-<user>` on Windows. A leftover socket file is replaced; a live
  one (another Hermit) leaves the API off, logged. Removed on exit with the token. The config
  watcher skips `control/`.
- **Protocol:** newline-delimited JSON-RPC 2.0. The first call is `hermit.auth { token, client,
  sessionId }`; the token is 32 random bytes in `control/token` (`0600`), new every launch.
  Errors carry `data.kind`: `unknown_method`, `invalid_params`, `no_session`, `exited`,
  `invalid_path`, `spawn_failed`, `io`, `ui`, `unauthorized`. Lines over 4 MB close the
  connection; 64 connections at most, one thread each (a `wait` blocks only its own).
- **Methods:** `hermit.info`; `terminal.list` (sessions with the pane showing each);
  `terminal.create { shell | profile | program + args, cwd, env, command, name, placement: tab |
  right | down | grid, target, focus }` → `{ id, pane, warning }`; `terminal.write { id, text, enter }` →
  `{ since }`; `terminal.interrupt`; `terminal.read { id, since, maxBytes, raw }` → `{ from, to,
  text, dropped, state }`; `terminal.wait { id, until: exit | output | quiet | match, since,
  pattern, quietMs, timeoutMs }`; `terminal.status`; `terminal.close`; `terminal.focus`;
  `terminal.rename { id, name }`; `terminal.arrange { id, columns }`; `window.fullscreen { on? }` (default true).
- **Grids:** `placement: grid` adds the terminal to a tab and arranges that tab as equal cells
  (`gridTree` in `lib/splitTree.ts`: rows of evenly split panes, a short last row's cells sharing
  its width); the tab stays a grid (`Tab.grid`) as panes are added or closed, until the user
  splits it by hand. Columns come from the window's shape (`gridColumns`: cells near 1.6 wide per
  1 tall, few gaps), 10 per side at most. Without `target`, a new terminal goes next to the
  caller's own pane (its `sessionId` from `hermit.auth`), so an orchestrator stays in its grid.
- **Sessions vs panes:** Rust owns sessions; the webview owns where they show. Layout calls go to
  the window as `control-request { id, op }`, answered by `control_respond` within 5 s; the window
  reports its tabs and panes with `control_sync` after each change (100 ms debounce). A session
  whose pane couldn't open keeps running and the reply carries a `warning`.
- **Programs:** `program` is an absolute path or a name looked up on the user's login-shell `PATH`
  (read once, 3 s at most), since a Dock-opened app gets a short one. `env` names must be valid
  and can't start with `HERMIT_`. `command` is typed into the shell after it starts.
- **Environment:** every terminal gets `HERMIT_CONTROL` (the endpoint) and `HERMIT_SESSION_ID`.
- **Audit:** `control/audit.log`, JSON lines (time, connection, client, caller session, method,
  session, outcome, duration), 1 MB then `audit.log.1`; never terminal text or env values.
- **Not yet:** per-client permissions and approvals (phase 15). Any client with the token can do
  everything.
