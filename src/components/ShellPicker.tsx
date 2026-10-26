import { useId, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { selectTab } from '@/features/tabs/actions';
import type { DetectedShell } from '@/lib/ipc';
import { closeShellPicker, useShells } from '@/stores/shells';
import { openTab, useTabs } from '@/stores/tabs';
import styles from './ShellPicker.module.css';

const matches = (shell: DetectedShell, query: string) =>
    [shell.name, shell.version ?? '', shell.path].some(text => text.toLowerCase().includes(query));

/** Drops focus back into the terminal it came from. */
function cancel() {
    closeShellPicker();
    selectTab(useTabs.getState().activeId);
}

/** The new-tab dropdown: type to filter, arrow keys to move, Enter to open. Mounted only while
 * open, so each opening starts with an empty filter. */
export function ShellPicker() {
    const shells = useShells(state => state.shells);
    const loading = useShells(state => state.loading);
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(0);
    const id = useId();

    const found = shells.filter(shell => matches(shell, query.trim().toLowerCase()));
    const index = Math.min(active, found.length - 1);
    const optionId = (i: number) => `${id}-option-${i}`;

    const open = (shell: DetectedShell) => {
        closeShellPicker();
        openTab(shell.id);
    };

    const onKeyDown = (event: KeyboardEvent) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step && found.length > 0) {
            event.preventDefault();
            setActive((index + step + found.length) % found.length);
        } else if (event.key === 'Enter') {
            event.preventDefault();
            const shell = found[index];
            if (shell) open(shell);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            cancel();
        }
    };

    // clicking anywhere else closes it
    const onBlur = (event: FocusEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget)) closeShellPicker();
    };

    return (
        <div className={styles.picker} onBlur={onBlur}>
            <label htmlFor={`${id}-filter`} className={styles.label}>
                Open a shell
            </label>
            <input
                id={`${id}-filter`}
                className={styles.filter}
                role="combobox"
                aria-expanded={found.length > 0}
                aria-controls={`${id}-list`}
                aria-activedescendant={found.length > 0 ? optionId(index) : undefined}
                autoComplete="off"
                spellCheck={false}
                autoFocus
                value={query}
                onChange={event => {
                    setQuery(event.target.value);
                    setActive(0);
                }}
                onKeyDown={onKeyDown}
            />
            {found.length > 0 ? (
                <ul id={`${id}-list`} role="listbox" aria-label="Shells" className={styles.list}>
                    {found.map((shell, i) => (
                        <li
                            key={shell.id}
                            id={optionId(i)}
                            role="option"
                            aria-selected={i === index}
                            className={styles.option}
                            title={shell.path}
                            // keeps focus in the filter, so the click isn't a blur
                            onMouseDown={event => event.preventDefault()}
                            onMouseMove={() => setActive(i)}
                            onClick={() => open(shell)}
                        >
                            <span className={styles.name}>{shell.name}</span>
                            {shell.version && (
                                <span className={styles.version}>{shell.version}</span>
                            )}
                            <span className={styles.path}>{shell.path}</span>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className={styles.note} role="status">
                    {loading
                        ? 'Looking for shells…'
                        : shells.length === 0
                          ? 'No shells found. Rescan in Shells.'
                          : `No shells match "${query.trim()}"`}
                </p>
            )}
        </div>
    );
}
