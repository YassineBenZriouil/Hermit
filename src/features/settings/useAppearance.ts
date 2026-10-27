import { useEffect, useRef } from 'react';
import { setBackgroundBlur } from '@/lib/ipc';
import { useSettingsValue, useTerminalTheme } from '@/stores/settings';
import { withAlpha } from '@/theme/terminalTheme';

/** Applies appearance settings to the whole window: light / dark (`[data-theme]`, tokens.css),
 * the terminal theme's chrome overrides, and the see-through background with its blur. */
export function useAppearance() {
    const { mode, background_opacity, background_blur } = useSettingsValue(s => s.appearance);
    const { chrome, colors } = useTerminalTheme();
    const overridden = useRef<string[]>([]);

    useEffect(() => {
        const root = document.documentElement;
        if (mode === 'system') delete root.dataset.theme;
        else root.dataset.theme = mode;
    }, [mode]);

    useEffect(() => {
        const root = document.documentElement;
        overridden.current.forEach(name => root.style.removeProperty(`--${name}`));
        Object.entries(chrome).forEach(([name, value]) =>
            root.style.setProperty(`--${name}`, value),
        );
        overridden.current = Object.keys(chrome);
    }, [chrome]);

    const translucent = background_opacity < 1;
    useEffect(() => {
        document.documentElement.toggleAttribute('data-translucent', translucent);
        // shortcut: Linux has no window blur effect, so blur is silently skipped there
        void setBackgroundBlur(translucent && background_blur).catch(() => {});
    }, [translucent, background_blur]);

    // one tint behind every terminal pane (TerminalView.module.css), never stacked twice
    const background = colors.background;
    useEffect(() => {
        const root = document.documentElement;
        if (translucent && background) {
            root.style.setProperty('--terminal-bg', withAlpha(background, background_opacity));
        } else {
            root.style.removeProperty('--terminal-bg');
        }
    }, [translucent, background, background_opacity]);
}
