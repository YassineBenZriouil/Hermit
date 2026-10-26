# DESIGN.md

Visual identity, UI and design rules for Hermit. This file is the project's design source of
truth: it sits above `docs/UNVIBECODED.md` and `docs/COMPONENTIZE.md` (their §0), and below the
user's explicit instruction.

> **Theme changes need the owner's approval.** Don't add, rename or retune a color, font, radius,
> shadow or motion token without asking first. Decided on 2026-10-26: follow the OS for light or
> dark, industrial-mono direction, IBM Plex.

---

## 0. Precedence

1. The user's explicit instruction in the current task.
2. This file and the token file `src/theme/tokens.css`.
3. `docs/UNVIBECODED.md`, then `docs/COMPONENTIZE.md`.
4. Framework and library defaults (Tauri, xterm.js). Never the source of a decision.

Working habits and code rules live in `CLAUDE.md`.

---

## 1. Direction

**Industrial-mono.** Hermit is a tool someone keeps open all day. The chrome is quiet, flat and
dense like a workbench; the terminal is the content and gets the space and the contrast.

- **User:** a developer who switches between shells (zsh at work, PowerShell for a Windows box,
  fish to try it) and wants them in one window.
- **The one job of the main window:** show the terminal. Everything else (tabs, shell picker,
  palette) gets out of its way.
- **Feel:** warm graphite and paper neutrals, one amber accent, square-ish corners, no shadows,
  no decoration. Amber is the only color that isn't a neutral or a status.
- **The mark:** the owner's pixel-art hermit crab carrying a spiral shell, with the lowercase
  `hermit` wordmark, a block cursor and the line "every shell. one home." Files in `docs/brand/`:
  `app-icon.png` (1024², source of every app icon), `lockup-dark.png` and `lockup-light.png`
  (2400×1260). Use these files as they are; the mark is not redrawn or recolored. It was supplied
  by the owner, so it overrides the mark rules in `docs/UNVIBECODED.md` §17.

---

## 2. Theme mode

- **Follows the OS** (`prefers-color-scheme`) by default. Settings offer *System / Light / Dark*.
- Both modes have their own full token set (§3). Never derive one by inverting the other.
- The **terminal color scheme is separate from the chrome mode.** By default it follows the
  chrome (Paper in light, Graphite in dark); a user who picks a terminal theme keeps it in both
  modes.

---

## 3. Color tokens

All colors live in `src/theme/tokens.css` as CSS variables. Components never contain a raw color.
Contrast is **APCA Lc**, computed against `bg` / `surface` / `raised` (negative = light on dark).

### Light

| Token | Value | Role | Lc on bg / surface / raised |
| --- | --- | --- | --- |
| `bg` | `#F4F1EA` | window background, terminal background (Paper) | |
| `surface` | `#EBE7DE` | tab bar, sidebar, status bar | |
| `raised` | `#FBF9F4` | palette, menus, dialogs | |
| `text` | `#1F1D1A` | body and terminal foreground | 95.5 / 89.7 / 100.2 |
| `text-muted` | `#5C564D` | secondary labels, captions | 77.0 / 71.2 / 81.7 |
| `accent-text` | `#A65A05` | links, active tab marker, focus ring | 66.7 / 60.9 / 71.4 |
| `accent-fill` | `#EFB04E` | primary button fill; label is `text` | `text` on it: 65.3 |
| `danger` | `#B3261E` | errors, destructive actions | 72.6 / 66.8 / 77.3 |
| `success` | `#2D6B30` | install done, checksum ok | 73.5 / 67.7 / 78.2 |
| `control` | `#8C8477` | input and checkbox borders | 56.3 / 50.5 / 61.0 |
| `divider` | `#D6D0C4` | rules between regions (decorative) | 16.5 on bg |

### Dark

| Token | Value | Role | Lc on bg / surface / raised |
| --- | --- | --- | --- |
| `bg` | `#161513` | window background, terminal background (Graphite) | |
| `surface` | `#1F1D1A` | tab bar, sidebar, status bar | |
| `raised` | `#2A2723` | palette, menus, dialogs | |
| `text` | `#ECE7DD` | body and terminal foreground | -91.7 / -90.8 / -89.2 |
| `text-muted` | `#BDB5A8` | secondary labels, captions | -62.0 / -61.1 / -59.5 |
| `accent-text` | `#F0A93B` | links, active tab marker, focus ring | -62.8 / -61.9 / -60.3 |
| `accent-fill` | `#F0A93B` | primary button fill; label is dark `bg` | `bg` on it: 64.1 |
| `danger` | `#F7A097` | errors, destructive actions | -62.7 / -61.7 / -60.1 |
| `success` | `#7FC483` | install done, checksum ok | -61.1 / -60.2 / -58.6 |
| `control` | `#A39B8E` | input and checkbox borders | -47.9 on bg |
| `divider` | `#3A3632` | rules between regions (decorative) | under 15 |

### Pairing rules

- Body text (terminal output, settings descriptions) uses `text` only (Lc 89+).
- `text-muted` is for captions and secondary labels, never paragraphs (Lc 60 floor).
- `accent-text` is for links, the active-tab marker and focus rings, not body text.
- `control` is the only border that carries meaning; `divider` is decoration and never the only
  sign of a boundary someone must see.
- Status is never color alone: errors carry an icon and words, success a check and words.

### Terminal schemes (ANSI 16)

Two built-in TOML themes in `themes/`: `hermit-paper.toml` and `hermit-graphite.toml`. These are
content colors drawn by xterm.js, not chrome tokens, so they live in the theme files.

| Slot | Paper (light) | Graphite (dark) |
| --- | --- | --- |
| background / foreground | `#F4F1EA` / `#1F1D1A` | `#161513` / `#ECE7DD` |
| cursor / selection | `#A65A05` / `#E0D9CB` | `#F0A93B` / `#3A3632` |
| black / bright | `#1F1D1A` / `#5C564D` | `#2A2723` / `#5A544C` |
| red / bright | `#A8321E` / `#C2452E` | `#E2725B` / `#F28C77` |
| green / bright | `#3F6E1F` / `#4F8A28` | `#8DBF6A` / `#A6D484` |
| yellow / bright | `#8A5A00` / `#A66E00` | `#E8B64C` / `#F5CB6B` |
| blue / bright | `#2E5C8A` / `#3B73AA` | `#7FA7C9` / `#9CC0DE` |
| magenta / bright | `#7D3F79` / `#995394` | `#C69AC2` / `#D9B3D5` |
| cyan / bright | `#1F6B63` / `#278278` | `#7FBFB4` / `#9AD5CB` |
| white / bright | `#D6D0C4` / `#FBF9F4` | `#CFC8BA` / `#F4F1EA` |

---

## 4. Typography

- **One superfamily: IBM Plex.** `IBM Plex Sans` for the chrome, `IBM Plex Mono` for the terminal
  and for code-like values (paths, versions, commands). Bundled as `woff2` with the app (no
  network fetch), `font-display: block` since the files are local, and a metric-matched
  fallback (`ui-sans-serif` / `ui-monospace`).
- The terminal font is a user setting (any installed mono, with ligatures on or off); Plex Mono
  is the default.

| Role | Family | Size / line height | Weight |
| --- | --- | --- | --- |
| `title` | Plex Sans | 20 / 28 | 600 |
| `heading` | Plex Sans | 16 / 24 | 600 |
| `body` | Plex Sans | 14 / 20 | 400 |
| `caption` | Plex Sans | 12 / 16 | 400 |
| `mono` | Plex Mono | 14 / 1.2 (terminal default) | 400 |

Desktop chrome is dense, so body is 14px. That is a stated exception to `docs/UNVIBECODED.md` §4
(16px body): it applies to chrome labels only. Settings prose and dialogs use 16px `body-lg`
when they run past one line.

---

## 5. Shape, space, depth, motion

- **Radius:** `0` (tabs, panes, terminal), `4` (default: buttons, inputs, menus), `8` (dialogs,
  palette). Nothing else. No pill shapes.
- **Spacing:** 4px base: 4, 8, 12, 16, 24, 32, 48. Every padding and gap comes from it.
- **Shadow:** none. Layers separate by tone (`bg` → `surface` → `raised`) and a `divider` rule.
  The palette and menus use `raised` plus a 1px `control` outline.
- **Motion:** `fast` 120 ms (hover, press), `base` 200 ms (palette open, tab insert),
  `slow` 320 ms (installer progress steps). Easing `cubic-bezier(0.2, 0, 0, 1)` for enter, `ease-in`
  for exit. Animate `transform` and `opacity` only. The terminal itself never animates (no smooth
  scroll by default, no cursor fade). `prefers-reduced-motion` makes every transition instant.
- **Z-index scale:** `base 0`, `tabs 10`, `menu 20`, `palette 30`, `dialog 40`, `toast 50`.

---

## 6. Window layout

```
┌───────────────────────────────────────────────────────────────┐
│ ● ● ●  [zsh ▾] ~/code   [pwsh] ~   [fish] ~/tmp   +           │  tab bar (surface)
├───────────────────────────────────────────────────────────────┤
│                                                               │
│  terminal (bg, Plex Mono)                                     │  panes split here
│                                                               │
├───────────────────────────────────────────────────────────────┤
│ zsh 5.9 · 120×36 · UTF-8                         Shells (⌘⇧S) │  status bar (surface)
└───────────────────────────────────────────────────────────────┘
```

- **Tabs** show the shell name in Plex Mono plus the folder. The active tab gets a 2px
  `accent-text` bottom bar; inactive tabs are `text-muted`. Every tab names its shell: the shell
  is the product.
- **New tab** (`+`) opens the default shell; its dropdown (or `⌘⇧T`) opens the shell picker.
- **Shells panel** lists detected shells (name, version, path) and installable ones (name, what
  installs it: `brew`, `winget`, `apt`). Plain list rows, no cards.
- **Command palette** (`⌘⇧P` / `Ctrl+Shift+P`): `raised` panel, top-aligned at 20% height,
  max-width 640px.
- Native window controls on each OS (traffic lights on macOS, caption buttons on Windows).
- **Transparency and blur** are user settings for the terminal background, off by default. They
  are never chrome decoration (`docs/UNVIBECODED.md` §3).

---

## 7. Icons

One set: **Phosphor (regular weight)**, with square line caps, 16px on the chrome grid, 1.5px
stroke look. Every icon goes through one `Icon` component. Icon-only buttons carry an
`aria-label` and a tooltip with the shortcut.

---

## 8. State matrix

| View | Loading | Empty | Error | Other |
| --- | --- | --- | --- | --- |
| Terminal pane | "Starting zsh…" line in `text-muted` | n/a | Shell exited: exit code, "Restart" and "Close tab" | Shell crashed at spawn: path tried, reason, pick another shell |
| Shells panel | "Looking for shells…" with the paths being checked | Only the OS shell found: say so, show installable list | Detection failed for one shell: show it with the reason, keep the rest | Shell needs WSL / admin: say what and why |
| Installer | Live package-manager output in a pane, step label above it | n/a | Exit code, last 20 lines, "Copy log", "Retry" | Needs sudo / UAC: say so before running; checksum mismatch: stop, show both hashes |
| Command palette | n/a | "No commands match `xyz`" | n/a | Long command names truncate in the middle |
| Settings | n/a | n/a | Invalid TOML: line, column, what's wrong; keep the last good config | File changed on disk: reload it |

Toasts sit bottom-right, differ by severity (icon + `danger` / `success` / neutral), are
dismissible, and never hold the only copy of an error.

---

## 9. Copy

- Sentence case. Name the outcome: "Install fish", "Open in PowerShell", "Restart shell".
- One term per concept: **shell** (bash, zsh…), **tab**, **pane**, **profile**, **theme**. Never
  "console", "session" (reserved for saved layouts) or "terminal" for a shell.
- Errors say what failed, why if known, and the next step: "Couldn't start fish: /opt/homebrew/bin/fish
  is missing. Reinstall it or pick another shell."
- No em dashes as sentence breaks, no banned words (`docs/UNVIBECODED.md` §12).
