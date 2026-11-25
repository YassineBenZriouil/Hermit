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
  method ("via Homebrew") and the license. When the package manager is missing, the row says so.
- "Install fish" opens a dialog with the exact command ("Hermit will run this in a new tab…"),
  whether admin rights are needed (sudo asks for the password in the tab; Hermit never sees it)
  and the license, with "Install fish" and "Cancel".
- The install runs in a new tab (panes come in phase 8), with a step label above the live output
  ("Installing fish with Homebrew").
- Success: once detection finds the shell, a toast "fish 3.7.1 is installed." with "Open fish in
  a new tab", and the same button in the tab. If the manager exits 0 but the shell isn't found,
  the tab says so and lists the places Hermit looked, with "Rescan".
- Failure (or `Ctrl+C`): exit code, the last 20 lines of output, "Retry", "Copy log", "Close tab".
  Nothing is registered: only detection adds a shell.
- Missing package manager: the dialog names it and opens its official install page instead.
  Hermit doesn't install package managers.

**Acceptance:** fresh macOS with Homebrew: install fish from the app and open it in a tab without
touching another terminal.

## 6. Split panes and profiles (phase 8)

- Split right `⌘D` / `Ctrl+Shift+D`, split down `⌘⇧D` / `Ctrl+Shift+Alt+D`: the new pane runs the
  same shell (or profile) in the same folder. In the shell picker, `⌘` / `Ctrl` + Enter or click
  is "Split with…": the new pane runs the picked shell or profile instead.
- Focus moves with `⌘⌥←↑→↓` (Windows / Linux: `Alt+←↑→↓`); the focused pane gets a 1px outline
  only when several show. Zoom a pane with `⌘⇧↩` / `Ctrl+Shift+Enter`.
- `⌘W` / `Ctrl+Shift+W` closes the focused pane (its sibling takes the space); the tab's last pane
  closes the tab. The tab's close button closes every pane, asking first if programs run.
- Dividers drag, or take focus and move with the arrow keys (`Home` / `End` for the limits);
  they're `role="separator"` with their position as a value.
- Past 8 panes in the window, newer panes draw with xterm's DOM renderer.
- Profiles (shell, arguments, start folder, env, theme, icon) are added, edited and deleted in
  Settings → Profiles, or in `config.toml`. The picker lists them above plain shells. A pane
  running a profile uses its theme.
- Folder rules (`[[folder_rules]]` in `config.toml`): a new tab opened in a matching folder
  uses the rule's profile. Order: explicit pick, then folder rule, then the default shell.

## 7. Command palette and snippets (phase 9)

- `⌘⇧P` / `Ctrl+Shift+P`: fuzzy search over every action in the action table, plus one item per
  shell and profile (new tab, split right with), theme, installable shell, snippet, saved layout
  and open tab. Recently used items come first while the search is empty; "No commands match
  `xyz`" otherwise. Esc closes and returns focus to the terminal.
- A snippet is a command plus a target shell (`any` or a shell id) and an optional start folder.
  Running it pastes into the focused pane (bracketed paste; Enter only with `run = true`) if that
  pane runs the shell, else opens a tab in the target shell and runs it there.
- Snippets are stored in `config.toml` (`[[snippets]]`), managed in Settings → Snippets, and never
  run automatically.
- Settings → Keyboard shortcuts lists every action: Change records the next key press (it needs
  ⌘, ⌃, ⌥, Ctrl or Alt, or a function key), Reset goes back to the default. A shortcut already in
  use names the other action, which loses it if you keep the new one. Changes go to `[keybindings]`.

## 8. Saved layouts (phase 9, background server after 1.0)

- "Save layout" (palette, or the action) stores tabs, split trees, shells or profiles, folders and
  titles in `layouts/<name>.toml` next to `config.toml`. "Open layout" reopens them as new tabs
  with new shells (not the old processes). Shells, profiles or folders missing on this machine
  open with defaults and are listed in a dialog, never skipped silently.
- "Reopen the last layout" (Settings → Terminal, off by default) keeps `layouts/Last session.toml`
  in step with the open tabs and opens it at the next start instead of a fresh tab.
- Later: `hermitd` keeps shells alive after the window closes (`ARCHITECTURE.md` §7).

## 9. Out of scope

- A new shell language or translating scripts between shells.
- Changing the system default / login shell.
- Reimplementing package management.
- Bundling a fallback shell (the OS shell is the fallback; revisit after phase 7).
- SSH client, AI command suggestions, cloud sync. (Hermit runs AI agents in terminals and lets
  them drive it through the control API, `ARCHITECTURE.md` §9; it doesn't write commands itself.)

## 10. Control API (phase 11, agents from phase 12)

- Programs drive Hermit through a local socket only this user can reach (a named pipe per user
  on Windows), never a network port: create terminals in a new tab or beside / below a pane, type
  into them, read their output as plain text, wait for output, quiet or a pattern, check whether
  they're running and their exit code, focus, rename and close them.
- Every terminal gets `HERMIT_CONTROL` (the socket) and `HERMIT_SESSION_ID`, so a program inside
  one can find Hermit. The token is in `control/token` next to the socket, private to the user,
  new every launch, never in the environment.
- `hermit ctl <method> [json]` calls it from a terminal (`hermit ctl list`).
- `"placement": "grid"` puts a terminal in the caller's own tab and keeps that tab a grid of
  equal cells (2×2, 3×2, 3×3… picked from the window's shape, or `columns`), re-arranged as
  terminals are added or closed; dividers still drag. "Arrange panes in a grid" in the palette
  does the same for any tab; splitting by hand ends the grid.
- Terminals the API opens don't take focus unless asked. Closing the last one through the API
  opens a fresh tab instead of quitting.
- Each call is written to `control/audit.log` (method, session, caller, outcome), never what was
  typed or read.
- Until phase 15, any program that can read the token can do everything here.
