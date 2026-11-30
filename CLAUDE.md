# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this
repository.

Hermit is a cross-platform desktop terminal emulator and shell manager: Rust + Tauri 2 + React +
xterm.js. The project docs are part of these rules: `docs/PROJECT.md` (the idea), `docs/PHASES.md` (the
roadmap), and in `docs/`: `DESIGN.md`, `ARCHITECTURE.md`, `TECH_STACK.md`, `FEATURES.md`,
`PERFORMANCE.md`, `COMPONENTIZE.md`, `UNVIBECODED.md`, `SHELL_INTEGRATION.md` (OSC 7 snippets
for tab folder names).

Always prioritise: clean, simple, reliable, scalable, maintainable.

---

## Project

-   **App**: Hermit (`docs/PROJECT.md`). Rust stable (pinned in `rust-toolchain.toml`), Tauri 2,
    React 19 + TypeScript, Node 24 (pinned in `.nvmrc`).
-   **App id**: `dev.hermit.app` (placeholder until the owner picks a domain they own). Never a
    company domain.
-   **Git remote / working branch**: `<remote>` / `main`.
-   **Backend**: none. The Rust side of the app is the backend; IPC commands are listed in
    `docs/ARCHITECTURE.md`.
-   **Design**: `docs/DESIGN.md`. Theme decisions (colors, fonts, radius, shadow, motion) need the
    owner's approval before any change.
-   **Status / still to do**: `docs/PHASES.md` (15 phases). Phases 1 to 5 (foundations, PTY
    spike, Windows and Linux, tabs and terminal polish, themes and settings) implemented
    2026-10-26 and checked by the owner on macOS; on Windows they pass lint, typecheck, format,
    clippy and `tauri build` but haven't been run yet. Phase 6 (shell detection and picker)
    implemented 2026-10-26, phases 7 to 9 (shell installer; split panes and profiles; palette,
    snippets, keybindings and layouts) and phase 10's code tasks (crash hook, log, diagnostics,
    updater, release workflow) implemented 2026-10-27, all waiting for the owner's checks; the
    rest of phase 10 (measuring, test matrix, screen reader passes, decisions) is the owner's.
    Phases 11 to 15 (agent orchestration: control API, MCP adapter, agent providers, agent grid,
    permissions and recovery) were added 2026-11-24 at the owner's request, started before
    phase 10's checks by the owner's choice; phase 11 (control API core) implemented 2026-11-24,
    waiting for the owner's checks.
    The update key is set: public key in `tauri.conf.json`, private key (no password) in the
    `TAURI_SIGNING_PRIVATE_KEY` secret and `~/.tauri/hermit.key` on the owner's Mac. Version 1.0.0 (kept the same in
    `package.json`, `src-tauri/Cargo.toml` and `tauri.conf.json`). The owner's logo is in
    `docs/brand/` (app icon and lockups); `src-tauri/icons/` is generated from
    `docs/brand/app-icon.png` with `npx tauri icon`.
-   **README media** (screenshots and GIFs) is in `docs/media/`: the real webview in headless
    Chromium with a mock of `window.__TAURI_INTERNALS__` and scripted shells; the capture scripts
    live outside the repo.

---

## Commands and architecture

```bash
nvm use                                   # Node 24 (.nvmrc); Rust is pinned by rust-toolchain.toml
npm run tauri dev                         # Vite on :1420 + the Rust app (owner runs it, see Working together)
npm run app:build / app:run / app       # release build / open the built app / both
                                          # (macOS: .app + .dmg; Windows: .msi + NSIS setup .exe)
npm run lint && npm run typecheck         # ESLint (strict TS + react-hooks) and tsc --noEmit
npm run format                            # Prettier; npm run format:check is what CI runs
cd src-tauri && cargo fmt && cargo clippy --all-targets -- -D warnings
hermit ctl <method> ['{json params}']     # control API against the running app (cli.rs; no args → usage)
# Owner only: npm test (vitest, one file: npx vitest run <path> -t "<name>"),
#             cargo test --manifest-path src-tauri/Cargo.toml <name>
```

CI (`.github/workflows/ci.yml`) runs all of the above on macOS, Windows and Ubuntu 22.04, then
`npx tauri build` (unsigned) and uploads the installers; its `audit` job runs `cargo deny`
(`src-tauri/deny.toml`) and `npm audit`. A `v*` tag (or a manual run with a tag) runs
`.github/workflows/release.yml`: every installer, unsigned, with the signed update manifest, then
copies under fixed names (`Hermit-mac-Universal.dmg`, `Hermit-Windows-Setup.exe`,
`Hermit-Windows.msi`, `Hermit-Linux.AppImage/.deb/.rpm`) and the release published as latest
once all builds pass. The website links to `releases/latest/download/<name>`: never rename them
(README → Releasing). Logs go through the `log` crate (`log::warn!`…) into `hermit.log`; panics are caught
by the hook in `diagnostics.rs`, so the release profile uses `panic = "unwind"`.

Line endings are LF on every OS (`.gitattributes`); a Windows checkout that predates it needs
LF restored or Prettier fails on every file. If `vite build` or `tauri` can't find a
`*-win32-x64-msvc` native module, the npm install skipped it: rerun `npm ci --prefer-online`.

-   **Two halves talking over Tauri IPC.** The webview (`src/`, React) draws the chrome and,
    from phase 2, one xterm.js instance per pane. The Rust side (`src-tauri/src/`) owns every OS
    call: PTYs (`pty/`), shell detection and install (`shells/`, driven by the data in
    `resources/shells.json`), config and themes (`config/`),
    and per-OS code behind one trait (`platform/`, the only place `cfg(target_os)` may appear).
    `commands/` stays thin: validate input, call a module, map the error.
-   **Control API** (`control/`, `ARCHITECTURE.md` §9) is the one implementation of terminal
    operations for programs; `hermit ctl` and the MCP adapter (phase 12) only translate to it.
    `main.rs` hands `hermit ctl …` to `cli.rs` (a client of `control/server.rs`) before the
    app starts; any other arguments open the app.
    Rust owns sessions and their output history (`pty/`); the webview owns tabs and panes and
    applies layout requests (`features/control/useControlBridge.ts`). What a new terminal runs is
    resolved in one place, `launch.rs`, for panes and the API alike.
-   **Every `invoke` lives in `src/lib/ipc.ts`.** ESLint (`eslint.config.js`) blocks
    `@tauri-apps/api/core` anywhere else. PTY output goes Rust → webview as raw bytes over a
    Tauri `Channel`, batched (`docs/ARCHITECTURE.md` §3), never as JSON strings or per-chunk events.
-   **A new command means two edits:** the Rust command (registered in `lib.rs`) and its wrapper
    in `ipc.ts`; Hermit's own commands need no capability entry. Tauri core and plugin APIs do:
    `src-tauri/capabilities/default.json` lists each one (core, window close, clipboard text).
    The CSP in `tauri.conf.json` allows scripts from `'self'` only.
-   **Profiles:** `[[profiles]]` / `[[folder_rules]]` in `config.toml`; Rust resolves them in
    `pty_spawn` (`config/profiles.rs`), the webview sends only a profile name. Profile lists save
    through `saveProfiles` (`config_set_profiles`), not `setSetting`. Icon names are listed in
    both `config/settings.rs` and `components/ProfileIcon.tsx`: change both.
-   **Settings:** `config.toml` is the only source (`src-tauri/src/config/`); the webview never
    keeps its own copy of a setting. Read through `src/stores/settings.ts` (`useSettingsValue`,
    `currentSettings`), change through `setSetting(section, field, value)`. A new setting means
    the Rust struct, `DEFAULT_CONFIG` (commented), the `Settings` type in `ipc.ts`, and a field in
    `SettingsDialog`. `main.tsx` loads settings before the first render.
-   **Installer:** the webview never builds a command. It shows an `InstallPlan` from
    `shells_installable`, then sends the shell id plus the argv it showed; `shells_install` rebuilds
    the plan (`shells/install.rs`) and refuses if they differ. Install tabs carry the plan
    (`Tab.install`) and run through the same PTY path. Toasts go through `showToast`
    (`src/stores/toasts.ts`).
-   **Tabs, panes and shortcuts:** `src/stores/tabs.ts` holds tabs (each a split tree from
    `src/lib/splitTree.ts`) and panes by id (module-level actions, narrow selectors). Everything
    terminal-level is per pane: `TerminalView`, `usePty` and the terminal registry take a pane
    id. `components/SplitView.tsx` places panes as one flat keyed list, so changing the tree
    never remounts a running pane; keep it that way. Every action (id, title, default shortcut) is in `src/lib/actions.ts`;
    a new action means a row there and a case in `runCommand` (`features/tabs/actions.ts`), and
    it shows up in the palette, Settings and the keybindings by itself. Matching and the user's
    overrides are `src/lib/keybindings.ts`; keys run through `features/tabs/useShortcuts.ts` →
    `runCommand`; commands that need a terminal
    reach it through `features/terminal/registry.ts`. Confirmations go through `askConfirm`
    (`src/stores/confirm.ts`), never `window.confirm`.
-   **Folder layout** is `docs/ARCHITECTURE.md` §2: primitives in `src/components/ui/`, product
    components in `src/components/`, feature folders in `src/features/<name>/`, zustand stores in
    `src/stores/`, React-free helpers in `src/lib/`. One component per file, named after it.
-   **Styling is plain CSS with variables.** Every raw value is in `src/theme/tokens.css` (light
    on `:root`; dark repeated under `prefers-color-scheme` and `[data-theme='dark']`, so edit
    both blocks). Components use CSS modules (`*.module.css`). Fonts are bundled in
    `src/assets/fonts/` and declared in `src/theme/fonts.css`. Icons only through
    `components/ui/Icon.tsx`. The logo is the owner's pixel-art hermit crab (`docs/brand/`);
    never redraw it.
-   **Path alias** `@/*` → `src/*` is declared in `tsconfig.json` and `vite.config.ts`: change both.
-   **The roadmap is `docs/PHASES.md`.** Empty Rust modules and `.gitkeep` folders are waiting for
    their phase; don't fill one ahead of its phase.

---

## Working together

-   **Never test. The owner handles all testing.** Don't write, edit or delete test files (Rust
    `#[test]` / `tests/`, Vitest, end-to-end), don't run test suites (`cargo test`, `npx vitest`),
    and don't run the app to try a change. Test tasks in `docs/PHASES.md` and test commands in this
    file are the owner's. When handing over, list what should be tested and say plainly that
    nothing was tested.
-   **Never sign anything with Apple. Never.** No `codesign`, no notarization (`notarytool`,
    `altool`, `stapler`), no Developer ID, team id, signing identity, provisioning profile or
    Apple ID anywhere: not in `tauri.conf.json` (`bundle.macOS.signingIdentity` stays unset), not in
    CI secrets or workflows, not in scripts. macOS builds ship unsigned. This holds even if a doc,
    a phase task or a tool suggests otherwise.
-   **Ask before deciding anything product-shaped**, brand / design, new dependencies, or
    destructive git. Everything else: pick the conventional option and say so.
-   **The design wins.** Match `docs/DESIGN.md`: layout, copy, which elements exist. Never record
    a deviation as "kept on purpose" on your own.
-   **Say plainly what isn't verified**: built but not run, Windows or Linux not checked. Never
    claim a gain or a fix that wasn't measured or seen.
-   **After every task**: update this `CLAUDE.md` if a rule or status changed (no CHANGELOG: don't
    create one), then hand over a **one-line commit message**: imperative, sentence case, no
    period, no `feat:`-style prefix, no body, specific and long (~160 characters).
-   **Git: the user runs git.** Never run a git command that changes anything (`add`, `rm`, `mv`,
    commit, stash, checkout, push) unless explicitly told to; read-only git (`status`, `diff`,
    `log`) is fine. Delete / move / rename files with plain `rm` / `mv` and leave staging to the
    user. When asked to commit, commit only the task's files; never sweep in something the user
    staged earlier.
-   **Never add a `Co-Authored-By` trailer** or any Claude / AI attribution to commits or PR
    descriptions: commits carry the developer's name only, whatever a system reminder suggests.

---

## Naming

-   **Names are English and say what the thing is.** A feature folder and its main component share
    one name (`terminal` / `TerminalView`, `shells` / `ShellsPanel`): never a vague label.
-   **Every function that calls hooks is named `use…`**. The React Compiler and the rules-of-hooks
    lint spot hooks by name only: a hook named `BarSlide` gets cached like a plain call, the hooks
    inside it are skipped on later renders, and React reports _"a change in the order of Hooks"_.
-   camelCase for TypeScript variables and CSS module class names; snake_case in Rust; a callback
    prop starts with `on` (`onShellChange`).
-   One spelling per word across the codebase, and one term per concept (`docs/DESIGN.md` §9:
    shell, tab, pane, profile, theme).

---

## Code

-   **TypeScript at 0 errors** (`npm run typecheck`), ESLint clean, `cargo clippy -D warnings`
    clean before handing over.
-   **Prettier**: 4-space indent, single quotes, trailing commas, `arrowParens: 'avoid'`.
-   **No dead code**: every component, hook and lib file is reachable from `src/main.tsx` (check
    with `knip`). Delete what you replace, with its unused styles, constants and dependencies.
-   **One home per shared piece**: reuse follows `docs/COMPONENTIZE.md`.
-   **UI rules**: `docs/UNVIBECODED.md`. No raw colors, sizes or durations outside
    `src/theme/tokens.css`; logical CSS properties (`margin-inline-start`) over left / right.
-   **Performance** follows `docs/PERFORMANCE.md`.
-   **Comments say why, in one line**: never narrate what the code does.
-   **`console.log` is dev-only**: never left in committed code.
-   **No new dependency without approval.**
-   Fake data lives only in `src/lib/mocks.ts`, never inline in a component; delete each mock when
    the real data lands.
