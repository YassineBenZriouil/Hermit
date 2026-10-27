import { diagnostics, writeClipboard } from '@/lib/ipc';
import { showToast } from '@/stores/toasts';

/** Puts the diagnostics report on the clipboard: versions, OS, shells, last log lines. */
export async function copyDiagnostics() {
    try {
        await writeClipboard(await diagnostics());
        showToast({
            severity: 'success',
            message: 'Copied diagnostics. Paste them into your report.',
        });
    } catch (error: unknown) {
        showToast({
            severity: 'danger',
            message: `Couldn't copy diagnostics: ${String(error)}. The log is in Hermit's log folder.`,
        });
    }
}
