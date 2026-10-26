# FEATURES.md

What Hermit does and how each feature should behave. Each feature names its phase
(`PHASES.md`). Acceptance lines are written to be checked by hand or by a test.

---

## 1. Terminal (phases 2 to 4)

Runs a real shell in a PTY and draws it with xterm.js.

- Opens with the default shell (`$SHELL` on macOS / Linux, PowerShell 7 if installed else
  Windows PowerShell on Windows) in the home folder.
- Full color (256 and truecolor), bold / italic / underline, Unicode 11 widths, mouse reporting
  (works in `vim`, `htop`, `tmux`).
- Resize follows the window: `tput cols` matches the visible width after a resize.
- Copy on selection is off; `⌘C` / `Ctrl+Shift+C` copies, `⌘V` / `Ctrl+Shift+V` pastes.
  Bracketed paste is on. Pasting more than one line asks first (setting, on by default).
- Scrollback: 10,000 lines by default (setting). Find in scrollback with `⌘F` / `Ctrl+Shift+F`.
- URLs are clickable with `⌘` / `Ctrl` held.
- When the shell exits, the pane shows the exit code with "Restart" and "Close tab".

**Acceptance:** `vim`, `htop`, `less`, `git log`, and `ls --color` render correctly; `Ctrl+C`
interrupts `sleep 100`; resizing during `htop` redraws without garbage.

## 2. Tabs (phase 4)

- `⌘T` / `Ctrl+Shift+T` opens a tab with the default shell; `⌘W` / `Ctrl+Shift+W` closes it.
  `⌃Tab` / `⌃⇧Tab` cycle, `⌘1`…`⌘9` (`Alt+1`…`Alt+9` on Windows and Linux) jump. Tabs are
  reorderable by drag and by `⌘⇧[` / `⌘⇧]` (`Ctrl+Shift+PgUp` / `PgDn`). Arrow keys move between
  tabs when the tab list has focus. Closing the last tab closes the window.
- On Windows, closing a tab never asks yet (no foreground-process lookup there; macOS and Linux
  ask).
- Each tab shows its shell name and the current folder (from OSC 7 when the shell reports it,
  else the shell name only; snippets in `docs/SHELL_INTEGRATION.md`). A title set by a program
  (OSC 0 / 2) replaces the folder.
- Closing a tab with a running child process (other than the shell) asks first and names it:
  "Close tab? `npm run dev` is still running."

## 3. Themes and settings (phase 5)

- Chrome follows the OS light / dark setting; Settings has System / Light / Dark.
- Terminal theme picked from `themes/*.toml`; edits to the file apply live.
- Font family, size, line height, ligatures, cursor style (block / bar / underline, blink on or
  off), scrollback, and terminal background opacity (off by default).
- Settings UI and `config.toml` are the same data; editing either updates the other.

## 4. Shell detection and picker (phase 6)

- Shells panel (`⌘⇧S` / `Ctrl+Shift+S`, or "Shells" in the status bar) lists every detected
  shell: name, version, path, where it was found, and whether it's the system or Hermit default.
- New-tab dropdown (`▾` next to `+`) and the `⌘⇧T` picker (`Ctrl+Shift+Space` on Windows and
  Linux, where `Ctrl+Shift+T` is New tab) open a tab in any detected shell: type to filter,
  arrow keys, Enter.
- Each tab remembers its shell; "Restart shell" runs the same one. The status bar shows its
  version.
- `terminal.default_shell` (a shell id or an absolute path; also in Settings) picks the shell new
  tabs open. When it's missing, the system's default opens and the pane says so.
- "Set as Hermit default" changes only Hermit's setting, never the system login shell. The UI
  says so.
- Windows: WSL distros appear as shells (`Ubuntu (WSL)`), launched with `wsl.exe -d <name>`.
- "Rescan" reruns detection.

**Acceptance:** on a Mac with zsh, bash and Homebrew fish, all three appear with versions in
under 1 s; removing fish and rescanning removes it.

## 5. Shell installer (phase 7)

- The Shells panel's "Available" list shows manifest shells not found on this machine, with the
  method ("via Homebrew").
- "Install fish" shows the exact command first ("Hermit will run `brew install fish`"), then runs
  it in a new pane on confirmation.
- Needs `sudo`: say so before running. The password prompt appears in the pane.
- Success: the shell appears in the detected list and "Open fish in a new tab" is offered.
- Failure: exit code, last lines of output, "Retry", "Copy log". Nothing is half-registered.
- Missing package manager: names it and links to its install page.

**Acceptance:** fresh macOS with Homebrew: install fish from the app and open it in a tab without
touching another terminal.

## 6. Split panes and profiles (phase 8)

- Split right `⌘D`, split down `⌘⇧D`; each pane can run a different shell. Focus moves with
  `⌘⌥←↑→↓`; panes resize by dragging the divider.
- Profiles (shell + args + folder + env + theme) from settings; folder rules pick a profile
  automatically.

## 7. Command palette and snippets (phase 9)

- `⌘⇧P` / `Ctrl+Shift+P`: fuzzy search over every action (new tab in X, split, theme, settings)
  and saved snippets.
- A snippet is a command plus a target shell. Running it pastes into the focused pane if that
  shell matches, else opens a tab in the target shell and runs it there.
- Snippets are stored in `config.toml` and never run automatically.

## 8. Saved sessions (phase 9, background server after 1.0)

- "Save layout" stores tabs, splits, shells and folders. Restoring reopens them as new shells
  (not the old processes).
- Later: `hermitd` keeps shells alive after the window closes (`ARCHITECTURE.md` §7).

## 9. Out of scope

- A new shell language or translating scripts between shells.
- Changing the system default / login shell.
- Reimplementing package management.
- Bundling a fallback shell (the OS shell is the fallback; revisit after phase 7).
- SSH client, AI command suggestions, cloud sync.
