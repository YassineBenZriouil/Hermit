# PROJECT: Hermit

**Hermit** is a cross-platform terminal emulator + shell manager.

> Generated: 2026-10-26
> Source: Exported from a Claude conversation (brainstorming, scoping, and a "council" review)
> Status: **Idea / planning stage. No code written yet.**

---

## 1. One-Line Pitch

Hermit: one app that gives you a beautiful, customizable terminal, every shell in one place, and one-click install and switching between shells, on Windows, macOS, and Linux.

---

## 2. Mission

Build an OS-level, cross-platform tool that acts as a **terminal emulator, shell manager, shell installer, and command executor** in a single app.

The user should feel that **this app is the only thing they need**:

- They see all available shells (CMD, PowerShell, bash, zsh, fish, etc.) in one place.
- They choose one and switch between them freely, including across tabs/sessions.
- They can **install other shells from inside the app**.
- They do not need to open any other terminal or install a separate terminal app first.
- The design is modern, visually appealing, and highly customizable.

"Done" for v1 means: a working, themeable terminal window on at least one OS that runs a real shell through a PTY, then verified on a second OS. Later versions add shell detection, switching, and installation.

---

## 3. How the Idea Evolved (Conversation History)

1. **Started with:** "I need a project idea that is OS-level and cross-platform."
2. **Seven ideas were proposed:**
   1. Cross-platform process/resource monitor (htop + Task Manager)
   2. File system watcher and sync tool (inotify / FSEvents / ReadDirectoryChangesW)
   3. Clipboard manager / history daemon
   4. Mini container or sandbox runner (namespaces/cgroups, sandbox-exec, Job Objects/AppContainers)
   5. Cross-platform package or dotfile manager
   6. Cross-platform virtual filesystem (FUSE / macFUSE / WinFsp)
   7. Terminal multiplexer or lightweight shell
3. **User picked #7**, which was expanded into two options:
   - **Option A: Lightweight shell** (a mini bash/zsh/PowerShell)
   - **Option B: Terminal multiplexer** (a mini tmux with PTYs, panes, detach/reattach)
4. **User asked what PowerShell, CMD, zsh, and the others are** (see Section 4 for the explainer).
5. **User proposed:** their own cross-platform shell that is visually appealing, customizable, and integrates all other shells.
6. **Clarified the meaning of "integrating shells"** into three interpretations (see Section 5).
7. **User clarified the final vision:** a *Shell Emulator + Manager + Command Executor* with cool design, where users never need another shell/terminal installed, can see and switch between all shells, and can install more shells from inside the app. A "power tool of some sort."
8. **A council review** (five advisory perspectives plus peer review) produced the recommendation in Section 11.

---

## 4. Background: Shells and Terminals (Reference)

A **shell** is a program that reads commands, interprets them, and runs them.

| Shell | OS | Passes between commands | Notes |
|---|---|---|---|
| **CMD** (`cmd.exe`) | Windows | Text | Legacy shell descended from MS-DOS; simple, limited; `.bat` scripts |
| **PowerShell** | Windows (+ macOS/Linux as PowerShell 7 / `pwsh`) | **Objects** | Modern, powerful; `Verb-Noun` commands like `Get-ChildItem` |
| **sh** (Bourne shell) | Unix | Text | Original Unix shell; scripts start with `#!/bin/sh` |
| **bash** | Linux (+ old macOS) | Text | Long-time Linux default; history, completion, arrays |
| **zsh** | macOS default since 2019 (+ Linux) | Text | bash-like with better completion/theming (Oh My Zsh) |
| **fish** | Any | Text | Friendly, autosuggestions and highlighting by default; NOT bash-compatible |
| **Others** | | | `dash` (tiny, fast `sh` on Debian/Ubuntu), `ksh`, `tcsh`, `nushell` (structured data) |

**Shell vs. terminal (important distinction):**

- **Terminal (emulator):** the *window* that draws text and accepts keystrokes (Windows Terminal, Terminal.app, iTerm2, GNOME Terminal, Alacritty, Warp).
- **Shell:** the *program running inside* the terminal that interprets commands.
- Any shell can run in any terminal.

**This project is primarily a terminal emulator + shell manager, not a new shell language.**

---

## 5. Three Interpretations of "Integrating Other Shells"

| # | Meaning | Difficulty | Verdict |
|---|---|---|---|
| 1 | **Host them:** the app runs bash/zsh/PowerShell/CMD/fish inside tabs or panes over a PTY (ConPTY on Windows). Shells are not reimplemented. | Easy to medium | **Chosen direction** |
| 2 | **Run their scripts:** detect `.sh`/`.ps1`/`.bat` and dispatch to the matching interpreter (translation between languages is nearly impossible, since PowerShell objects don't map to bash text) | Hard | Maybe later, via dispatch only |
| 3 | **Be a universal shell language:** your own syntax replacing all others (like nushell, Oils) | Very hard | Avoid |

The user's final description matches **#1 plus a shell manager/installer**.

---

## 6. Product Description and Feature Set

### 6.1 Terminal emulator (core)
- Renders text, colors, fonts; handles keyboard, mouse, copy/paste, and resize.
- Each tab or pane runs a shell through a PTY (`forkpty`/`openpty` on Unix, **ConPTY** on Windows 10+).

### 6.2 Shell registry and detector
- On first launch, scan the system for installed shells: `bash`, `zsh`, `fish`, `pwsh`, `cmd`, `nu`, WSL distros.
- List them with versions.
- Choose a default per tab, per profile, or per project folder.

### 6.3 Shell installer and manager (the differentiator)
Installs shells through the platform's package manager or direct download:

| OS | Install via |
|---|---|
| Windows | `winget`, or direct download of portable builds |
| macOS | `brew`, or direct download |
| Linux | `apt`, `dnf`, `pacman` (distro detection) |

- Keep a **manifest** (JSON/TOML) of known shells with download URLs, checksums, and install steps so new shells can be added without code changes.

### 6.4 Session manager
- Multiple tabs and split panes, each with its own shell.
- Saved layouts and restorable sessions.
- Optional background server process that owns PTYs (like tmux) so sessions survive closing the window.

### 6.5 Command executor
- Run a saved command or snippet in any chosen shell (for example, "run this in bash, that in PowerShell").
- Command palette (`Ctrl+Shift+P`) and a snippet library.

### 6.6 Design and customization
- Themes (TOML or JSON, shareable), fonts and ligatures, transparency/blur.
- Customizable prompt/status bar, keybindings.
- Optional plugins later (Lua or WASM).

### 6.7 The "no other shell needed" requirement
- **Windows:** `cmd.exe` and Windows PowerShell 5.1 always exist, so nothing to bundle. Offer to install PowerShell 7, Git Bash, and others.
- **macOS/Linux:** `/bin/sh` and usually bash or zsh exist and serve as a fallback. Optionally bundle a small portable shell (static `bash`, `fish`, or `busybox`) as a guaranteed fallback.
- **Licensing:** check each shell's license before redistributing (bash/GPL, fish/GPL, zsh/MIT-like). Downloading at install time is simpler legally than shipping binaries.
- Recommended framing: "works out of the box," not a hard promise that no other shell ever exists on the machine.

---

## 7. Architecture

```
┌─────────────────────────────────────────┐
│  UI (themes, tabs, panes, palette)      │
├─────────────────────────────────────────┤
│  Session manager  │  Shell manager      │
│  (tabs, layouts)  │  (detect/install)   │
├─────────────────────────────────────────┤
│  Terminal engine (VT parser + renderer) │
├─────────────────────────────────────────┤
│  PTY layer: forkpty (Unix) / ConPTY     │
├─────────────────────────────────────────┤
│  Platform adapters (Win / macOS / Linux)│
└─────────────────────────────────────────┘
```

Layering principle: each layer should work on its own so the project is useful even if development stops partway.

---

## 8. Tech Stack

**Status: recommended, not yet confirmed by the user.** The user has not stated their language, UI preference, or development OS.

- **Language:** Rust core (strongest option for cross-platform OS work). Go (`creack/pty` + ConPTY bindings) and C++ were also mentioned as possibilities.
- **PTY:** `portable-pty` (cross-platform PTYs, includes ConPTY).
- **Terminal emulation:** reuse a proven engine: `alacritty_terminal`, `vte` (escape-sequence parser), or `xterm.js`. Do **not** write the escape-sequence engine from scratch.
- **Terminal control (if TUI):** `crossterm`; `ratatui` for a terminal-based UI.
- **UI options:**
  - **Tauri + `xterm.js`:** fastest path to a beautiful, themeable result, cross-platform (recommended for v1)
  - Native GPU renderer (`wgpu`/`egui`): faster and more "OS-level," but months more work
  - Electron: easier visuals, heavier
- **Config/themes:** TOML; shell catalog as JSON manifest.
- **CLI parsing (if needed):** `clap`.
- **Windows OS-level crates (for a deeper layer):** `windows-sys`; Unix: `nix`.

---

## 9. Build Order / Milestones

1. **Weeks 1-2: Spike.** Open a window, spawn one default shell in a PTY, show its output, accept keystrokes. Works on all 3 OSes eventually (start with one).
2. **Next:** tabs, resize handling, copy/paste, and a theme file (TOML).
3. **Next:** shell detector, with a dropdown/picker to choose which shell opens in a new tab.
4. **Next:** shell installer (start with one OS and one shell, then widen the manifest).
5. **Next:** splits, saved sessions, command palette, snippets.
6. **Later:** background server for persistent sessions, plugins, theme gallery.

---

## 10. Risks and Things to Watch

- **Terminal emulation quality** is where polish is won or lost. Reuse a proven engine.
- **Installing software** requires admin/sudo prompts, so privilege elevation must be handled safely on each OS.
- **Security:** an installer that downloads and runs things must verify checksums/signatures; users will trust it with their system.
- **Installing a shell does not make it the system default/login shell.** Changing the system default is a separate, risky operation, so keep the shell choice *inside the app*.
- **Distribution cost:** macOS needs code signing and notarization; unsigned Windows apps trigger SmartScreen warnings.
- **Licensing** when bundling shells (see 6.7).
- **Scope creep:** the project is already large. Ship the MVP before the installer and plugins.
- **Saturated market:** terminal emulators are crowded. Existing tools: Windows Terminal (emulator), Warp (modern UX), Wave Terminal (workspace-style), WezTerm (customizable). The differentiator is the **built-in shell manager and installer**, so the design and the name should lean on it.

---

## 11. Council Review (Summary of Verdict)

A five-perspective review (Contrarian, First Principles Thinker, Expansionist, Outsider, Executor) plus peer review concluded:

**Where the council agreed**
- Hosting shells beats writing a new one; scope is a terminal emulator plus shell manager.
- Reuse an existing terminal engine.
- The shell manager/installer is the differentiator (design and themes make it appealing, but are not the moat).
- The first version must be tiny: a window, a PTY, and one shell on a single OS.

**Where the council clashed**
- *Installer: liability or moat?* The Contrarian: security/support burden and duplicates `winget`/`brew`/`apt`. The Expansionist: it is the whole product and could grow into one-click dev environments (shell, prompt, fonts, tools).
- *UI stack:* Tauri + `xterm.js` (fast, beautiful, heavier) vs. native GPU renderer (better feel, more learning, months more work). Depends on whether the goal is learning or shipping.
- *"No other shell needed":* treat as "works out of the box" with an OS-shell fallback vs. bundling a shell for a truly self-contained experience.

**Blind spots caught**
- **Who is the user?** Beginners don't know what a shell is; power users already have setups. "The only thing you'll ever need" fits neither unless one is chosen.
- The real pain is often **setup** (PATH, dotfiles, fonts, prompts, WSL), not shells themselves. A manager that fixes setup may be more valuable than one that only installs binaries.
- Installing a shell does not change the system default shell.
- Distribution (signing/notarization/SmartScreen) is a real cost.
- The market is saturated, so a sharp one-line pitch matters.

**Recommendation**
1. **v1 (emulator):** tabs, TOML themes, PTY-backed shell. Stack: **Rust + Tauri + `xterm.js` + `portable-pty`**.
2. **v2 (manager):** auto-detect installed shells (including WSL distros), pick one per tab/profile.
3. **v3 (installer):** a *thin wrapper* over `winget`/`brew`/`apt`/`dnf`, driven by a JSON manifest with checksums. Do not reimplement package management.
4. **Later:** saved sessions, command palette, snippets, plugins.
- Treat "no other shell needed" as "works out of the box": use the OS built-in shell as a fallback; skip bundling at first.
- Decide early whether this is a **learning/portfolio** project (consider the native, harder route) or a **product for a specific audience** (start with Tauri).

**The one thing to do first**
Build a spike: a Tauri window with `xterm.js` connected to `portable-pty`, running the OS's default shell. Get typing, colors, and resize working on your own OS, then try it on a second OS.

---

## 12. Decisions Made So Far

**Confirmed by the user**
- Project type: OS-level, cross-platform.
- It is a terminal emulator + shell manager + command executor, not a new shell language.
- Must be visually appealing and customizable.
- Users should be able to see all shells, choose one, and switch between them.
- Users should be able to install other shells from inside the app.
- Users should not need any other shell/terminal installed to use it.

**Recommended but NOT yet confirmed**
- Language/stack (Rust + Tauri + `xterm.js` + `portable-pty`).
- Staged build order (Section 9).
- Installer as a thin wrapper over existing package managers.
- OS shell as the fallback instead of bundling a shell.

---

## 13. Open Questions

1. **Language and UI approach:** Rust with Tauri, native GPU rendering, Go, C++, or Electron?
2. **Which OS does the developer use?** (Determines where the first spike runs.)
3. **Goal:** learning/portfolio project, or a product for a specific audience? If a product, who is the target user (beginners or power users)?
4. ~~Project name~~ **Decided: Hermit.** The pitch should still lean on the shell manager/installer as the differentiator.
5. **Bundle a fallback shell, or rely on the OS's built-in shell?**
6. **Persistent sessions** (background server): needed for v1 or later?
7. **Plugin system** (Lua or WASM): wanted at all, and when?

---

## 14. Suggested Starter Commands (Not Yet Run)

These are illustrative for the recommended spike; adjust once the stack is confirmed.

```bash
# Prerequisites: Rust toolchain (rustup), Node.js, and Tauri's platform prerequisites
cargo install create-tauri-app
cargo create-tauri-app   # choose a vanilla/TypeScript frontend

# Core crates to add to the Rust backend
cargo add portable-pty
# Frontend: add xterm.js
npm install @xterm/xterm @xterm/addon-fit
```

---

## 15. Next Steps (for a coding agent or the developer)

1. Confirm the stack and development OS (Section 13, questions 1-2).
2. Scaffold the Tauri project.
3. Implement the spike: open a PTY with `portable-pty` running the OS default shell, stream its output to `xterm.js`, send keystrokes back, and handle resize events.
4. Verify on a second OS (especially ConPTY behavior on Windows).
5. Add tabs and a TOML theme file.
6. Add shell detection and a per-tab shell picker.
7. Design the shell manifest format (JSON: name, platforms, install method, URL, checksum, post-install steps) before writing the installer.
