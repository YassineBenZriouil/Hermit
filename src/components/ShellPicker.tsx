import { useId, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { ProfileIcon } from '@/components/ProfileIcon';
import { newTab, selectTab, splitFocused } from '@/features/tabs/actions';
import { isMac } from '@/lib/keybindings';
import { useSettingsValue } from '@/stores/settings';
import { closeShellPicker, useShells } from '@/stores/shells';
import { useTabs, type PaneLaunch } from '@/stores/tabs';
import styles from './ShellPicker.module.css';

/** A row of the picker: a profile, or a detected shell. */
type Choice = { key: string; name: string; detail: string; icon: string; launch: PaneLaunch };

const SPLIT_KEY = isMac ? '⌘' : 'Ctrl';
/** ⌘ / Ctrl with Enter or a click: "Split with…" instead of a new tab. */
const wantsSplit = (event: KeyboardEvent | MouseEvent) => (isMac ? event.metaKey : event.ctrlKey);

/** Drops focus back into the terminal it came from. */
function cancel() {
    closeShellPicker();
    selectTab(useTabs.getState().activeId);
}

/** The new-tab dropdown: profiles first, then shells. Type to filter, arrow keys to move, Enter
 * to open in a new tab, ⌘ / Ctrl + Enter to split the current pane with it. Mounted only while
 * open, so each opening starts with an empty filter. */
export function ShellPicker() {
    const shells = useShells(state => state.shells);
    const loading = useShells(state => state.loading);
    const profiles = useSettingsValue(settings => settings.profiles);
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(0);
    const id = useId();

    const choices: Choice[] = [
        ...profiles.map(profile => ({
            key: `profile:${profile.name}`,
            name: profile.name,
            detail: `Profile · ${shells.find(s => s.id === profile.shell)?.name ?? (profile.shell || 'default shell')}`,
            icon: profile.icon,
            launch: { profile: profile.name },
        })),
        ...shells.map(shell => ({
            key: shell.id,
            name: shell.name,
            detail: [shell.version, shell.path].filter(Boolean).join(' · '),
            icon: '',
            launch: { shellId: shell.id },
        })),
    ];
    const filter = query.trim().toLowerCase();
    const found = choices.filter(choice =>
        [choice.name, choice.detail].some(text => text.toLowerCase().includes(filter)),
    );
    const index = Math.min(active, found.length - 1);
    const optionId = (i: number) => `${id}-option-${i}`;

    const open = (choice: Choice, split: boolean) => {
        closeShellPicker();
        if (split) splitFocused('row', choice.launch);
        else newTab(choice.launch);
    };

    const onKeyDown = (event: KeyboardEvent) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step && found.length > 0) {
            event.preventDefault();
            setActive((index + step + found.length) % found.length);
        } else if (event.key === 'Enter') {
            event.preventDefault();
            const choice = found[index];
            if (choice) open(choice, wantsSplit(event));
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
                aria-describedby={`${id}-hint`}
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
                    {found.map((choice, i) => (
                        <li
                            key={choice.key}
                            id={optionId(i)}
                            role="option"
                            aria-selected={i === index}
                            className={styles.option}
                            title={choice.detail}
                            // keeps focus in the filter, so the click isn't a blur
                            onMouseDown={event => event.preventDefault()}
                            onMouseMove={() => setActive(i)}
                            onClick={event => open(choice, wantsSplit(event))}
                        >
                            <span className={styles.name}>
                                {choice.icon && <ProfileIcon name={choice.icon} />}
                                {choice.name}
                            </span>
                            <span className={styles.path}>{choice.detail}</span>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className={styles.note} role="status">
                    {loading
                        ? 'Looking for shells…'
                        : choices.length === 0
                          ? 'No shells found. Rescan in Shells.'
                          : `No shells or profiles match "${query.trim()}"`}
                </p>
            )}
            <p id={`${id}-hint`} className={styles.note}>
                Enter opens a new tab. {SPLIT_KEY}+Enter or {SPLIT_KEY}+click: Split with…, next to
                the current pane.
            </p>
        </div>
    );
}
