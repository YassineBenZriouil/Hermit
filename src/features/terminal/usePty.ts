import type { Terminal } from '@xterm/xterm';
import { useEffect, useState } from 'react';
import {
    onPtyExit,
    ptyAck,
    ptyKill,
    ptyResize,
    ptySpawn,
    ptyWrite,
    type SessionId,
} from '@/lib/ipc';
import { getTab, updateTab, useTabs } from '@/stores/tabs';

export type PtyStatus =
    | { kind: 'starting' }
    /** `fallbackFrom`: Hermit's default shell setting, when that shell is missing and the
     * system's default started instead. */
    | { kind: 'running'; shell: string; fallbackFrom: string | null }
    | { kind: 'exited'; shell: string; code: number | null }
    | { kind: 'failed'; message: string };

// writes after the shell exits are expected (keys typed before the exit notice shows)
const ignoreGone = () => {};

/** Runs a shell in a PTY wired to `term` and reports it on tab `tabId`. `restart` starts a fresh
 * shell in the same terminal. */
export function usePty(term: Terminal | null, tabId: number) {
    const [status, setStatus] = useState<PtyStatus>({ kind: 'starting' });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!term) return;
        let cancelled = false;
        let id: SessionId | null = null;
        let shell = '';
        let unackedBytes = 0;
        const exitedEarly = new Map<SessionId, number | null>();

        const exited = (code: number | null) => {
            updateTab(tabId, { sessionId: null });
            setStatus({ kind: 'exited', shell, code });
        };
        const ack = (bytes: number) => {
            if (id === null) unackedBytes += bytes;
            else void ptyAck(id, bytes).catch(ignoreGone);
        };

        term.reset();
        // shortcut: onBinary (legacy X10 mouse bytes) isn't forwarded; add it when a program needs it
        const input = term.onData(data => {
            if (id !== null) void ptyWrite(id, data).catch(ignoreGone);
        });
        const resize = term.onResize(({ cols, rows }) => {
            if (id !== null) void ptyResize(id, cols, rows).catch(ignoreGone);
        });
        const unlistenExit = onPtyExit(exit => {
            if (id === null) exitedEarly.set(exit.id, exit.code);
            else if (exit.id === id) exited(exit.code);
        });

        // listen first so an instant exit isn't missed, then spawn
        void unlistenExit
            .then(() =>
                ptySpawn({
                    shell: getTab(tabId)?.shellId ?? undefined,
                    cols: term.cols,
                    rows: term.rows,
                    onOutput: bytes => term.write(bytes, () => ack(bytes.length)),
                }),
            )
            .then(spawned => {
                if (cancelled) {
                    void ptyKill(spawned.id).catch(ignoreGone);
                    return;
                }
                id = spawned.id;
                shell = spawned.shellName;
                updateTab(tabId, {
                    sessionId: id,
                    shellName: shell,
                    shellId: spawned.shellId ?? getTab(tabId)?.shellId ?? null,
                });
                if (unackedBytes > 0) ack(unackedBytes);
                if (exitedEarly.has(id)) exited(exitedEarly.get(id) ?? null);
                else setStatus({ kind: 'running', shell, fallbackFrom: spawned.fallbackFrom });
                if (useTabs.getState().activeId === tabId) term.focus();
            })
            .catch((error: unknown) => {
                if (!cancelled) setStatus({ kind: 'failed', message: String(error) });
            });

        return () => {
            cancelled = true;
            input.dispose();
            resize.dispose();
            void unlistenExit.then(unlisten => unlisten());
            if (id !== null) void ptyKill(id).catch(ignoreGone);
            updateTab(tabId, { sessionId: null });
        };
    }, [term, tabId, attempt]);

    const restart = () => {
        setStatus({ kind: 'starting' });
        setAttempt(n => n + 1);
    };

    const dismissFallback = () =>
        setStatus(current =>
            current.kind === 'running' ? { ...current, fallbackFrom: null } : current,
        );

    return { status, restart, dismissFallback };
}
