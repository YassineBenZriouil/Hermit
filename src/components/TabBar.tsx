import { CaretDown, GearSix, Plus, X } from '@phosphor-icons/react';
import { useEffect, useRef, type DragEvent, type KeyboardEvent } from 'react';
import { ProfileIcon } from '@/components/ProfileIcon';
import { ShellPicker } from '@/components/ShellPicker';
import { IconButton } from '@/components/ui/IconButton';
import { newTab, requestCloseTab, selectTab } from '@/features/tabs/actions';
import { shortcutLabel } from '@/lib/keybindings';
import { openSettings, useSettingsValue } from '@/stores/settings';
import { openShellPicker, useShells } from '@/stores/shells';
import { activateTab, cycleTab, moveTab, useFocusedPane, useTabIds, useTabs } from '@/stores/tabs';
import styles from './TabBar.module.css';

const DRAG_TYPE = 'application/x-hermit-tab';

/** Last folder of a path, for the tab label (`/Users/me/code` → `code`). */
const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

const focusTab = (id: number) => document.getElementById(`tab-${id}`)?.focus();

export function TabBar() {
    const ids = useTabIds();
    const pickerOpen = useShells(state => state.pickerOpen);

    // arrow keys move between tabs without leaving the tab list (WAI-ARIA tabs pattern)
    const onKeyDown = (event: KeyboardEvent) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        focusTab(cycleTab(step));
    };

    return (
        <div className={styles.bar}>
            <div
                role="tablist"
                aria-label="Terminals"
                className={styles.list}
                onKeyDown={onKeyDown}
            >
                {ids.map((id, index) => (
                    <TabItem key={id} id={id} index={index} />
                ))}
            </div>
            <div className={styles.newTab}>
                <IconButton
                    icon={Plus}
                    label="New tab"
                    shortcut={shortcutLabel('newTab')}
                    onClick={() => newTab()}
                />
                <IconButton
                    icon={CaretDown}
                    label="Open a shell in a new tab"
                    shortcut={shortcutLabel('pickShell')}
                    aria-expanded={pickerOpen}
                    onClick={openShellPicker}
                />
                {pickerOpen && <ShellPicker />}
            </div>
            <IconButton
                icon={GearSix}
                label="Settings"
                shortcut={shortcutLabel('openSettings')}
                className={styles.settings}
                onClick={openSettings}
            />
        </div>
    );
}

type TabItemProps = { id: number; index: number };

function TabItem({ id, index }: TabItemProps) {
    // the tab shows its focused pane's shell, folder and profile icon
    const tab = useFocusedPane(id);
    const icon = useSettingsValue(
        settings => settings.profiles.find(p => p.name === tab?.profile)?.icon ?? '',
    );
    const active = useTabs(state => state.activeId === id);
    const button = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (active) button.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [active]);

    if (!tab) return null;
    const shell = tab.shellName || 'shell';
    const label = tab.name || tab.title || folderName(tab.cwd);

    const onDragStart = (event: DragEvent) => {
        event.dataTransfer.setData(DRAG_TYPE, String(id));
        event.dataTransfer.effectAllowed = 'move';
        activateTab(id);
    };
    const onDragOver = (event: DragEvent) => {
        if (event.dataTransfer.types.includes(DRAG_TYPE)) event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
        event.preventDefault();
        moveTab(Number(event.dataTransfer.getData(DRAG_TYPE)), index);
    };

    return (
        <div
            className={styles.tab}
            data-active={active}
            draggable
            onDragStart={onDragStart}
            onDragOver={onDragOver}
            onDrop={onDrop}
        >
            <button
                ref={button}
                type="button"
                role="tab"
                id={`tab-${id}`}
                aria-selected={active}
                aria-controls={`panel-${id}`}
                tabIndex={active ? 0 : -1}
                title={tab.cwd || shell}
                className={styles.select}
                onClick={() => selectTab(id)}
            >
                <span className={styles.shell}>
                    {icon && <ProfileIcon name={icon} />}
                    {shell}
                </span>
                {label && <span className={styles.label}>{label}</span>}
            </button>
            <IconButton
                icon={X}
                label={`Close ${shell} tab`}
                tabIndex={active ? 0 : -1}
                className={styles.close}
                onClick={() => void requestCloseTab(id)}
            />
        </div>
    );
}
