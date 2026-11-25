import type { Terminal } from '@xterm/xterm';
import { useEffect, useState } from 'react';
import {
    onPtyExit,
    ptyAck,
    ptyAttach,
    ptyKill,
    ptyResize,
    ptySpawn,
    ptyWrite,
    shellsInstall,
    type SessionId,
    type Spawned,
} from '@/lib/ipc';
import { getPane, getTab, updatePane, useTabs } from '@/stores/tabs';

export type PtyStatus =
    | { kind: 'starting' }
    /** `fallbackFrom`: Hermit's default shell setting, when that shell is missing and the
     * system's default started instead. */
    | { kind: 'running'; shell: string; fallbackFrom: string | null }
    | { kind: 'exited'; shell: string; code: number | null }
    | { kind: 'failed'; message: string };

// writes after the shell exits are expected (keys typed before the exit notice shows)
const ignoreGone = () => {};

/** Attaches run one after another, so when an effect re-runs (StrictMode) the last attach wins. */
let attaching: Promise<unknown> = Promise.resolve();

function attach(id: SessionId, shellName: string, output: Parameters<typeof ptyAttach>[1]) {
    const attached = attaching.then(() => ptyAttach(id, output));
    attaching = attached.catch(() => {});
    return attached.then((): Spawned => ({
        id,
        shell: '',
        shellId: null,
        shellName,
        fallbackFrom: null,
        profile: null,
    }));
}

/** Runs a shell (or the pane's profile or install plan) in a PTY wired to `term` and reports it
 * on pane `paneId`. `restart` starts it again in the same terminal. */
export function usePty(term: Terminal | null, paneId: number) {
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
            updatePane(paneId, { sessionId: null });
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

        const output = {
            cols: term.cols,
            rows: term.rows,
            onOutput: (bytes: Uint8Array) => term.write(bytes, () => ack(bytes.length)),
        };
        const pane = getPane(paneId);
        const launch = {
            ...output,
            shell: pane?.profile ? undefined : (pane?.shellId ?? undefined),
            profile: pane?.profile ?? undefined,
            folderRules: pane?.folderRules && !pane.shellId && !pane.profile,
            cwd: pane?.startCwd ?? undefined,
        };

        const attachTo = pane?.attachSession ?? null;
        const start = () => {
            if (attachTo !== null) return attach(attachTo, pane?.shellName ?? '', output);
            if (pane?.install) return shellsInstall({ plan: pane.install, ...output });
            return ptySpawn(launch);
        };

        // listen first so an instant exit isn't missed, then spawn
        void unlistenExit
            .then(start)
            .then(spawned => {
                if (cancelled) {
                    // an attached session isn't this run's to end: the next run attaches again
                    if (attachTo === null) void ptyKill(spawned.id).catch(ignoreGone);
                    return;
                }
                id = spawned.id;
                shell = spawned.shellName;
                updatePane(paneId, {
                    attachSession: null,
                    sessionId: id,
                    shellName: shell,
                    shellId: spawned.shellId ?? getPane(paneId)?.shellId ?? null,
                    profile: spawned.profile ?? getPane(paneId)?.profile ?? null,
                });
                if (unackedBytes > 0) ack(unackedBytes);
                // a snippet that opened this pane runs once; the shell reads it when it's ready
                const input = getPane(paneId)?.input;
                if (input) {
                    updatePane(paneId, { input: null });
                    void ptyWrite(id, `${input}\r`).catch(ignoreGone);
                }
                if (exitedEarly.has(id)) exited(exitedEarly.get(id) ?? null);
                else setStatus({ kind: 'running', shell, fallbackFrom: spawned.fallbackFrom });
                const tabId = getPane(paneId)?.tabId;
                const tab = tabId === undefined ? undefined : getTab(tabId);
                if (useTabs.getState().activeId === tabId && tab?.focusedPaneId === paneId) {
                    term.focus();
                }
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
            updatePane(paneId, { sessionId: null });
        };
    }, [term, paneId, attempt]);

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
