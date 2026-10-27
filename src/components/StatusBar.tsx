import { shortcutLabel } from '@/lib/keybindings';
import { openShellsPanel, useShells } from '@/stores/shells';
import { useFocusedPane, useTabs } from '@/stores/tabs';
import styles from './StatusBar.module.css';

/** Facts about the focused pane's shell: name and version, grid size, encoding. */
export function StatusBar() {
    const activeId = useTabs(state => state.activeId);
    const tab = useFocusedPane(activeId);
    const version = useShells(
        state => state.shells.find(shell => shell.id === tab?.shellId)?.version,
    );

    return (
        <footer className={styles.bar}>
            {tab?.shellName && (
                <span>
                    {tab.shellName}
                    {version && ` ${version}`}
                </span>
            )}
            {tab && tab.cols > 0 && (
                <span>
                    {tab.cols}×{tab.rows}
                </span>
            )}
            <span>UTF-8</span>
            <button type="button" className={styles.shells} onClick={openShellsPanel}>
                Shells ({shortcutLabel('openShells')})
            </button>
        </footer>
    );
}
