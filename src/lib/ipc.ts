// The only file that calls into Rust (ARCHITECTURE.md §2). Commands live in src-tauri/src/commands/.
import { Channel, invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { Effect, getCurrentWindow } from '@tauri-apps/api/window';
import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager';
import { relaunch } from '@tauri-apps/plugin-process';
import { check } from '@tauri-apps/plugin-updater';

export type SessionId = number;

export type Spawned = {
    id: SessionId;
    /** Absolute path of the shell that was started. */
    shell: string;
    /** The detected shell's id, so a restart runs the same shell. */
    shellId: string | null;
    shellName: string;
    /** Hermit's default shell setting, when it named a shell that isn't installed and the
     * system's default started instead. */
    fallbackFrom: string | null;
    /** The profile it started with (picked, or from a folder rule). */
    profile: string | null;
};

export type PtyExit = {
    id: SessionId;
    /** `null` when the exit status couldn't be read. */
    code: number | null;
};

type SpawnOptions = {
    cols: number;
    rows: number;
    onOutput: (bytes: Uint8Array) => void;
    /** A detected shell's id or an absolute path; Hermit's default shell when omitted. */
    shell?: string;
    /** A profile by name; wins over `shell`. Rust resolves its shell, arguments and env. */
    profile?: string;
    /** Lets a folder rule for `cwd` pick the profile when neither is given (new tabs). */
    folderRules?: boolean;
    /** Absolute path; the profile's folder, else the home folder, when omitted. */
    cwd?: string;
};

export function ptySpawn({
    cols,
    rows,
    onOutput,
    shell,
    profile,
    folderRules,
    cwd,
}: SpawnOptions): Promise<Spawned> {
    const output = new Channel<ArrayBuffer>(buffer => onOutput(new Uint8Array(buffer)));
    return invoke('pty_spawn', { shell, profile, folderRules, cwd, cols, rows, output });
}

export function ptyWrite(id: SessionId, data: string): Promise<void> {
    return invoke('pty_write', { id, data });
}

export function ptyResize(id: SessionId, cols: number, rows: number): Promise<void> {
    return invoke('pty_resize', { id, cols, rows });
}

export function ptyKill(id: SessionId): Promise<void> {
    return invoke('pty_kill', { id });
}

/** Tells Rust `bytes` of output were drawn, so a paused reader can continue. */
export function ptyAck(id: SessionId, bytes: number): Promise<void> {
    return invoke('pty_ack', { id, bytes });
}

export function onPtyExit(handler: (exit: PtyExit) => void): Promise<UnlistenFn> {
    return listen<PtyExit>('pty-exit', event => handler(event.payload));
}

/** Command line of the program running in the foreground, or `null` when it's just the shell. */
export function ptyForegroundProcess(id: SessionId): Promise<string | null> {
    return invoke('pty_foreground_process', { id });
}

type AttachOptions = {
    cols: number;
    rows: number;
    onOutput: (bytes: Uint8Array) => void;
};

/** Shows session `id` (started by the control API) in a terminal: its output so far, then the
 * rest. The session takes the terminal's size. */
export function ptyAttach(id: SessionId, { cols, rows, onOutput }: AttachOptions): Promise<void> {
    const output = new Channel<ArrayBuffer>(buffer => onOutput(new Uint8Array(buffer)));
    return invoke('pty_attach', { id, cols, rows, output });
}

/** Where the control API puts a new terminal. */
type Placement = 'tab' | 'right' | 'down' | 'grid';

/** A layout change the control API asks the window for (ARCHITECTURE.md §9). */
export type ControlRequest = { id: number } & (
    | {
          op: 'open';
          sessionId: SessionId;
          shellName: string;
          placement: Placement;
          /** The session whose pane to split (or whose tab to add to, for a grid). */
          target: SessionId | null;
          /** The calling program's own session, used when there's no `target`. */
          caller: SessionId | null;
          title: string | null;
          focus: boolean;
      }
    | { op: 'arrange'; sessionId: SessionId | null; columns: number | null }
    | { op: 'close'; sessionId: SessionId }
    | { op: 'focus'; sessionId: SessionId }
    | { op: 'rename'; sessionId: SessionId; name: string }
);

export function onControlRequest(handler: (request: ControlRequest) => void): Promise<UnlistenFn> {
    return listen<ControlRequest>('control-request', event => handler(event.payload));
}

/** Answers control request `id`: what it did, or why it couldn't. */
export function controlRespond(
    id: number,
    answer: { result: unknown } | { error: string },
): Promise<void> {
    return invoke('control_respond', { id, ...answer });
}

/** The tabs and panes as the control API reports them. */
export type WorkspaceView = {
    activeTab: number | null;
    tabs: {
        id: number;
        focusedPane: number;
        panes: {
            id: number;
            sessionId: SessionId | null;
            title: string;
            name: string;
            cwd: string;
        }[];
    }[];
};

export function controlSync(workspace: WorkspaceView): Promise<void> {
    return invoke('control_sync', { workspace });
}

export type DetectedShell = {
    /** The manifest id (`zsh`), `id:path` for a second copy, or `wsl:<distro>`. */
    id: string;
    name: string;
    path: string;
    version: string | null;
    /** Why the version check failed; the shell is still listed and openable. */
    problem: string | null;
    /** Where it was found: `/etc/shells`, `PATH`, `Homebrew`, `WSL`… */
    source: string;
    /** The shell the OS starts for this user. */
    systemDefault: boolean;
    /** The manifest shell it is; `null` for an unknown shell or a WSL distro. */
    manifestId: string | null;
};

/** Finds installed shells; `force` (Rescan) checks every version again. */
export function shellsDetect(force: boolean): Promise<DetectedShell[]> {
    return invoke('shells_detect', { force });
}

/** The folders and files detection looks at. */
export function shellsLocations(): Promise<string[]> {
    return invoke('shells_locations');
}

/** How a manifest shell installs here; `argv` is exactly what runs. */
export type InstallPlan = {
    shellId: string;
    shellName: string;
    license: string;
    /** `brew`, `winget`, `apt`, `dnf`, `pacman` or `zypper`. */
    method: string;
    /** The package manager's name for people: "Homebrew". */
    manager: string;
    argv: string[];
    /** Runs through `sudo`, which asks for a password in the tab. */
    needsAdmin: boolean;
    packageManagerFound: boolean;
    installPage: string;
};

/** Manifest shells that aren't installed and can be installed on this OS. */
export function shellsInstallable(): Promise<InstallPlan[]> {
    return invoke('shells_installable');
}

type InstallOptions = {
    plan: InstallPlan;
    cols: number;
    rows: number;
    onOutput: (bytes: Uint8Array) => void;
};

/** Runs `plan` in a new terminal session. Rust rebuilds the plan and refuses if its argv differs
 * from the one shown. */
export function shellsInstall({ plan, cols, rows, onOutput }: InstallOptions): Promise<Spawned> {
    const output = new Channel<ArrayBuffer>(buffer => onOutput(new Uint8Array(buffer)));
    return invoke('shells_install', {
        shellId: plan.shellId,
        argv: plan.argv,
        cols,
        rows,
        output,
    });
}

/** Fires after each detection. */
export function onShellsUpdated(handler: (shells: DetectedShell[]) => void): Promise<UnlistenFn> {
    return listen<DetectedShell[]>('shells-updated', event => handler(event.payload));
}

/** Opens an http, https or file link with the OS's default app. */
export function openUrl(url: string): Promise<void> {
    return invoke('open_url', { url });
}

/** Clipboard text, or `''` when the clipboard holds no text. */
export function readClipboard(): Promise<string> {
    return readText().catch(() => '');
}

export function writeClipboard(text: string): Promise<void> {
    return writeText(text);
}

/** Versions, OS, detected shells and the last 200 log lines, to paste into a bug report. */
export function diagnostics(): Promise<string> {
    return invoke('diagnostics');
}

/** A panic in Rust: the app keeps running, and the message is also in the log. */
export function onAppError(handler: (message: string) => void): Promise<UnlistenFn> {
    return listen<string>('app-error', event => handler(event.payload));
}

export type AvailableUpdate = { version: string; install: () => Promise<void> };

/** Asks the update server (GitHub Releases) for a newer signed version; `null` when up to date.
 * `install` downloads, checks the signature, installs and restarts Hermit. */
export async function checkForUpdate(): Promise<AvailableUpdate | null> {
    const update = await check();
    if (!update) return null;
    return {
        version: update.version,
        install: async () => {
            await update.downloadAndInstall();
            await relaunch();
        },
    };
}

export function closeWindow(): Promise<void> {
    return getCurrentWindow().close();
}

// Settings: mirrors src-tauri/src/config (keys as written in config.toml).

export type Settings = {
    appearance: {
        mode: 'system' | 'light' | 'dark';
        /** Theme file name without `.toml`; empty follows light / dark. */
        terminal_theme: string;
        font_family: string;
        font_size: number;
        line_height: number;
        ligatures: boolean;
        background_opacity: number;
        background_blur: boolean;
    };
    terminal: {
        cursor_style: 'block' | 'bar' | 'underline';
        cursor_blink: boolean;
        scrollback: number;
        bell: 'none' | 'visual' | 'sound';
        option_as_meta_left: boolean;
        option_as_meta_right: boolean;
        confirm_multiline_paste: boolean;
        /** A detected shell's id or an absolute path; empty uses the system's default shell. */
        default_shell: string;
        restore_last_layout: boolean;
        /** xterm's screen reader mode: output is read out by VoiceOver / NVDA. */
        screen_reader: boolean;
    };
    app: {
        check_for_updates: boolean;
    };
    profiles: Profile[];
    folder_rules: FolderRule[];
    snippets: Snippet[];
    /** Action id → shortcut such as `Cmd+Shift+KeyD`; empty removes the default. */
    keybindings: Record<string, string>;
};

/** A saved command for the palette. */
export type Snippet = {
    name: string;
    command: string;
    /** A detected shell's id, or `any`. */
    shell: string;
    /** Where a new tab for it starts (`~` allowed); empty is the home folder. */
    cwd: string;
    /** Press Enter after pasting it into a pane that already runs the shell. */
    run: boolean;
};

/** A shell with its own arguments, folder, environment, theme and icon (config.toml). */
export type Profile = {
    name: string;
    /** A detected shell's id or an absolute path; empty uses the default shell. */
    shell: string;
    /** Replaces the shell's own arguments when not empty. */
    args: string[];
    /** `~` is the home folder; empty starts there. */
    cwd: string;
    env: Record<string, string>;
    /** A theme id; empty follows the app's theme. */
    theme: string;
    /** A name from `PROFILE_ICONS` (components/ProfileIcon.tsx); empty shows none. */
    icon: string;
};

/** New tabs opened in `path` (or below it) use `profile`. */
export type FolderRule = { path: string; profile: string };

export type ThemeInfo = {
    id: string;
    name: string;
    mode: 'light' | 'dark';
    /** Snake-case keys (`bright_black`) → `#rrggbb`. */
    colors: Record<string, string>;
    /** DESIGN.md §3 token names → `#rrggbb`, applied to the app while the theme is in use. */
    chrome: Record<string, string>;
};

export type ConfigSnapshot = {
    /** The last settings that parsed; kept while config.toml has an error. */
    settings: Settings;
    error: { line: number | null; column: number | null; message: string } | null;
    themes: ThemeInfo[];
    themeIssues: { file: string; message: string; fatal: boolean }[];
    /** Absolute path of config.toml. */
    path: string;
};

export function configLoad(): Promise<ConfigSnapshot> {
    return invoke('config_load');
}

/** Writes one setting to config.toml in place; `key` is `section.field`. `null` removes it, so
 * its default applies again. */
export function configSet(
    key: string,
    value: string | number | boolean | null,
): Promise<ConfigSnapshot> {
    return invoke('config_set', { key, value });
}

/** Replaces every profile and folder rule in config.toml in one write. */
export function configSetProfiles(
    profiles: Profile[],
    folderRules: FolderRule[],
): Promise<ConfigSnapshot> {
    return invoke('config_set_profiles', { profiles, folderRules });
}

export function configSetSnippets(snippets: Snippet[]): Promise<ConfigSnapshot> {
    return invoke('config_set_snippets', { snippets });
}

/** A saved tab's split tree (`layouts/<name>.toml`). */
export type LayoutNode =
    | { kind: 'pane'; shell: string; profile: string; cwd: string; title: string }
    | {
          kind: 'split';
          direction: 'row' | 'column';
          ratio: number;
          a: LayoutNode;
          b: LayoutNode;
      };

export type Layout = {
    tabs: { tree: LayoutNode; focused: number }[];
    active: number;
};

export function layoutList(): Promise<string[]> {
    return invoke('layout_list');
}

export function layoutSave(name: string, layout: Layout): Promise<void> {
    return invoke('layout_save', { name, layout });
}

/** The layout with missing shells, profiles and folders replaced by defaults; `problems` says
 * what was replaced. */
export function layoutLoad(name: string): Promise<{ layout: Layout; problems: string[] }> {
    return invoke('layout_load', { name });
}

/** Opens config.toml in the default editor. */
export function configOpen(): Promise<void> {
    return invoke('config_open');
}

/** Installed monospace families, the bundled IBM Plex Mono first. */
export function monospaceFonts(): Promise<string[]> {
    return invoke('monospace_fonts');
}

/** Fires after config.toml or a theme file changes on disk. */
export function onConfigChanged(handler: (snapshot: ConfigSnapshot) => void): Promise<UnlistenFn> {
    return listen<ConfigSnapshot>('config-changed', event => handler(event.payload));
}

/** Blurs what's behind the window: macOS uses the first effect, Windows the second; Linux has
 * neither and stays unblurred. */
export function setBackgroundBlur(on: boolean): Promise<void> {
    return getCurrentWindow().setEffects({
        effects: on ? [Effect.UnderWindowBackground, Effect.Acrylic] : [],
    });
}
