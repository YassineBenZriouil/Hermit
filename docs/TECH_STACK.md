# TECH_STACK.md

Technologies, libraries and tools for Hermit. **Locked on 2026-10-26**: Rust + Tauri 2 +
xterm.js + portable-pty, development starting on macOS. Adding a dependency still needs approval
(`CLAUDE.md` → *Code*).

---

## 0. Why this stack

- **Tauri over Electron:** uses the OS webview (WebKit on macOS and Linux, WebView2 on Windows),
  so installers are ~10 MB instead of ~100 MB, and the backend is Rust.
- **xterm.js over a custom renderer:** a proven VT engine (used by VS Code). Writing the
  escape-sequence engine ourselves is the main risk the council flagged (`PROJECT.md` §10).
- **portable-pty:** one API over `openpty` (Unix) and ConPTY (Windows 10 1809+), from WezTerm.
- **Accepted trade-off:** a webview renderer is slower than a native GPU one. The WebGL addon
  closes most of the gap; budgets in `PERFORMANCE.md`.

---

## 1. Backend (Rust, `src-tauri/`)

| Crate | Use |
| --- | --- |
| `tauri` 2.x (feature `macos-private-api`, for the transparent window) | window, IPC commands, `ipc::Channel` for streaming PTY output, resource bundling |
| `portable-pty` | spawn shells in a PTY, resize, read / write |
| `serde`, `serde_json` | IPC payloads, shell manifest (`shells.json`) |
| `toml` | reading `config.toml` and theme files |
| `toml_edit` | writing `config.toml` in place, keeping comments and order |
| `fontdb` | listing installed monospace fonts for the font picker (pure Rust, no system libraries) |
| Tauri's path API | config dir: `~/Library/Application Support/hermit`, `%APPDATA%\hermit`, `$XDG_CONFIG_HOME/hermit` |
| `which` | find shells on `PATH` |
| `notify` | reload `config.toml` and themes when they change on disk |
| `sha2` | verify checksums of direct downloads (installer, later phase) |
| `thiserror` | one error enum per module, mapped to IPC errors |
| `tauri-plugin-log` | file log for bug reports |
| `windows-sys` (Windows only) | registry reads for shell detection, if `PATH` isn't enough |

- **Toolchain:** Rust stable via `rustup`, pinned in `rust-toolchain.toml`. `cargo fmt`,
  `cargo clippy -- -D warnings` clean before handing over.
- **Threads, not async, for PTYs:** each PTY gets one blocking reader thread. No `tokio` runtime
  of our own; Tauri's is enough for commands.

## 2. Frontend (`src/`)

| Package | Use |
| --- | --- |
| TypeScript (strict) + Vite | build |
| React 19 | chrome: tabs, shells panel, palette, settings (same model as the house RN stack) |
| `@tauri-apps/api` | `invoke`, `Channel`, events |
| `@xterm/xterm` | the terminal |
| `@xterm/addon-fit` | size the grid to the pane |
| `@xterm/addon-webgl` | GPU rendering; falls back to the DOM renderer on context loss |
| `@xterm/addon-unicode11` | correct widths for emoji and CJK |
| `@xterm/addon-web-links` | clickable URLs |
| `@xterm/addon-search` | find in scrollback |
| `@xterm/addon-clipboard` | OSC 52 copy from remote shells |
| `zustand` | app state: tabs, panes, shells, settings |
| `@xterm/addon-web-links` | clickable URLs (opened through Rust's `open_url`) |
| `@tauri-apps/plugin-clipboard-manager` (+ Rust crate) | clipboard text for copy, paste and OSC 52, the same on every OS |
| `@phosphor-icons/react` | the icon set (`DESIGN.md` §7) |

- **Styling:** plain CSS with variables from `src/theme/tokens.css` and CSS modules per
  component. No Tailwind, no UI kit.
- **Fonts:** IBM Plex Sans and Mono `woff2`, bundled under `src/assets/fonts/` (OFL license).
- **Lint and format:** ESLint (typescript-eslint, react-hooks) and Prettier with the house
  settings (`CLAUDE.md` → *Code*). `tsc --noEmit` at 0 errors.

## 3. Data formats

- `config.toml`: user settings (default shell, font, theme, keybindings, profiles).
- `themes/*.toml`: terminal schemes plus optional chrome overrides; shareable files.
- `shells.json`: the bundled shell manifest (`ARCHITECTURE.md` §5). Ships as a Tauri resource,
  so new shells are a data change.

## 4. Testing

Written and run by the owner only (`CLAUDE.md` → *Working together*). These are the tools the
owner uses:

- **Rust:** `cargo test` for detection parsing, manifest validation, config parsing, PTY spawn
  (a smoke test runs `/bin/sh -c 'echo ok'` or `cmd /c echo ok`).
- **Frontend:** Vitest for stores and pure helpers.
- **End to end:** none before phase 10. Manual checklist per OS in `PHASES.md`.

## 5. Build, CI and distribution

- **CI:** GitHub Actions matrix (macOS arm64, Windows x64, Ubuntu x64): fmt, clippy, tests, `tauri build`.
- **macOS:** `.dmg`, **unsigned and not notarized, always** (`CLAUDE.md` → *Working together*).
  Users open it with right-click → Open or `xattr -dr com.apple.quarantine Hermit.app`.
- **Windows:** `.msi` / NSIS `.exe`; unsigned builds trigger SmartScreen until signed.
- **Linux:** `.AppImage` and `.deb`. Needs `webkit2gtk-4.1`.
- **Updates:** `tauri-plugin-updater` with signed update manifests (phase 10).
- **Identifiers:** bundle id `dev.hermit.app` (placeholder until the owner picks a domain they own).

## 6. Prerequisites (macOS dev machine)

```bash
xcode-select --install
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
# Node LTS via nvm, pinned in .nvmrc
cargo install create-tauri-app --locked
cargo create-tauri-app        # React + TypeScript, Vite
cd src-tauri && cargo add portable-pty serde serde_json toml thiserror which
npm i @xterm/xterm @xterm/addon-fit @xterm/addon-webgl @xterm/addon-unicode11 zustand
```

## 7. Not chosen (and why)

- **Electron:** heavier for the same xterm.js result.
- **Native GPU renderer (wgpu / egui):** months more work before the first usable window.
- **Go / C++:** fine for PTYs, but no UI story as good as Tauri.
- **Lua / WASM plugins:** not before 1.0 (`PHASES.md` backlog).
