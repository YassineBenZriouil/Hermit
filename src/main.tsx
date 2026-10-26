import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initSettings } from '@/stores/settings';
import { initShells } from '@/stores/shells';
import App from './App';
import './theme/fonts.css';
import './theme/tokens.css';
import './theme/base.css';

const root = document.getElementById('root') as HTMLElement;

// terminals are created with the user's settings, so they're loaded before the first render
initSettings()
    .then(() => {
        createRoot(root).render(
            <StrictMode>
                <App />
            </StrictMode>,
        );
        // detection failures show in the Shells panel (stores/shells.ts)
        void initShells();
    })
    .catch((error: unknown) => {
        root.textContent = `Hermit couldn't load its settings: ${String(error)}. Restart Hermit; if this keeps happening, move config.toml aside.`;
    });
