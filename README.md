<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.png" />
  <img src="docs/brand/lockup-light.png" alt="Hermit, a pixel-art hermit crab next to the word Hermit" width="420" />
</picture>

**Every shell on your machine, in one terminal.**

Hermit finds the shells you have, opens any of them side by side, and installs the ones you
don't, through your own package manager. macOS, Windows and Linux.

**[Website](https://ybz-hermit.vercel.app)**

<p>
  <a href="https://github.com/YassineBenZriouil/Hermit/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/YassineBenZriouil/Hermit/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/YassineBenZriouil/Hermit/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/YassineBenZriouil/Hermit?include_prereleases&label=release" /></a>
  <img alt="Platforms: macOS, Windows, Linux" src="https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-informational" />
  <img alt="Built with Tauri 2 and Rust" src="https://img.shields.io/badge/built%20with-Tauri%202%20%2B%20Rust-orange" />
</p>

<p>
  <a href="#highlights">Highlights</a> ·
  <a href="#see-it-in-action">See it in action</a> ·
  <a href="#gallery">Gallery</a> ·
  <a href="#install">Install</a> ·
  <a href="#a-quick-tour">Tour</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#shells-hermit-knows">Shells</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="#how-its-built">Architecture</a>
</p>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/hero-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/media/hero-light.png" />
  <img src="docs/media/hero-dark.png" alt="Hermit with three tabs. The first tab is split: zsh with a git log and git status on the left, bash 5.3 and Nushell stacked on the right. The status bar shows zsh 5.9." width="100%" />
</picture>

<sub>zsh, bash and Nushell in one tab. The picture follows GitHub's light or dark mode.</sub>

</div>

<br />

Most terminals assume you live in one shell. Hermit treats the shell as the product: it lists
every shell on the machine, tells you which version you have and where it came from, and puts any
of them a keystroke away.

## Highlights

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Finds every shell</h3>
      <code>/etc/shells</code>, <code>PATH</code>, Homebrew, Nix, Scoop, winget and WSL distros, with versions, deduplicated by real path. Two copies of bash show up as two shells, each with its own version.
    </td>
    <td width="50%" valign="top">
      <h3>Installs the missing ones</h3>
      Through Homebrew, winget, apt, dnf, pacman or zypper. You see the exact command first, and it runs in a visible tab, so <code>sudo</code> and UAC prompts happen where they always do.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Splits and profiles</h3>
      Panes side by side, each with its own shell. Profiles bundle a shell with arguments, a start folder, environment, theme and icon; folder rules pick one for you.
    </td>
    <td valign="top">
      <h3>Command palette</h3>
      <kbd>⌘⇧P</kbd> / <kbd>Ctrl+Shift+P</kbd>: every action, shell, profile, theme, snippet and saved layout, fuzzy-searched. <code>spl nu</code> finds "Split right with Nushell".
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Snippets and layouts</h3>
      Saved commands that run in the right shell, and saved tab and pane layouts that reopen with new shells in the same folders.
    </td>
    <td valign="top">
      <h3>Plain-text config</h3>
      One commented <code>config.toml</code>. The Settings screen edits that same file and keeps your comments; edits from your editor apply live.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Fast by design</h3>
      Rust owns the terminals. Output streams as raw bytes in 8 ms batches with backpressure, and xterm.js draws with WebGL.
    </td>
    <td valign="top">
      <h3>Scriptable</h3>
      <code>hermit ctl</code> and a local socket let scripts and agents open terminals, type into them and read their output. <a href="#drive-it-from-a-script">More below.</a>
    </td>
  </tr>
</table>

## See it in action

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/media/open-and-split.gif" alt="Opening the shell picker, typing nu and pressing Enter to open Nushell in a new tab, running a command, then Command-clicking the Lab profile to split the pane with bash 5.3" width="100%" />
      <br /><b>Open and split.</b> Pick a shell from the list next to <kbd>+</kbd>. Hold <kbd>⌘</kbd> / <kbd>Ctrl</kbd> while picking to split the current pane with it.
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/media/command-palette.gif" alt="The command palette: typing spl nu finds Split right with Nushell, which opens Nushell next to zsh; then typing snip git runs the Git status snippet in the Nushell pane" width="100%" />
      <br /><b>Command palette.</b> Fuzzy search over actions, shells, profiles, themes and snippets.
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/media/install-shell.gif" alt="Installing fish from the Shells panel: the dialog shows /opt/homebrew/bin/brew install fish and the GPL-2.0 license, Homebrew runs in a new tab, a toast says fish 4.2.1 is installed, and fish opens in a new tab" width="100%" />
      <br /><b>Install a shell.</b> The exact command first, then a normal tab you can watch. The shell counts as installed only once detection finds it.
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/media/theme.gif" alt="Settings: switching Light or dark from Dark to Light turns the whole window light, then the palette picks the Hermit Graphite terminal theme" width="100%" />
      <br /><b>Light, dark and themes.</b> Settings writes to <code>config.toml</code> and applies right away.
    </td>
  </tr>
</table>

## Gallery

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/media/shells-panel.png" alt="The Shells panel: bash 5.3.3 and Nushell 0.108.0 from Homebrew, then an Available list with fish (GPL-2.0), PowerShell (MIT), Elvish and xonsh (BSD-2-Clause), each via Homebrew with an Install button" width="100%" /><br /><sub>Shells panel, with what you can install and its license</sub></td>
    <td width="50%" align="center"><img src="docs/media/install-dialog.png" alt="The Install fish dialog: the command /opt/homebrew/bin/brew install fish, no admin rights needed, license GPL-2.0, with Cancel and Install fish buttons" width="100%" /><br /><sub>The exact command, before anything runs</sub></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/media/shell-picker.png" alt="The Open a shell dropdown: the Hermit and Lab profiles with their icons, then zsh 5.9, bash 3.2.57, sh, dash, ksh, tcsh, bash 5.3.3 from Homebrew and Nushell, each with its version and path" width="100%" /><br /><sub>Shell picker: profiles first, then every shell with its version and path</sub></td>
    <td width="50%" align="center"><img src="docs/media/command-palette.png" alt="The command palette, empty, listing New tab, Open a shell in a new tab, Close pane, Split right, Split down and the pane focus actions with their shortcuts" width="100%" /><br /><sub>Command palette</sub></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/media/split-panes.png" alt="One tab split into four panes: zsh 5.9 with git status, bash 5.3 with uname and node versions, ksh 93u+ with cargo's version, and Nushell listing the largest files in docs as a table" width="100%" /><br /><sub>Four shells in one tab</sub></td>
    <td width="50%" align="center"><img src="docs/media/settings.png" alt="The Settings screen, Appearance section: Light or dark, Terminal theme, Font IBM Plex Mono, Font size 14, Line height 1.2, Ligatures, Background opacity 100%" width="100%" /><br /><sub>Settings, which edits <code>config.toml</code> in place</sub></td>
  </tr>
</table>

## Install

Download the installer for your OS. These links always point at the
[latest release](https://github.com/YassineBenZriouil/Hermit/releases/latest).

| OS                    | Download                                                                                                                                                                                                                                                                         | Notes                                 |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| macOS 14+             | [Hermit-mac-Universal.dmg](https://github.com/YassineBenZriouil/Hermit/releases/latest/download/Hermit-mac-Universal.dmg)                                                                                                                                                        | One build for Apple silicon and Intel |
| Windows 10 22H2+ / 11 | [Hermit-Windows-Setup.exe](https://github.com/YassineBenZriouil/Hermit/releases/latest/download/Hermit-Windows-Setup.exe) or [Hermit-Windows.msi](https://github.com/YassineBenZriouil/Hermit/releases/latest/download/Hermit-Windows.msi)                                       | Needs Windows 10 1809+ for ConPTY     |
| Linux                 | [Hermit-Linux.AppImage](https://github.com/YassineBenZriouil/Hermit/releases/latest/download/Hermit-Linux.AppImage), [.deb](https://github.com/YassineBenZriouil/Hermit/releases/latest/download/Hermit-Linux.deb), [.rpm](https://github.com/YassineBenZriouil/Hermit/releases/latest/download/Hermit-Linux.rpm) | Built on Ubuntu 22.04                 |

Hermit's builds aren't signed by Apple or Microsoft, so each OS asks once before opening it.

<details>
<summary><b>macOS: opening Hermit the first time</b></summary>

Drag Hermit to Applications, then:

- Right-click (or Control-click) Hermit in Applications and choose **Open**, then **Open** again.
- On macOS 15 and later, if there's no Open button: try to open Hermit, then go to System Settings
  → Privacy & Security and click **Open Anyway** next to the message about Hermit.
- Or, in a terminal: `xattr -dr com.apple.quarantine /Applications/Hermit.app`

</details>

<details>
<summary><b>Windows: SmartScreen</b></summary>

If SmartScreen says "Windows protected your PC", click **More info**, then **Run anyway**.

</details>

<details>
<summary><b>Linux packages</b></summary>

- AppImage: `chmod +x Hermit-Linux.AppImage` and run it.
- Debian, Ubuntu: `sudo apt install ./Hermit-Linux.deb`
- Fedora, openSUSE: `sudo dnf install ./Hermit-Linux.rpm` (or `sudo zypper install`)

</details>

Or get it from the **[website](https://ybz-hermit.vercel.app)**.

## A quick tour

- **Open a shell:** <kbd>+</kbd> opens your default shell; the arrow next to it (or
  <kbd>⌘⇧T</kbd> / <kbd>Ctrl+Shift+Space</kbd>) lists every shell and profile. Hold
  <kbd>⌘</kbd> / <kbd>Ctrl</kbd> while picking to split the current pane with it instead.
- **See what you have:** the Shells panel (<kbd>⌘⇧S</kbd> / <kbd>Ctrl+Shift+S</kbd>, or "Shells"
  in the status bar) lists every detected shell with its version and path, and an **Available**
  section of shells you can install, with their license.
- **Install a shell:** pick one under Available. Hermit shows the exact command
  (`brew install fish`, `sudo apt install fish`…), runs it in a new tab, then checks the shell is
  really there before offering to open it.
- **Work in panes:** split, move between panes, zoom one, and drag or arrow-key the dividers.
- **Save your setup:** "Save layout" in the palette stores tabs, panes, shells and folders;
  "Open layout" brings them back with fresh shells.
- **Folder names on tabs:** tabs show the current folder when the shell reports it (OSC 7).
  [`docs/SHELL_INTEGRATION.md`](docs/SHELL_INTEGRATION.md) has a snippet for each shell; Hermit
  never edits your dotfiles.

### Keyboard shortcuts

Every shortcut can be changed in Settings → Keyboard shortcuts.

| Action                               | macOS                              | Windows / Linux                                       |
| ------------------------------------ | ---------------------------------- | ----------------------------------------------------- |
| Command palette                      | <kbd>⌘⇧P</kbd>                     | <kbd>Ctrl+Shift+P</kbd>                               |
| New tab                              | <kbd>⌘T</kbd>                      | <kbd>Ctrl+Shift+T</kbd>                               |
| Open a shell in a new tab            | <kbd>⌘⇧T</kbd>                     | <kbd>Ctrl+Shift+Space</kbd>                           |
| Split right / down                   | <kbd>⌘D</kbd> / <kbd>⌘⇧D</kbd>     | <kbd>Ctrl+Shift+D</kbd> / <kbd>Ctrl+Shift+Alt+D</kbd> |
| Move between panes                   | <kbd>⌘⌥</kbd> + arrows             | <kbd>Alt</kbd> + arrows                               |
| Zoom a pane                          | <kbd>⌘⇧↩</kbd>                     | <kbd>Ctrl+Shift+Enter</kbd>                           |
| Close pane (tab, with its last pane) | <kbd>⌘W</kbd>                      | <kbd>Ctrl+Shift+W</kbd>                               |
| Next / previous tab                  | <kbd>⌃Tab</kbd> / <kbd>⌃⇧Tab</kbd> | <kbd>Ctrl+Tab</kbd> / <kbd>Ctrl+Shift+Tab</kbd>       |
| Go to tab 1 to 9                     | <kbd>⌘1</kbd> … <kbd>⌘9</kbd>      | <kbd>Alt+1</kbd> … <kbd>Alt+9</kbd>                   |
| Copy / paste                         | <kbd>⌘C</kbd> / <kbd>⌘V</kbd>      | <kbd>Ctrl+Shift+C</kbd> / <kbd>Ctrl+Shift+V</kbd>     |
| Find                                 | <kbd>⌘F</kbd>                      | <kbd>Ctrl+Shift+F</kbd>                               |
| Shells panel                         | <kbd>⌘⇧S</kbd>                     | <kbd>Ctrl+Shift+S</kbd>                               |
| Settings                             | <kbd>⌘,</kbd>                      | <kbd>Ctrl+,</kbd>                                     |

## Configuration

Everything lives in one commented file, which Settings edits in place:

| OS      | `config.toml`                                      |
| ------- | -------------------------------------------------- |
| macOS   | `~/Library/Application Support/hermit/config.toml` |
| Windows | `%APPDATA%\hermit\config.toml`                     |
| Linux   | `~/.config/hermit/config.toml`                     |

Themes are `themes/*.toml` next to it, and saved layouts are `layouts/*.toml`. A mistake in the
file is reported with its line and column, and Hermit keeps your last working settings until it's
fixed. It never overwrites a file it can't read.

<details>
<summary><b>Profiles and folder rules</b></summary>

```toml
[[profiles]]
name = "Work"
shell = "pwsh"                 # a shell id from the Shells panel, or an absolute path
args = ["-NoLogo"]
cwd = "~/work"
env = { NODE_ENV = "development" }
theme = "hermit-graphite"
icon = "briefcase"

# new tabs opened in this folder (or below it) use the profile
[[folder_rules]]
path = "~/work/win"
profile = "Work"
```

</details>

<details>
<summary><b>Snippets</b></summary>

```toml
[[snippets]]
name = "Git status"
command = "git status --short --branch"
shell = "any"   # or a shell id: another shell opens a new tab in that one and runs it there
run = true      # press Enter after pasting into the current pane
```

Snippets show up in the command palette and only ever run when you pick them.

</details>

<details>
<summary><b>Shortcuts, layouts and updates</b></summary>

```toml
[terminal]
restore_last_layout = true   # reopen your tabs and panes (new shells, same folders) at start
screen_reader = false        # let VoiceOver / NVDA read terminal output

[app]
check_for_updates = true     # at most once a day; never installs without asking

[keybindings]
splitRight = "Cmd+KeyD"      # an empty value removes a shortcut
```

</details>

## Shells Hermit knows

From [`shells.json`](src-tauri/resources/shells.json): adding a shell is a data change. Hermit
installs a shell only through the package manager listed here, after showing the exact command.
Licenses are the shells' own; Hermit bundles none of them.

| Shell                  | License      | macOS                        | Windows                                  | Linux                                                                                                  |
| ---------------------- | ------------ | ---------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **zsh**                | MIT-like     | brew <code>zsh</code>        | ·                                        | apt <code>zsh</code><br>dnf <code>zsh</code><br>pacman <code>zsh</code><br>zypper <code>zsh</code>     |
| **bash**               | GPL-3.0      | brew <code>bash</code>       | ·                                        | apt <code>bash</code><br>dnf <code>bash</code><br>pacman <code>bash</code><br>zypper <code>bash</code> |
| **sh**                 | varies       | ·                            | ·                                        | ·                                                                                                      |
| **dash**               | BSD-3-Clause | brew <code>dash</code>       | ·                                        | apt <code>dash</code><br>dnf <code>dash</code><br>pacman <code>dash</code><br>zypper <code>dash</code> |
| **fish**               | GPL-2.0      | brew <code>fish</code>       | ·                                        | apt <code>fish</code><br>dnf <code>fish</code><br>pacman <code>fish</code><br>zypper <code>fish</code> |
| **PowerShell**         | MIT          | brew <code>powershell</code> | winget <code>Microsoft.PowerShell</code> | ·                                                                                                      |
| **Windows PowerShell** | proprietary  | ·                            | ·                                        | ·                                                                                                      |
| **Command Prompt**     | proprietary  | ·                            | ·                                        | ·                                                                                                      |
| **Git Bash**           | GPL-3.0      | ·                            | winget <code>Git.Git</code>              | ·                                                                                                      |
| **Nushell**            | MIT          | brew <code>nushell</code>    | winget <code>Nushell.Nushell</code>      | pacman <code>nushell</code>                                                                            |
| **ksh**                | EPL-2.0      | brew <code>ksh93</code>      | ·                                        | apt <code>ksh</code><br>dnf <code>ksh</code><br>zypper <code>ksh</code>                                |
| **tcsh**               | BSD-3-Clause | brew <code>tcsh</code>       | ·                                        | apt <code>tcsh</code><br>dnf <code>tcsh</code><br>pacman <code>tcsh</code><br>zypper <code>tcsh</code> |
| **Elvish**             | BSD-2-Clause | brew <code>elvish</code>     | ·                                        | apt <code>elvish</code><br>pacman <code>elvish</code>                                                  |
| **xonsh**              | BSD-2-Clause | brew <code>xonsh</code>      | ·                                        | apt <code>xonsh</code><br>dnf <code>xonsh</code><br>pacman <code>xonsh</code>                          |

Homebrew package names were checked with `brew info` on 2026-10-27. The winget, apt, dnf, pacman
and zypper names haven't been checked by hand yet.

## Drive it from a script

Scripts and agents can drive Hermit through a local socket only your user can reach (a named pipe
on Windows), never a network port. They can open terminals in a new tab or next to a pane, type
into them, read their output as plain text, and wait for output, quiet, a pattern or the exit.
From a terminal, run the Hermit executable with `ctl`:

```bash
hermit ctl list
hermit ctl create '{"cwd": "~/code", "placement": "right"}'
hermit ctl write '{"id": 3, "text": "npm test", "enter": true}'
hermit ctl wait '{"id": 3, "until": "quiet", "quietMs": 1000}'
hermit ctl read '{"id": 3}'
```

`"placement": "grid"` adds the terminal to your own tab and keeps that tab a grid of equal cells.
Every terminal gets `HERMIT_CONTROL` and `HERMIT_SESSION_ID`, so a program running inside Hermit
can find it. The token is new on every launch and readable only by you, and each call is logged
to `control/audit.log` without what was typed or read. For now, any program that can read the
token can do everything; per-client permissions are on the roadmap. Protocol and methods:
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §9.

## Updates

Hermit looks for a new version at start, at most once a day, and asks before installing anything
(Settings → Help, where you can also turn the check off). Updates are verified against Hermit's
signing key before they install. On Linux, the AppImage updates itself; `.deb` and `.rpm` installs
update through a new download.

## Reporting a problem

Settings → Help → **Copy diagnostics** (also in the command palette) copies Hermit's version, your
OS, the shells it found and the last 200 lines of its log. It never includes environment variables
or command history. The full log is `hermit.log` in:

- macOS: `~/Library/Logs/dev.hermit.app/`
- Windows: `%LOCALAPPDATA%\dev.hermit.app\logs\`
- Linux: `~/.local/share/dev.hermit.app/logs/`

Please attach it to an [issue](https://github.com/YassineBenZriouil/Hermit/issues).

## Build from source

You need Node 24 (`.nvmrc`), the Rust toolchain pinned in `rust-toolchain.toml`, and Tauri's
[system prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS.

```bash
git clone https://github.com/YassineBenZriouil/Hermit.git && cd Hermit
nvm use
npm ci
npm run tauri dev        # the app with live reload
npm run app:build        # release installers (unsigned) in src-tauri/target/release/bundle/
```

Before sending a change, run the same checks as CI:

```bash
npm run lint && npm run typecheck && npm run format:check
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings
```

## How it's built

```
┌──────────────── webview: React + xterm.js ─────────────────┐
│  tabs, split panes, palette, settings, Shells panel        │
└───────────▲─────────────────────────────────┬──────────────┘
            │ raw output bytes (Channel)      │ commands (invoke)
┌───────────┴─────────────────────────────────▼──────────────┐
│  Rust (Tauri 2)                                            │
│  pty: sessions, 8 ms batches, backpressure                 │
│  shells: detection, manifest, installer (argv only)        │
│  config: config.toml, themes, profiles, layouts            │
│  control: local socket API for scripts (hermit ctl)        │
│  platform: one trait, per-OS code (macOS, Windows, Linux)  │
└────────────────────────────────────────────────────────────┘
```

The webview never touches the OS: every call goes through a validated Rust command, the CSP
allows scripts from the app only, and installs run an argv list built in Rust from an allow-list,
never a shell string. More in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md),
[`docs/DESIGN.md`](docs/DESIGN.md) and [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md); the roadmap is
[`docs/PHASES.md`](docs/PHASES.md).

The pictures in this README are in [`docs/media/`](docs/media/).

## Releasing

1. The update signing key exists: the private key is `~/.tauri/hermit.key` on the owner's Mac
   (no password) and in the repository secret `TAURI_SIGNING_PRIVATE_KEY`; the public key is in
   `src-tauri/tauri.conf.json` → `plugins.updater.pubkey`. Keep a backup of the private key:
   losing it means installed copies can't take updates anymore.
2. Set the same version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.
3. Tag it (`git tag v1.0.1 && git push origin v1.0.1`). The `Release` workflow checks the tag
   against the version, builds every installer, unsigned, with the update manifest
   (`latest.json`), adds copies under the fixed names in [Install](#install) and publishes the
   release as the latest one. Installed copies see the update from then on. If any build fails,
   nothing is published and the draft stays; to retry a tag, run the workflow by hand
   (Actions → Release → Run workflow) with the tag.

## License

Hermit's license hasn't been chosen yet. Until it is, all rights are reserved by the author.
