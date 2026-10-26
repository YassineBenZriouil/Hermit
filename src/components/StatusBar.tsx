import { useTabs } from '@/stores/tabs';
import styles from './StatusBar.module.css';

/** Facts about the active tab's shell: name, grid size, encoding. Versions arrive in phase 6. */
export function StatusBar() {
    const tab = useTabs(state => state.tabs.find(t => t.id === state.activeId));

    return (
        <footer className={styles.bar}>
            {tab?.shellName && <span>{tab.shellName}</span>}
            {tab && tab.cols > 0 && (
                <span>
                    {tab.cols}×{tab.rows}
                </span>
            )}
            <span>UTF-8</span>
        </footer>
    );
}
