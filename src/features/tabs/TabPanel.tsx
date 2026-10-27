import { SplitView } from '@/components/SplitView';
import { useTabs } from '@/stores/tabs';
import styles from './TabPanel.module.css';

/** One tab's panes. Hidden tabs stay mounted: their shells keep running and xterm keeps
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
            <SplitView tabId={id} />
        </div>
    );
}
