import { TerminalView } from '@/features/terminal/TerminalView';
import { useTabs } from '@/stores/tabs';
import styles from './TabPanel.module.css';

/** One tab's terminal. Hidden tabs stay mounted: their shell keeps running and xterm keeps
 * parsing, but nothing is drawn until the tab is shown (PERFORMANCE.md §2.1). */
export function TabPanel({ id }: { id: number }) {
    const active = useTabs(state => state.activeId === id);

    return (
        <div
            role="tabpanel"
            id={`panel-${id}`}
            aria-labelledby={`tab-${id}`}
            hidden={!active}
            className={styles.panel}
        >
            <TerminalView tabId={id} />
        </div>
    );
}
