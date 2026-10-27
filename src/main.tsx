import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LAST_SESSION, openLayout } from '@/features/layouts/layouts';
import { copyDiagnostics } from '@/features/settings/copyDiagnostics';
import { onAppError } from '@/lib/ipc';
import { currentSettings, initSettings } from '@/stores/settings';
import { initShells } from '@/stores/shells';
import { showToast } from '@/stores/toasts';
import { checkUpdatesOnLaunch } from '@/stores/updates';
import App from './App';
import './theme/fonts.css';
import './theme/tokens.css';
import './theme/base.css';

const root = document.getElementById('root') as HTMLElement;

/** With "Reopen the last layout" on, the saved session replaces the first tab before anything
 * renders (no shell starts twice). A missing or broken file just means a fresh start. */
async function restoreLastLayout() {
    if (!currentSettings().terminal.restore_last_layout) return;
    await openLayout(LAST_SESSION, true).catch(() => {});
}

// terminals are created with the user's settings, so they're loaded before the first render
initSettings()
    .then(restoreLastLayout)
    .then(() => {
        createRoot(root).render(
            <StrictMode>
                <App />
            </StrictMode>,
        );
        // detection failures show in the Shells panel (stores/shells.ts)
        void initShells();
        void onAppError(message =>
            showToast({
                severity: 'danger',
                message: `Part of Hermit stopped: ${message}. Hermit keeps running; the log has the details.`,
                action: { label: 'Copy diagnostics', run: () => void copyDiagnostics() },
            }),
        );
        checkUpdatesOnLaunch(currentSettings().app.check_for_updates);
    })
    .catch((error: unknown) => {
        root.textContent = `Hermit couldn't load its settings: ${String(error)}. Restart Hermit; if this keeps happening, move config.toml aside.`;
    });
