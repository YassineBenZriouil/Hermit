import { useEffect } from 'react';
import { useSettingsValue } from '@/stores/settings';
import { useTabs } from '@/stores/tabs';
import { LAST_SESSION, saveLayout } from './layouts';

/** Writes after changes settle, so a burst (output setting titles, a drag) is one save. */
const SAVE_DELAY_MS = 1000;

/** While "Reopen the last layout" is on, keeps `layouts/Last session.toml` in step with the open
 * tabs. Changes in the last second before quitting can be missed. */
export function useLayoutAutosave() {
    const on = useSettingsValue(settings => settings.terminal.restore_last_layout);

    useEffect(() => {
        if (!on) return;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const schedule = () => {
            clearTimeout(timer);
            // a failed autosave only means the next start opens the previous layout
            timer = setTimeout(() => void saveLayout(LAST_SESSION).catch(() => {}), SAVE_DELAY_MS);
        };
        schedule();
        const unsubscribe = useTabs.subscribe(schedule);
        return () => {
            clearTimeout(timer);
            unsubscribe();
        };
    }, [on]);
}
