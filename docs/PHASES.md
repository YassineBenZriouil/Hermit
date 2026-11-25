# PHASES.md

Step-by-step roadmap for Hermit in 10 phases. Each phase ends with something usable and a list of
checks. Feature behavior lives in `FEATURES.md`, structure in `ARCHITECTURE.md`, libraries in
`TECH_STACK.md`, visuals in `DESIGN.md`, budgets in `PERFORMANCE.md`. This file says **in what
order** and **when a step is done**; it doesn't restate those rules.

---

## How to use this file

- Work top to bottom. Don't start a phase until the previous one passes its **Done when** list on
  macOS (the dev machine). Phases 3 and later also have to pass on Windows and Linux before
  phase 10.
- Tick a box only when the work is merged and checked, not when the code is written.
- **Testing is the owner's job** (`CLAUDE.md` → *Working together*). Every **Tests** list, every
  test command, and every **Done when** check is done by the owner. Claude writes no tests, runs
  none, and hands over a list of what to test.
- Each phase lists **Out of scope**. If a task from a later phase tempts you, write it in that
  phase instead of doing it now.
- If a phase uncovers a decision that's product-shaped (copy, theme, new dependency, security),
  stop and ask (`CLAUDE.md` → *Working together*). Theme changes always need the owner's
  approval (`DESIGN.md`).

### Every phase, every time

- [ ] `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test` clean.
- [ ] `npx tsc --noEmit`, `npx eslint .`, `npx vitest run` clean.
- [ ] No raw colors, sizes or durations outside `src/theme/tokens.css` (`docs/UNVIBECODED.md` §15
      fast checks).
- [ ] No duplicated components or logic (`docs/COMPONENTIZE.md` §10 fast checks).
- [ ] Every new view has its states from `DESIGN.md` §8.
- [ ] Keyboard path works and focus is visible for everything added.
- [ ] Docs updated if a rule, a format or a decision changed (`ARCHITECTURE.md`, `FEATURES.md`,
      this file's status).
- [ ] Anything not checked (an OS, a shell, a release build) is written in the phase's notes.

### Overview

| # | Phase | Result | Main risk |
| --- | --- | --- | --- |
| 1 | Foundations | Empty, styled window; CI green | Toolchain setup on 3 OSes |
| 2 | PTY spike | One real shell in one window on macOS | PTY ↔ webview plumbing |
| 3 | Cross-platform PTY | Same spike on Windows (ConPTY) and Linux | ConPTY quirks |
| 4 | Tabs and terminal polish | Daily-usable single-shell terminal | Copy, paste and keyboard edge cases |
| 5 | Themes and settings | `config.toml`, live themes, settings UI | Config errors losing user data |
| 6 | Shell detection and picker | Every installed shell listed and openable | Odd install locations, WSL |
| 7 | Shell installer | Install a shell from inside Hermit | Security of running installers |
| 8 | Split panes and profiles | Several shells side by side; per-folder profiles | Focus and resize bugs |
| 9 | Palette, snippets, saved layouts | Power-user workflow | Scope creep |
| 10 | Hardening and release 1.0 | Release builds on 3 OSes with updates (macOS unsigned) | Gatekeeper friction, perf regressions |
| 11 | Control API core | Programs drive terminals through a local socket and `hermit ctl` | Sessions owned by Rust without breaking panes |
| 12 | MCP adapter | Claude Code, Codex, Gemini CLI… discover and call Hermit's tools | MCP client differences |
| 13 | Agent providers and orchestration | An orchestrator agent launches, briefs and watches worker agents | Detecting an agent's state from a terminal |
| 14 | Agent grid | Agents shown as an equal grid with minimal status | Layout churn while terminals start |
| 15 | Permissions and recovery | Approvals, per-agent limits, restoring agents after a restart | Safe defaults without nagging |

Phases 11 to 15 (agent orchestration, owner's request 2026-11-24) started before phase 10's checks
were done, by the owner's choice. Hermit stays a terminal: it runs agents, it isn't one.

---

## Phase 1: Foundations

**Goal:** a repository where every later phase can start writing product code on day one: the
app opens an empty window with the right tokens, fonts and theme mode, and CI runs on all three
OSes.

**Depends on:** nothing.

**Status (2026-10-26):** implemented; boxes stay unticked until the owner runs the **Done when**
checks. Mark: the owner supplied the final logo (`docs/brand/`, 2026-10-26); app icons are
generated from `docs/brand/app-icon.png`.
`src/lib/ipc.ts` is created in phase 2 with the first command; the ESLint rule that forces every
`invoke` through it is already in `eslint.config.js`.

### Tasks

**Toolchain**
- [ ] Install prerequisites on the Mac (`TECH_STACK.md` §6): Xcode CLT, `rustup` stable, Node LTS
      via `nvm`.
- [ ] Pin versions: `rust-toolchain.toml`, `.nvmrc`, exact versions in `package.json` and
      `Cargo.lock` committed.
- [ ] Scaffold with `cargo create-tauri-app` (React + TypeScript, Vite).
- [ ] Rename everything to Hermit: product name, window title, bundle id `dev.hermit.app`
      (placeholder until the owner picks a domain they own).
- [ ] Remove scaffold leftovers: demo `greet` command, default Vite / Tauri / React icons and
      favicons, sample CSS.

**Project rules**
- [ ] Create `CLAUDE.md` with Hermit's rules: *Project*, *Working together*, *Naming*, *Code*
      (no mobile rules).
- [ ] Point `CLAUDE.md` at `DESIGN.md`, `docs/UNVIBECODED.md`, `docs/COMPONENTIZE.md` and
      `PERFORMANCE.md`.
- [ ] ESLint (typescript-eslint, react-hooks), Prettier with the house settings, `tsc` strict.
- [ ] `clippy` lints at `-D warnings`, `rustfmt.toml`.

**Folder structure** (from `ARCHITECTURE.md` §2)
- [ ] Frontend: `src/components/ui/`, `src/components/`, `src/features/{terminal,shells,settings}/`,
      `src/stores/`, `src/lib/`, `src/theme/`, `src/assets/fonts/`.
- [ ] Backend: `src-tauri/src/{commands,pty,shells,config,platform}/` with empty `mod.rs` files.
- [ ] `src/lib/ipc.ts`: the only file that calls `invoke`; typed wrappers only.

**Design base**
- [ ] `src/theme/tokens.css`: every color token for light and dark (`DESIGN.md` §3), type roles
      (§4), radius, spacing, motion and z-index (§5). Dark values under
      `@media (prefers-color-scheme: dark)`, plus `[data-theme]` overrides for the later setting.
- [ ] Bundle IBM Plex Sans (400, 600) and Plex Mono (400, 400 italic, 600) as `woff2` with
      `@font-face`, `font-display: block`, metric-matched fallbacks. Keep the OFL license file.
- [ ] Base reset: `body` background and text from tokens, `:focus-visible` style using
      `accent-text`, `prefers-reduced-motion` turns transitions off.
- [ ] `Icon` component wrapping `@phosphor-icons/react` (one size grid, one weight).
- [ ] App icon and mark: drawn on a 24-unit grid per `DESIGN.md` §1 and `docs/UNVIBECODED.md`
      §17. **Ask the owner to approve the drawing** before generating icon sizes.

**Security baseline**
- [ ] Tauri capabilities: only Hermit's own commands; remove default plugin permissions not
      needed.
- [ ] Strict CSP in `tauri.conf.json` (no remote scripts, no `unsafe-eval`).

**CI**
- [ ] GitHub Actions matrix: `macos-latest` (arm64), `windows-latest`, `ubuntu-22.04` (install
      `libwebkit2gtk-4.1-dev`).
- [ ] Jobs: fmt, clippy, cargo test, tsc, eslint, vitest, `tauri build` (artifacts kept 7 days).
- [ ] Cache Cargo and npm.

### Done when
- [ ] `npm run tauri dev` opens a window titled "Hermit" with the `bg` color and Plex Sans text.
- [ ] Switching macOS between light and dark changes the window with no reload.
- [ ] CI is green on all three OSes and produces an installer for each.
- [ ] No default framework icon or favicon left (`docs/UNVIBECODED.md` §17 fast check).

### Out of scope
Any terminal, PTY or tab code.

### Risks
- Linux CI webkit packages differ by distro version; pin the runner image.
- Font licensing: keep the OFL text in the bundle.

---

## Phase 2: PTY spike (macOS)

**Goal:** one window, one real shell. Typing works, colors work, resize works, on macOS. This is
the "one thing to do first" from `PROJECT.md` §11.

**Status (2026-10-26):** implemented, waiting for the owner's checks. The **Tests** list below is
the owner's (no tests written by Claude). Not done on purpose: `pty_spawn` takes no `args` / `env`
yet (profiles, phase 8); xterm's `onBinary` (legacy X10 mouse bytes) isn't forwarded; the
performance numbers are the owner's to log.

**Depends on:** phase 1.

### Tasks

**Rust: `pty` module**
- [ ] `PtyManager` in Tauri state: `Mutex<HashMap<SessionId, Session>>`; `SessionId` is a
      `u32` counter, never reused in one run.
- [ ] `Session` holds the PTY master, the writer, the child handle and the reader thread handle.
- [ ] `spawn(path, args, cwd, env, cols, rows, channel)`: open the PTY with `portable-pty` at the
      given size, set `TERM=xterm-256color`, `COLORTERM=truecolor`, `TERM_PROGRAM=Hermit`,
      `TERM_PROGRAM_VERSION`, start the shell as a login shell (`-l`) on macOS.
- [ ] Default shell on macOS: `$SHELL`, falling back to `/bin/zsh`, then `/bin/sh`.
- [ ] Reader thread: blocking `read` into a 64 KB buffer, flush to the `Channel` as raw bytes
      every 8 ms or when the buffer fills (`ARCHITECTURE.md` §3).
- [ ] Exit watcher: on child exit, emit `pty-exit { id, code }`, join the reader, drop the session.
- [ ] Window close kills every child (no orphans; verify with `ps`).

**Rust: commands** (`src-tauri/src/commands/pty.rs`)
- [ ] `pty_spawn`, `pty_write`, `pty_resize`, `pty_kill`.
- [ ] Validate input: session exists, `cols` and `rows` in `1..=1000`, `cwd` absolute and exists.
- [ ] Errors: one `PtyError` enum (`thiserror`) mapped to a serializable IPC error with a
      message the UI can show.

**Frontend: terminal**
- [ ] `features/terminal/TerminalView.tsx`: creates one xterm.js instance in a ref (never in React
      state), loads fit, webgl (fallback to DOM on context loss), unicode11.
- [ ] `features/terminal/usePty.ts`: spawns on mount, wires `onData` → `pty_write`, channel →
      `term.write`, disposes and kills on unmount.
- [ ] Resize: `ResizeObserver` on the pane → fit → `pty_resize`, debounced to one per animation
      frame.
- [ ] xterm options from tokens: font Plex Mono 14px, line height 1.2, Graphite / Paper colors
      hard-wired for now (themes come in phase 5).
- [ ] Exit state in the pane: "zsh exited with code 0" plus "Restart" and "Close" buttons
      (`DESIGN.md` §8).
- [ ] Spawn failure state: path tried and the reason.

**Tests**
- [ ] Rust: spawn `/bin/sh -c 'echo ok'`, read `ok` from the reader, get exit code 0.
- [ ] Rust: resize a live session and read `stty size` back.
- [ ] Rust: invalid session id and out-of-range size return errors, not panics.

### Done when
- [ ] Typing in zsh echoes; `ls --color`, `git log`, `vim`, `htop`, `less` render correctly.
- [ ] `Ctrl+C` stops `sleep 100`; `Ctrl+D` exits and shows the exit state.
- [ ] Resizing the window during `htop` redraws cleanly; `tput cols` matches the visible width.
- [ ] `printf '\e[38;2;255;100;0mtruecolor\e[0m'` shows orange; emoji and CJK don't break
      alignment.
- [ ] Closing the window leaves no shell process behind.
- [ ] First rough numbers logged: start to prompt, keystroke echo (`PERFORMANCE.md` §1).

### Out of scope
Tabs, settings, themes, Windows and Linux, copy and paste polish.

### Risks
- Sending text instead of bytes over IPC breaks multi-byte characters and costs speed; keep
  bytes end to end.
- macOS login-shell environment (PATH from `.zprofile`) differs from a GUI app's; check `echo $PATH`.

---

## Phase 3: Cross-platform PTY (Windows and Linux)

**Goal:** the phase 2 spike works the same on Windows (ConPTY) and Linux, with per-OS code kept
behind one interface.

**Depends on:** phase 2.

**Status (2026-10-26):** implemented, waiting for the owner's checks on Windows 11 and Linux (none
were run). The trait is `platform::Platform` with `default_shell`, `login_args`, `env_defaults`
(variables set only when missing: `LANG` on macOS) and `pty_requirement` (the ConPTY note added to
a spawn error on Windows). `open_url` moves to phase 4 with clickable links. No Windows version
probe: a missing ConPTY surfaces as the spawn error plus that note. No console-window flag is
needed yet; ConPTY spawns without a window, and the version checks in phase 6 will need
`CREATE_NO_WINDOW`.

### Tasks

**Platform layer**
- [ ] `platform/mod.rs`: a `Platform` trait with `default_shell()`, `login_args(shell)`,
      `env_overrides()`, `open_url(url)`.
- [ ] `macos.rs`, `windows.rs`, `linux.rs` implement it; the rest of the code never uses
      `cfg(target_os)` directly.

**Windows**
- [ ] Default shell: `pwsh.exe` if on `PATH`, else `powershell.exe`, else `%ComSpec%` (`cmd.exe`).
- [ ] Check ConPTY is available (Windows 10 1809+); show a clear error on older versions.
- [ ] Verify `Ctrl+C`, arrow keys, `cls`, and resize in PowerShell 5.1, PowerShell 7 and cmd.
- [ ] Hide the console window flash on spawn (`CREATE_NO_WINDOW` where needed).
- [ ] Handle paths with spaces (`C:\Program Files\...`).

**Linux**
- [ ] Default shell from `$SHELL`, else the user's entry in `/etc/passwd`, else `/bin/sh`.
- [ ] Test on Ubuntu (GNOME, Wayland and X11) and one non-Debian distro (Fedora or Arch).
- [ ] Check webkit2gtk WebGL works; if not, the DOM renderer fallback kicks in.

**Shared**
- [ ] Line endings: nothing converts `\r\n` in Hermit; the PTY handles it.
- [ ] CI runs the Rust PTY tests on all three OSes (Windows test uses `cmd /c echo ok`).
- [ ] Record the performance baseline on macOS and Windows (`PERFORMANCE.md` §4).

### Done when
- [ ] The phase 2 **Done when** list passes on Windows 11 (PowerShell 7, Windows PowerShell,
      cmd) and Ubuntu (bash).
- [ ] `vim` (or `nvim`) and `htop` / `btop` work on Linux; `Get-ChildItem` coloring and
      `Read-Host` work on Windows.
- [ ] No `cfg(target_os)` outside `platform/` (`rg -n 'cfg\(target_os' src-tauri/src --glob '!platform/**'`).

### Out of scope
WSL (phase 6), installers, signing.

### Risks
- ConPTY bugs on older Windows 10 builds: state the minimum version and test on it.
- Windows Defender may flag unsigned dev builds; note it, don't work around it.

---

## Phase 4: Tabs and terminal polish

**Goal:** Hermit is usable as a daily single-shell terminal: tabs, copy and paste, find, links,
and the keyboard behaves like the user expects on each OS.

**Depends on:** phase 3.

**Status (2026-10-26):** implemented, waiting for the owner's checks (nothing was run or tested).
Owner decisions: clipboard through `tauri-plugin-clipboard-manager`; Windows skips the
running-process prompt for now (`shortcut:` in `platform/windows.rs`). Shortcuts on Windows and
Linux: jump with `Alt+1`…`Alt+9`, move with `Ctrl+Shift+PgUp` / `PgDn`. Option as Meta is one
switch (`macOptionIsMeta`, off) until phase 5 adds settings and the left / right split. Tauri's
file-drop handling is off (`dragDropEnabled: false`) so HTML5 tab dragging works on Windows.

### Tasks

**Tabs**
- [ ] `stores/tabs.ts` (zustand): tabs list, active tab, each tab `{ id, sessionId, shellName,
      title, cwd }`. Narrow selectors so output in one tab doesn't re-render others.
- [ ] `components/TabBar.tsx`: tab items (shell name in Plex Mono + folder), active marker
      (2px `accent-text`), `+` button, overflow scroll with the active tab kept visible.
- [ ] New tab `⌘T` / `Ctrl+Shift+T`, close `⌘W` / `Ctrl+Shift+W`, next and previous
      `⌃Tab` / `⌃⇧Tab`, jump `⌘1`…`⌘9`.
- [ ] Reorder by drag and by `⌘⇧[` / `⌘⇧]`; drag works with keyboard too (focus + shortcut).
- [ ] Background tabs keep reading PTY output but don't render until shown (`PERFORMANCE.md` §2.1).
- [ ] Close-with-running-process prompt naming the process (needs `pty_foreground_process(id)`:
      `tcgetpgrp` on Unix, process tree on Windows). Uses the app's dialog, never `confirm()`.
- [ ] Closing the last tab closes the window (setting later).

**Current folder**
- [ ] Parse OSC 7 (`file://host/path`) in xterm.js to update the tab's `cwd`.
- [ ] Ship small shell snippets in the docs that enable OSC 7 for zsh, bash, fish and pwsh (the
      user opts in; Hermit never edits dotfiles).
- [ ] Tab title from OSC 0 / 2 when set.

**Keyboard and clipboard**
- [ ] Copy `⌘C` / `Ctrl+Shift+C` (only when there's a selection), paste `⌘V` / `Ctrl+Shift+V`.
- [ ] Bracketed paste on; multi-line paste asks first, showing the line count.
- [ ] macOS: Option as Meta (setting, default off for left and right separately).
- [ ] Keybindings defined in one table in `src/lib/keybindings.ts` (no shortcuts scattered in
      components).
- [ ] OSC 52 clipboard via `@xterm/addon-clipboard`, write only (no read by remote programs).

**Find and links**
- [ ] Find bar `⌘F` / `Ctrl+Shift+F` with next, previous, case and regex toggles, match count,
      "No matches" state.
- [ ] Clickable URLs with `⌘` / `Ctrl` held, opened via `platform::open_url` (http, https, file only).

**Status bar**
- [ ] Shell name and version (version blank until phase 6), grid size `120×36`, encoding.

### Done when
- [ ] 10 tabs open at once; switching is instant; idle CPU under budget (`PERFORMANCE.md` §1).
- [ ] Copy and paste work on all three OSes, including a 1,000-line paste with the prompt.
- [ ] Closing a tab running `npm run dev` (or `sleep 100`) asks first and names it.
- [ ] Every action reachable by keyboard; tab bar works with a screen reader (VoiceOver check).
- [ ] Find highlights matches across 10,000 lines of scrollback.

### Out of scope
Themes and settings UI (phase 5), choosing a different shell per tab (phase 6), splits (phase 8).

### Risks
- Shortcut clashes with shells (`Ctrl+C`, `Ctrl+W` in bash). On Windows and Linux use the
  `Ctrl+Shift` forms so plain `Ctrl` keys reach the shell.

---

## Phase 5: Themes and settings

**Goal:** everything visual and behavioral is configurable through one `config.toml` and a
settings screen that edits the same data, with live reload and no lost settings on errors.

**Depends on:** phase 4.

**Status (2026-10-26):** implemented, waiting for the owner's checks (nothing was run or tested,
and the **Tests** list is the owner's). Owner decisions: `toml_edit` for writing, `fontdb` for the
font list, theme colors unchanged. Settings opens with `⌘,` / `Ctrl+,` or the gear in the tab
bar. Notes: opacity changes reach new tabs (xterm's `allowTransparency` is fixed at creation);
ligatures switch that terminal to xterm's DOM renderer; blur works on macOS and Windows only;
the window is now created transparent (`macOSPrivateApi`), opaque until opacity drops below
100%.

### Tasks

**Config (Rust, `config/`)**
- [ ] `Settings` struct with a default for every key; a partial file works (`serde(default)`).
- [ ] Location from the OS config dir (`TECH_STACK.md` §1); create it with commented defaults on
      first run.
- [ ] Parse errors: keep the last good settings, emit `config-error { line, column, message }`.
- [ ] Write path: the settings UI writes through Rust, which edits the file with `toml_edit` so
      the user's comments and ordering survive. *New dependency: ask first.*
- [ ] `notify` watches `config.toml` and `themes/`; emit `config-changed` after a 100 ms debounce.
- [ ] Atomic writes (write temp file, then rename) so a crash never leaves half a file.

**Themes**
- [ ] Theme file format: name, `mode` (light / dark), 16 ANSI colors, foreground, background,
      cursor, selection, optional chrome overrides limited to `DESIGN.md` §3 token names.
- [ ] Ship `hermit-paper.toml` and `hermit-graphite.toml` (`DESIGN.md` §3) as resources; copy them
      to the user's `themes/` on first run.
- [ ] Theme validation: unknown keys warned, bad colors rejected with the key name.
- [ ] Chrome mode: System / Light / Dark sets `[data-theme]` on `:root`; System follows the OS live.
- [ ] Terminal theme follows chrome mode unless the user picks one (`DESIGN.md` §2).

**Settings UI (`features/settings/`)**
- [ ] Sections: Appearance (mode, terminal theme, font family, size, line height, ligatures,
      background opacity), Terminal (cursor style and blink, scrollback, bell: none / visual /
      sound, Option as Meta, multi-line paste prompt), Keybindings (read-only list for now).
- [ ] Font family picker lists installed monospace fonts (from Rust via `font-kit` or system
      APIs; *new dependency, ask first*), with Plex Mono default.
- [ ] Every control has a visible label; changes apply live and are saved at once (no Save
      button); "Open config.toml" button.
- [ ] Invalid config banner at the top of settings with line, column and the message.
- [ ] Background opacity and blur: off by default, terminal background only (`DESIGN.md` §6).

**Tests**
- [ ] Rust: defaults, partial file, invalid file keeps last good, round trip keeps comments.
- [ ] Rust: theme validation errors name the key.
- [ ] Vitest: settings store applies `config-changed`.

### Done when
- [ ] Editing `config.toml` in another editor changes the font size in Hermit within 1 s.
- [ ] A typo in `config.toml` shows the error with its line and keeps the app working.
- [ ] Switching Paper ↔ Graphite updates every open tab with no flicker.
- [ ] A theme file dropped into `themes/` appears in the picker without restarting.
- [ ] Settings screen passes the contrast and keyboard checks.

### Out of scope
Profiles and folder rules (phase 8), editable keybindings UI (phase 9), theme gallery (after 1.0).

### Risks
- Losing a user's hand-edited config: always edit in place with comments kept, never regenerate.

---

## Phase 6: Shell detection and picker

**Goal:** Hermit finds every shell installed on the machine (including WSL distros), shows them
in one place, and opens any of them in a new tab.

**Depends on:** phase 5.

**Status (2026-10-26):** implemented, waiting for the owner's checks. Nothing was run or tested,
and the **Tests** list is the owner's, including the manifest-validation test
(`shells::manifest::parse` is the function to call). Built and clippy-clean on Windows only;
the macOS and Linux paths (`/etc/shells`, Homebrew, Nix) haven't been compiled locally. Owner
decisions: the `regex` crate for `version_regex`; the picker is `Ctrl+Shift+Space` on Windows and
Linux (`Ctrl+Shift+T` is already New tab there). Notes: the manifest gained an optional `args`
(Git Bash `--login -i`; Elvish has no `-l`); sh and dash have no version flag, so their version
stays blank; `default_shell` lives in `[terminal]`; the cache is
`<config dir>/shells-cache.json`; "Pick another shell" on a failed pane opens the picker for a new
tab rather than replacing the failed one.

### Tasks

**Manifest (`resources/shells.json`)**
- [ ] Format from `ARCHITECTURE.md` §5, `detect` part only for now: `id`, `name`, `license`,
      `detect.names`, `detect.version_args`, `detect.version_regex`, per-OS extra paths.
- [ ] Entries: sh, bash, zsh, fish, pwsh, powershell (5.1), cmd, nu, dash, ksh, tcsh, elvish,
      xonsh, Git Bash.
- [ ] JSON schema file and a Rust test that validates the bundled manifest.

**Detection (Rust, `shells/detect.rs`)**
- [ ] macOS and Linux: `/etc/shells`, `PATH` via `which`, Homebrew prefixes, Nix profile,
      `$SHELL` marked as the system default.
- [ ] Windows: `%ComSpec%`, `powershell.exe`, `pwsh.exe` on `PATH` and under
      `Program Files\PowerShell\*`, Git Bash, Scoop and winget shim folders.
- [ ] WSL: `wsl.exe -l -q` (decode UTF-16LE, strip NULs); each distro becomes a shell launched
      with `wsl.exe -d <name>`; skipped cleanly when WSL isn't installed.
- [ ] Resolve symlinks and dedupe (same real path = one entry, keep the shortest path).
- [ ] Versions: run each check in parallel with a 2 s timeout; regex extracts the version; a
      failed check leaves the version blank.
- [ ] Cache results in the config dir keyed by path and mtime; "Rescan" ignores the cache.
- [ ] Command `shells_detect(force: bool)` and event `shells-updated`.

**UI**
- [ ] `stores/shells.ts`: detected shells, Hermit default shell id, loading and error state.
- [ ] `features/shells/ShellsPanel.tsx` (`⌘⇧S`): plain list rows with name, version, path,
      "System default" and "Hermit default" labels; "Open", "Set as Hermit default", "Rescan".
- [ ] Note under "Set as Hermit default": it changes Hermit only, not the system login shell.
- [ ] `components/ShellPicker.tsx`: new-tab dropdown on `+` and `⌘⇧T`, type to filter, arrow
      keys, Enter opens.
- [ ] Tabs remember their shell; "Restart" in the exit state restarts the same shell.
- [ ] Status bar shows the shell version.
- [ ] States: "Looking for shells…" with the paths checked, only-OS-shell-found, per-shell
      detection error (`DESIGN.md` §8).
- [ ] `default_shell` setting in `config.toml` (by id or absolute path); a missing default falls
      back to the OS default with a notice.

**Tests**
- [ ] Rust: `/etc/shells` parsing (comments, blanks, duplicates), version regexes against real
      output samples per shell, WSL output decoding, dedupe by real path.

### Done when
- [ ] On the Mac: zsh, bash, sh, dash and Homebrew fish (if installed) listed with versions in
      under 1 s.
- [ ] On Windows: cmd, Windows PowerShell, PowerShell 7, Git Bash and each WSL distro listed and
      openable.
- [ ] Removing a shell and pressing Rescan removes it.
- [ ] Opening four different shells in four tabs works; each tab shows its shell name.

### Out of scope
Installing shells (phase 7), profiles (phase 8).

### Risks
- Running unknown binaries for version checks: run only paths that came from known locations
  and manifest names, with a timeout and no shell interpretation.

---

## Phase 7: Shell installer

**Goal:** the differentiator. A user installs a shell from inside Hermit and opens it, without
touching another terminal, through the OS package manager.

**Depends on:** phase 6.

**Status (2026-10-27):** implemented, waiting for the owner's checks. Nothing was run or tested,
and the **Tests** list is the owner's: `shells::install::plan(entry, os, distro, locate)` takes the
OS key, the os-release ids and a locator, so plans per OS and distro and the rejection of bad
`via` / package names can be tested without touching the machine (`distro_ids` parses
`/etc/os-release`). Built, clippy-clean, linted and type-checked on macOS only; Windows and Linux
not compiled locally. Homebrew names checked with `brew info` on 2026-10-27 (`powershell` is a
formula now); winget, apt, dnf, pacman and zypper names not checked by hand yet (README table).
Notes: panes don't exist until phase 8, so the install runs in a new **tab**; Rust rebuilds the
plan and refuses to run when its argv differs from the one shown; apt / dnf / pacman / zypper run
without `-y`, so their own confirmation shows in the tab; fish has no winget entry (no native
Windows fish), PowerShell 7 has no Linux entry (it needs Microsoft's repository); closing a tab
mid-install asks first; the toast is the app's first (`stores/toasts.ts`, `components/Toasts.tsx`)
and stays until dismissed. A Windows app execution alias (`WindowsApps\winget.exe`) counts as
present for both the plan and `PtyManager::spawn`.

### Tasks

**Manifest `install` entries**
- [ ] Add per-OS install methods (`ARCHITECTURE.md` §5): `brew`, `winget`, `apt`, `dnf`,
      `pacman`, `zypper`.
- [ ] For each manifest shell, verify the package name in each package manager by hand and note
      the date checked.
- [ ] License field shown in the UI (GPL, MIT, BSD) next to the install button.

**Rust (`shells/install.rs`)**
- [ ] `plan_install(shell_id) -> InstallPlan { method, argv, needs_admin, package_manager_found }`.
- [ ] Allow-list of `via` values and package names validated with `^[A-Za-z0-9._+-]+$`; argv is
      a list, never a shell string.
- [ ] Linux distro detection from `/etc/os-release` (`ID`, `ID_LIKE`) to pick apt / dnf /
      pacman / zypper.
- [ ] Package manager presence check (`brew`, `winget`, …) on `PATH` and known locations
      (`/opt/homebrew/bin/brew`).
- [ ] `needs_admin`: true for apt / dnf / pacman / zypper (prefixed with `sudo`), false for brew;
      winget handles UAC itself.
- [ ] Run the argv in a **new pane** using the existing PTY layer so prompts (`sudo` password,
      winget agreements) happen in the open.
- [ ] On exit 0: rerun detection for that shell; if it isn't found, say so with the paths checked.
- [ ] Unit tests: plan per OS and distro, rejection of bad package names and unknown `via`.

**UI**
- [ ] Shells panel "Available" section: shells in the manifest and not detected, with method
      ("via Homebrew") and license.
- [ ] Install dialog: shows the exact command, whether admin rights are needed, and the license;
      buttons "Install fish" and "Cancel".
- [ ] Progress: the pane with live output and a step label above it ("Installing fish with
      Homebrew").
- [ ] Success: toast plus "Open fish in a new tab".
- [ ] Failure: exit code, last 20 lines, "Retry", "Copy log"; nothing half-registered.
- [ ] Missing package manager: names it and links to its official install page; Hermit doesn't
      install package managers.

**Docs**
- [ ] `FEATURES.md` §5 updated with the final flow; per-shell license table in the README.

### Done when
- [ ] Fresh macOS with Homebrew: install fish from the app and open it in a tab, no other terminal.
- [ ] Windows: install PowerShell 7 and nushell through winget from the app.
- [ ] Ubuntu: install fish through apt, password prompt shown in the pane.
- [ ] A package name with a space or `;` in the manifest is rejected by the tests.
- [ ] Cancelling mid-install (`Ctrl+C` in the pane) leaves Hermit in a clean state.

### Out of scope
Direct downloads with checksums, bundled shells, setting up prompts or dotfiles (all after 1.0).

### Risks
- Trust: never run anything the user didn't see first. The command shown is exactly the argv run.
- Package names drift between distro releases; keep the manifest as data so fixes don't need a
  new build (manifest update channel can come after 1.0).

---

## Phase 8: Split panes and profiles

**Goal:** several shells side by side in one tab, and profiles that pick the right shell, folder,
env and theme automatically.

**Depends on:** phase 7.

**Status (2026-10-27):** implemented, waiting for the owner's checks. Nothing was run or tested;
the **Tests** list is the owner's: `lib/splitTree.ts` is pure (`splitPane`, `removePane`,
`setRatio`, `layout`, `neighbour`), and in Rust `config::profiles::for_folder` /
`start_folder` and `Settings::validate_profiles` take everything as arguments. Built, clippy-clean,
linted and type-checked on macOS only. Decisions to confirm: focus is `Alt+arrows` off macOS (as
in Windows Terminal; it takes Alt+arrow from shells that bind it); a new tab now starts in the
focused pane's folder (needed for "opening a tab inside `~/work/win`"); "Split with…" is
`⌘` / `Ctrl` + Enter or click in the existing shell picker rather than a separate menu; the
GPU cap counts every pane in the window (hidden tabs hold WebGL contexts too); folder rules are
edited in `config.toml` only (Settings lists them under their profile, and deleting or renaming a
profile updates them). Known gap: xterm keeps `Tab` inside a terminal, so the keyboard path to a
divider is from the tab bar (dividers come right after it); there's no shortcut to leave a
terminal yet.

### Tasks

**Panes**
- [ ] Layout model in `stores/tabs.ts`: each tab holds a split tree (`Leaf { paneId, sessionId }`
      or `Split { direction, ratio, a, b }`).
- [ ] `components/Pane.tsx` and `components/SplitView.tsx`; the divider is a focusable separator
      with arrow-key resizing (`role="separator"`, `aria-valuenow`).
- [ ] Split right `⌘D`, split down `⌘⇧D` (Windows / Linux: `Ctrl+Shift+D` and
      `Ctrl+Shift+Alt+D`); new pane opens the same shell and folder as the focused pane.
- [ ] Focus with `⌘⌥` + arrows; focused pane gets a 1px `accent-text` outline only when more
      than one pane is open.
- [ ] Zoom a pane `⌘⇧Enter` (toggle full tab).
- [ ] Close pane `⌘W`; the sibling takes the space.
- [ ] Past 8 visible panes, extra panes use the DOM renderer (`PERFORMANCE.md` §2.5).
- [ ] Each pane's shell picker: "Split with…" opens a different shell.

**Profiles**
- [ ] `[[profiles]]` in `config.toml`: `name`, `shell`, `args`, `cwd`, `env`, `theme`, `icon`
      (from the icon set).
- [ ] `[[folder_rules]]`: `path` (with `~`) → `profile`; longest matching path wins.
- [ ] New tab uses: explicit pick > folder rule for the current pane's folder > default shell.
- [ ] Profiles listed in the shell picker above plain shells.
- [ ] Settings UI: Profiles section to add, edit, delete (delete confirms and names the profile).

**Tests**
- [ ] Vitest: split tree insert, remove, resize, focus movement.
- [ ] Rust: folder rule matching, profile validation (missing shell, bad cwd).

### Done when
- [ ] A tab with zsh, pwsh and fish panes side by side; each resizes and redraws correctly.
- [ ] Opening a tab inside `~/work/win` picks the pwsh profile from a folder rule.
- [ ] All pane actions work by keyboard only; dividers are announced by VoiceOver.

### Out of scope
Saving layouts (phase 9), broadcasting input to several panes (after 1.0).

### Risks
- WebGL context limits with many panes: covered by the DOM fallback; test with 12 panes.

---

## Phase 9: Command palette, snippets and saved layouts

**Goal:** the power-user layer: every action is searchable, saved commands run in the right
shell, and a working setup can be saved and reopened.

**Depends on:** phase 8.

**Status (2026-10-27):** implemented, waiting for the owner's checks. Nothing was run or tested;
the **Tests** list is the owner's: `lib/actions.ts` (`ACTIONS`), `lib/fuzzy.ts` (`fuzzyScore`),
`features/snippets/runSnippet.ts` (`runsIn`), and in Rust `config::layouts` (`to_toml`,
`from_toml`, `check` with an `installed` callback). Built, clippy-clean, linted and type-checked
on macOS only. Notes: the action table is `src/lib/actions.ts` (ids, titles, default shortcuts);
handlers stay in `features/tabs/actions.ts` → `runCommand`, and per-shell, theme, snippet and
layout items are built from live state in `features/palette/usePaletteItems.ts`. Recently used
items are kept in the webview's `localStorage` (a per-machine convenience; lost if storage is
cleared). A recorded shortcut needs ⌘ / ⌃ / ⌥ / Ctrl / Alt or a function key, so plain keys always
reach the shell; keeping a conflicting shortcut removes it from the other action. A snippet's
`cwd` applies only to the new tab it opens. "Reopen the last layout" autosaves 1 s after changes,
so changes in the last second before quitting can be missed.

### Tasks

**Command palette**
- [ ] Action registry in `src/lib/actions.ts`: every action (new tab in X, split, theme, settings,
      install shell, rescan) has an id, label, shortcut and handler. Keybindings and the palette
      both read it, so nothing is defined twice.
- [ ] `components/CommandPalette.tsx` (`⌘⇧P` / `Ctrl+Shift+P`): `raised` panel at 20% height,
      max-width 640px, fuzzy search, arrow keys, Enter runs, Esc closes and returns focus.
- [ ] Recently used actions on top; "No commands match `xyz`" empty state.

**Snippets**
- [ ] `[[snippets]]` in `config.toml`: `name`, `command`, `shell` (id or `any`), optional `cwd`.
- [ ] Running a snippet: if the focused pane runs the target shell, paste it (with bracketed
      paste) without pressing Enter unless `run = true`; else open a tab in that shell and run it.
- [ ] Snippets in the palette with their target shell shown; Settings section to manage them.
- [ ] Snippets never run on startup or automatically.

**Editable keybindings**
- [ ] Settings → Keybindings: list from the action registry, record a new shortcut, conflict
      warning naming the other action, reset to default.

**Saved layouts**
- [ ] "Save layout" stores tabs, split trees, shells or profiles, folders and titles to
      `layouts/<name>.toml`.
- [ ] "Open layout" recreates them as new shells (not the old processes); missing shells or folders
      are listed, not silently skipped.
- [ ] Optional setting: restore the last layout on launch (off by default).

**Tests**
- [ ] Vitest: action registry has no duplicate ids or shortcuts; fuzzy ranking; snippet routing.
- [ ] Rust: layout save and load round trip; missing shell reported.

### Done when
- [ ] Every action in the app is in the palette and runs from it.
- [ ] A bash snippet run from a pwsh pane opens a bash tab and runs there.
- [ ] Save a 3-tab, 5-pane layout, quit, open the layout: same structure, shells and folders.

### Out of scope
Persistent sessions (shells that survive closing the app), plugins, theme gallery.

### Risks
- Scope creep: the palette is a list of existing actions, not a new feature surface.

---

## Phase 10: Hardening and release 1.0

**Goal:** an auto-updating 1.0 on macOS (never Apple-signed), Windows and Linux that meets the performance
budgets and doesn't lose user data.

**Depends on:** phase 9.

**Status (2026-10-27):** the code tasks are implemented, waiting for the owner's checks; the rest
of the phase is the owner's. Nothing was run or tested. Built, clippy-clean, linted and
type-checked on macOS only; `npm audit --omit=dev` found 0 vulnerabilities; `cargo audit` /
`cargo deny` aren't installed locally and run in CI's `audit` job.

- Done in code: panic hook + recoverable error (`diagnostics.rs`, release `panic = "unwind"`);
  `tauri-plugin-log` with rotation; Copy diagnostics (Settings → Help and the palette); screen
  reader setting (`terminal.screen_reader`); `tauri-plugin-updater` (check at start at most once a
  day, setting `app.check_for_updates`, "Check for updates" action, install only after asking);
  `Release` workflow (tag → universal macOS `.dmg`, Windows `.msi` / `.exe`, Linux `.AppImage` /
  `.deb` / `.rpm`, all unsigned, draft release with `latest.json`); CI `audit` job (`cargo deny`
  with `src-tauri/deny.toml`, `npm audit`); capabilities limited to what's used; README install
  steps (Gatekeeper, SmartScreen, Linux), updates, logs and releasing; copy fast checks clean (no
  `TODO(copy)`, banned words or dashes).
- Owner decisions taken: both plugins approved; bundle id stays `dev.hermit.app` for now; Windows
  ships unsigned; the owner generates the update key (`npx tauri signer generate`) and replaces the
  placeholder `plugins.updater.pubkey`. Until then, updates fail signature checks and nothing
  installs.
- Still the owner's: every measurement and the soak test, the test matrix, VoiceOver / NVDA
  passes, the §15 self-check score, IPC fuzzing (tests), screenshots for the README, choosing
  Hermit's own license (`deny.toml` lists what's compatible), `PROJECT.md` §13 open questions, the
  update round trip 1.0 → 1.0.1.

### Tasks

**Performance**
- [ ] Measure every metric in `PERFORMANCE.md` §1 on release builds (macOS and Windows), median
      of 5; fill the tracking table.
- [ ] Fix anything over budget, or write down why and get the owner's sign-off.
- [ ] Release profile settings from `PERFORMANCE.md` §3.
- [ ] 8-hour soak test: 10 tabs, one running `yes | head -c 10G`-style output in bursts; memory
      stays flat.

**Reliability**
- [ ] Panic hook in Rust writes to the log and shows a recoverable error instead of closing.
- [ ] `tauri-plugin-log` file log with rotation; "Copy diagnostics" in Help (versions, OS,
      detected shells, last 200 log lines; never env vars or command history).
- [ ] Fuzz the IPC commands with bad input (wrong ids, huge sizes, invalid UTF-8 paths).
- [ ] Test matrix: macOS 14 and 15+, Windows 10 22H2 and Windows 11, Ubuntu 22.04 and 24.04,
      Fedora latest; every `FEATURES.md` acceptance line on each.

**Accessibility and copy**
- [ ] Full `docs/UNVIBECODED.md` §15 self-check on every screen; score 80+.
- [ ] VoiceOver (macOS) and NVDA (Windows) pass on tabs, panels, palette, settings, dialogs.
- [ ] xterm.js screen reader mode setting on.
- [ ] All copy reviewed against `DESIGN.md` §9; no `TODO(copy)` left.

**Security review**
- [ ] Tauri capabilities and CSP rechecked; no unused permissions.
- [ ] Installer path reviewed: argv only, allow-list, names validated, command shown before running.
- [ ] Dependency audit: `cargo audit`, `npm audit`; licenses compatible (`cargo deny`).

**Distribution**
- [ ] Owner decides the real bundle id and domain, replacing `dev.hermit.app`.
- [ ] macOS: universal or arm64 + x64 `.dmg`, **unsigned and not notarized** (never Apple
      signing: `CLAUDE.md` → *Working together*). README explains right-click → Open and the
      `xattr` command for Gatekeeper.
- [ ] Windows: code signing certificate decision (owner), `.msi` and NSIS `.exe`.
- [ ] Linux: `.AppImage`, `.deb`, `.rpm`.
- [ ] `tauri-plugin-updater` with signed manifests; update check on launch, at most once a day,
      never installs without asking.
- [ ] Release workflow: tag → CI builds, signs, uploads to GitHub Releases, updates the manifest.

**Docs and launch**
- [ ] README: what Hermit is (shell manager first), screenshots in both modes, install per OS,
      license table for installable shells.
- [ ] `CHANGELOG` only if the owner wants one (`CLAUDE.md` says no by default).
- [ ] Move the remaining open questions in `PROJECT.md` §13 to decided or dropped.

### Done when
- [ ] Installers for all three OSes (macOS unsigned) install, run and update themselves from 1.0 to a test
      1.0.1.
- [ ] Every `PERFORMANCE.md` budget met or signed off.
- [ ] Every `FEATURES.md` acceptance line passes on the test matrix.
- [ ] No open crash or data-loss bug.

### Out of scope
Everything in the backlog below.

### Risks
- macOS builds are never Apple-signed, so Gatekeeper warns on first open; the README must say how
  to open it. Windows certificate: decide early in this phase.
- SmartScreen reputation takes downloads to build even when signed.

---

## Phase 11: Control API core

**Goal:** programs (scripts now, agents from phase 12) can create, drive, read and close
terminals through one native API, without the UI in the way (`ARCHITECTURE.md` §9).

**Depends on:** phase 8 (panes); started before phase 10's checks by the owner's choice.

**Status (2026-11-24):** implemented, waiting for the owner's checks. Nothing was run or tested.
Built, clippy-clean, formatted, linted and type-checked on macOS only; the Windows named pipe and
the Linux socket path are written but not compiled for those OSes (the Windows cross-check needs a
Windows C toolchain). New dependencies, approved by the owner: `interprocess` (local sockets) and
`getrandom` (the token; already in the build through Tauri). tokio was approved but isn't needed:
the server uses a thread per connection.

### Tasks
- [x] Sessions owned by Rust: a 1 MB output history per session, start without a pane, attach a
      pane later (`pty_attach` replays the history), running / exited state, the last 32 exited
      sessions kept for their exit code and output.
- [x] One launch resolver (`launch.rs`) for panes and the API: profile, shell, folder rule,
      default shell.
- [x] Control API (`control/api.rs`): `hermit.info`, `terminal.list` / `create` / `write` /
      `interrupt` / `read` / `wait` / `status` / `close` / `focus` / `rename`; structured errors
      with a stable `kind`.
- [x] Local socket server (`control/server.rs`): Unix socket `0600` in a `0700` folder, named pipe
      per user on Windows; newline JSON-RPC 2.0; `hermit.auth` with a per-launch token first;
      64 connections at most; never a network port.
- [x] Audit log `control/audit.log` (method, session, caller, outcome; never terminal text).
- [x] `HERMIT_CONTROL` and `HERMIT_SESSION_ID` in every terminal; never the token.
- [x] `hermit ctl <method> [json]` from the same binary.
- [x] Webview bridge (`features/control/useControlBridge.ts`): applies open / close / focus /
      rename and reports tabs and panes back (`control_sync`).
- [x] Pulled forward from phase 14 at the owner's request: `placement: grid`,
      `terminal.arrange`, the "Arrange panes in a grid" action; a new terminal goes next to the
      caller's own pane.
- [ ] Owner: the checks below.

### Done when
- [ ] Panes work as before: typing, resize, exit notice, restart, install tabs, splits, layouts.
- [ ] `hermit ctl create '{"command": "ls"}'` opens a tab showing `ls` output; `read` returns it as
      plain text; `wait` with `quiet` and `match` returns when expected; `close` closes the pane.
- [ ] `create` with `"placement": "right"` and a `target` splits that session's pane; `focus:
      false` leaves the active tab alone.
- [ ] A wrong or missing token is refused and logged; the socket and token are gone after quitting.
- [ ] `program` finds a CLI in `~/.local/bin` when Hermit was opened from the Dock.
- [ ] Six `create` calls with `"placement": "grid"` from one terminal give seven equal cells in
      that tab (3 × 3, last row shared); closing one re-arranges the rest.

### Out of scope
MCP (phase 12), agents (13), grid layouts and workspaces through the API (14), approvals and
per-client permissions (15). Any authenticated client may do everything in this phase.

### Risks
- The webview owns where panes are, so layout calls fail when the window can't answer; a created
  session keeps running and comes back with a `warning`.
- A pane that restarts an API session starts the default shell, not the original program.
- `hermit ctl` prints nothing on Windows release builds (GUI subsystem); phase 12 decides.

---

## Phase 12: MCP adapter

**Goal:** any MCP client discovers Hermit's tools and calls them, through `hermit mcp` (stdio),
which only translates to the control API.

**Depends on:** phase 11.

### Tasks
- [ ] `hermit mcp`: MCP over stdio (initialize, tools/list, tools/call), one tool per API method
      (`create_terminal`, `close_terminal`, `split_terminal`, `execute_command`,
      `read_terminal_output`, `get_terminal_status`, `list_terminals`, `set_working_directory`,
      `focus_terminal`), JSON schemas from the API's params.
- [ ] Setup lines for Claude Code, Codex, Gemini CLI, OpenCode, Cursor and Claude Desktop in the
      README; Windows console output for `hermit ctl` / `hermit mcp`.
- [ ] Audit entries name the MCP client.

### Done when
- [ ] Claude Code inside a Hermit terminal lists the tools and runs a command in a new pane.

### Out of scope
Launching agents (13).

---

## Phase 13: Agent providers and orchestration

**Goal:** an orchestrator agent turns a task into worker agents, each in its own terminal, and
coordinates them through Hermit.

**Depends on:** phase 12.

### Tasks
- [ ] Provider manifest (data, like `shells.json`): Claude Code, Codex CLI, Gemini CLI, OpenCode,
      custom; how each is detected, launched (args, initial prompt), and how its state is read.
      Users override executable, args and instructions in `config.toml`.
- [ ] Agent registry in Rust: id, name, role, session, task, folder, status (idle, working,
      waiting, completed, failed).
- [ ] Messages: per-agent inbox, `post` / `read` / `wait`, task state reported by the agent.
- [ ] `launch_agent`, `create_workspace` (several agents at once), cancel, retry, timeout.
- [ ] Orchestrator instructions shipped as an MCP prompt.

### Done when
- [ ] "Create six agents for these six features" from Claude Code ends with six running workers
      the orchestrator watches and collects results from.

---

## Phase 14: Agent grid

**Goal:** agents shown as equal panes, arranged automatically, with minimal status.

**Depends on:** phase 13.

### Tasks
- [x] Grid arrangement (done in phase 11): equal cells from the window's shape or `columns`.
- [ ] `arrange_terminal_grid` as an MCP tool (phase 12 exposes `terminal.arrange`); moving panes
      between cells by hand.
- [ ] Status dot and orchestrator marker in the pane: design proposal to the owner first
      (`DESIGN.md`), no dashboards or cards.
- [ ] Add and remove agents without remounting the others.
- [ ] Workspaces through the API: save, restore, list.

---

## Phase 15: Permissions and recovery

**Goal:** agents can't do more than the user allowed, and a restart doesn't lose the team.

**Depends on:** phase 13.

### Tasks
- [ ] Per-client and per-agent permissions (which methods, which folders), set in `config.toml`.
- [ ] Approval prompt (`askConfirm`) for sensitive calls: closing terminals it didn't create,
      writing to the user's own panes, launching outside allowed folders.
- [ ] Secrets: an env allow-list for agents; values never written to the audit log.
- [ ] Recovery: on start, offer to reopen the last agent workspace and relaunch each agent with its
      provider's resume flag. Real survival across quits needs `hermitd` (backlog).

---

## After 1.0 (backlog, not scheduled)

- `hermitd` background server so shells survive closing the window (`ARCHITECTURE.md` §7).
- Direct-download installs with SHA-256 checks and portable shells in the app's data dir.
- Setup helpers: prompt (Starship), fonts, OSC 7 snippets installed with consent.
- Manifest update channel (signed) so new shells don't need an app release.
- Broadcast input to several panes.
- Theme gallery and theme import from other terminals (iTerm2, Windows Terminal, Alacritty).
- Plugins (Lua or WASM), only if still wanted.

## Open questions (from `PROJECT.md` §13)

- Who is the target user: beginners or power users? It changes onboarding copy and the default
  shell list. Needed before phase 7's UI copy.
- Learning project or product? It decides whether phase 10 pays for a Windows certificate (Apple
  signing is ruled out).
- Bundle a fallback shell? Decided "no" for now; revisit after phase 7.
