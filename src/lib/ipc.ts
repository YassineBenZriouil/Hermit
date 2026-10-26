// The only file that calls into Rust (ARCHITECTURE.md §2). Commands live in src-tauri/src/commands/.
import { Channel, invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager';

export type SessionId = number;

export type Spawned = {
    id: SessionId;
    /** Absolute path of the shell that was started. */
    shell: string;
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
    /** Absolute path; the OS default shell when omitted. */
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
