import { create } from 'zustand';
import { checkForUpdate, type AvailableUpdate } from '@/lib/ipc';
import { askConfirm } from '@/stores/confirm';
import { showToast } from '@/stores/toasts';

export type UpdateStatus =
    | { kind: 'idle' }
    | { kind: 'checking' }
    | { kind: 'upToDate' }
    | { kind: 'available'; update: AvailableUpdate }
    | { kind: 'installing'; version: string }
    | { kind: 'failed'; message: string };

const LAST_CHECK_KEY = 'hermit.updates.lastCheck';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Shown in Settings → Help, so a failure is never only in a toast. */
export const useUpdates = create<{ status: UpdateStatus }>(() => ({ status: { kind: 'idle' } }));

// the once-a-day limit is a per-machine convenience; without storage it checks every start
function checkedToday(): boolean {
    try {
        return Date.now() - Number(localStorage.getItem(LAST_CHECK_KEY) ?? 0) < DAY_MS;
    } catch {
        return false;
    }
}

function rememberCheck() {
    try {
        localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
    } catch {
        // checks again next start
    }
}

/** Asks first: installing restarts Hermit, which stops every running shell. */
export async function installUpdate(update: AvailableUpdate) {
    const ok = await askConfirm({
        title: `Install Hermit ${update.version}?`,
        body: 'Hermit downloads it, checks its signature and restarts. Running shells stop.',
        confirmLabel: 'Install and restart',
    });
    if (!ok) return;
    useUpdates.setState({ status: { kind: 'installing', version: update.version } });
    try {
        await update.install();
    } catch (error: unknown) {
        const message = `Couldn't install Hermit ${update.version}: ${String(error)}`;
        useUpdates.setState({ status: { kind: 'failed', message } });
        showToast({ severity: 'danger', message: `${message}. Details in Settings → Help.` });
    }
}

/** Looks for a newer version. `quiet` (the launch check) shows nothing unless one exists. */
export async function checkUpdates(quiet: boolean) {
    useUpdates.setState({ status: { kind: 'checking' } });
    try {
        const update = await checkForUpdate();
        rememberCheck();
        if (!update) {
            useUpdates.setState({ status: { kind: 'upToDate' } });
            if (!quiet) showToast({ severity: 'success', message: 'Hermit is up to date.' });
            return;
        }
        useUpdates.setState({ status: { kind: 'available', update } });
        showToast({
            severity: 'neutral',
            message: `Hermit ${update.version} is available.`,
            action: { label: 'Install and restart…', run: () => void installUpdate(update) },
        });
    } catch (error: unknown) {
        const message = `Couldn't check for updates: ${String(error)}`;
        useUpdates.setState({ status: { kind: 'failed', message } });
        if (!quiet)
            showToast({ severity: 'danger', message: `${message}. Details in Settings → Help.` });
    }
}

/** The launch check: only with the setting on, at most once a day. */
export function checkUpdatesOnLaunch(enabled: boolean) {
    if (enabled && !checkedToday()) void checkUpdates(true);
}
