// The only file that calls into Rust (ARCHITECTURE.md §2). Commands live in src-tauri/src/commands/.
import { Channel, invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { Effect, getCurrentWindow } from '@tauri-apps/api/window';
import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager';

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
    /** Absolute path; the home folder when omitted. */
    cwd?: string;
};

export function ptySpawn({ cols, rows, onOutput, shell, cwd }: SpawnOptions): Promise<Spawned> {
    const output = new Channel<ArrayBuffer>(buffer => onOutput(new Uint8Array(buffer)));
    return invoke('pty_spawn', { shell, cwd, cols, rows, output });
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
};

/** Finds installed shells; `force` (Rescan) checks every version again. */
export function shellsDetect(force: boolean): Promise<DetectedShell[]> {
    return invoke('shells_detect', { force });
}

/** The folders and files detection looks at. */
export function shellsLocations(): Promise<string[]> {
    return invoke('shells_locations');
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
    };
};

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

/** Writes one setting to config.toml in place; `key` is `section.field`. */
export function configSet(key: string, value: string | number | boolean): Promise<ConfigSnapshot> {
    return invoke('config_set', { key, value });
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
