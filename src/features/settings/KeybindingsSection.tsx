import { WarningCircle } from '@phosphor-icons/react';
import { useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ACTIONS, type ActionDef } from '@/lib/actions';
import {
    formatShortcut,
    isMac,
    parseShortcut,
    sameShortcut,
    shortcutFromEvent,
    shortcutLabel,
    shortcutOf,
} from '@/lib/keybindings';
import { saveShortcut, useSettingsValue } from '@/stores/settings';
import styles from './SettingsDialog.module.css';

/** "Go to tab 1 to 9" is one row; the other actions each get theirs. */
const EDITABLE = (ACTIONS as readonly ActionDef[]).filter(
    action => !action.id.startsWith('goToTab'),
);

/** A recorded shortcut waiting on a conflict answer. */
type Pending = { action: ActionDef; shortcut: string; takenBy: ActionDef };

/** Settings → Keyboard shortcuts: every action from the action table, with Change (record the
 * next key press), Reset to the default, and a warning that names the action already using it. */
export function KeybindingsSection() {
    const overrides = useSettingsValue(settings => settings.keybindings);
    const [recording, setRecording] = useState<string | null>(null);
    const [pending, setPending] = useState<Pending | null>(null);
    const [error, setError] = useState<string | null>(null);
    const unknown = Object.keys(overrides).filter(id => !ACTIONS.some(a => a.id === id));

    const save = (action: string, shortcut: string | null) =>
        saveShortcut(action, shortcut).catch((reason: unknown) => setError(String(reason)));

    const onRecordKey = (action: ActionDef, event: KeyboardEvent) => {
        event.preventDefault();
        event.stopPropagation(); // Esc mustn't close Settings, and no shortcut may run
        if (event.key === 'Escape') {
            setRecording(null);
            return;
        }
        const text = shortcutFromEvent(event.nativeEvent);
        const shortcut = text && parseShortcut(text);
        if (!text || !shortcut) return;
        // a bare key would be taken from every shell; function keys are the exception
        if (!shortcut.meta && !shortcut.ctrl && !shortcut.alt && !/^F\d+$/.test(event.code)) {
            setError(
                `Use ${isMac ? '⌘, ⌃ or ⌥' : 'Ctrl or Alt'} in a shortcut, so the key still reaches the shell.`,
            );
            return;
        }
        setError(null);
        setRecording(null);
        const takenBy = (ACTIONS as readonly ActionDef[]).find(other => {
            const current = shortcutOf(other);
            return other.id !== action.id && current !== null && sameShortcut(current, shortcut);
        });
        if (takenBy) setPending({ action, shortcut: text, takenBy });
        else void save(action.id, text);
    };

    // the other action loses the shortcut, so a key press never means two things
    const takeShortcut = async ({ action, shortcut, takenBy }: Pending) => {
        setPending(null);
        await save(takenBy.id, '');
        await save(action.id, shortcut);
    };

    return (
        <section className={styles.section} aria-labelledby="settings-shortcuts">
            <h3 id="settings-shortcuts" className={styles.heading}>
                Keyboard shortcuts
            </h3>
            {error && (
                <div role="alert" className={styles.alert}>
                    <Icon icon={WarningCircle} />
                    <p>{error}</p>
                </div>
            )}
            {unknown.length > 0 && (
                <p className={styles.note}>
                    config.toml sets shortcuts for actions Hermit doesn't have: {unknown.join(', ')}
                    .
                </p>
            )}
            <table className={styles.shortcuts}>
                <tbody>
                    {EDITABLE.map(action => {
                        const current = shortcutOf(action);
                        const isRecording = recording === action.id;
                        return (
                            <tr key={action.id}>
                                <th scope="row">{action.title}</th>
                                <td>
                                    <kbd>{current ? formatShortcut(current) : 'None'}</kbd>
                                </td>
                                <td className={styles.shortcutActions}>
                                    <Button
                                        aria-label={
                                            isRecording
                                                ? `Press the new shortcut for ${action.title}, or Esc to cancel`
                                                : `Change the shortcut for ${action.title}`
                                        }
                                        onClick={() => setRecording(action.id)}
                                        onKeyDown={event => {
                                            if (isRecording) onRecordKey(action, event);
                                        }}
                                        onBlur={() => isRecording && setRecording(null)}
                                    >
                                        {isRecording ? 'Press keys…' : 'Change'}
                                    </Button>
                                    {action.id in overrides && (
                                        <Button
                                            aria-label={`Reset the shortcut for ${action.title}`}
                                            onClick={() => void save(action.id, null)}
                                        >
                                            Reset
                                        </Button>
                                    )}
                                </td>
                            </tr>
                        );
                    })}
                    <tr>
                        <th scope="row">Go to tab 1 to 9</th>
                        <td>
                            <kbd>
                                {shortcutLabel('goToTab1')} to {shortcutLabel('goToTab9')}
                            </kbd>
                        </td>
                        <td />
                    </tr>
                </tbody>
            </table>
            {pending && (
                <div role="alert" className={styles.alert}>
                    <Icon icon={WarningCircle} />
                    <div>
                        <p>
                            {formatShortcut(parseShortcut(pending.shortcut) ?? {})} is already used
                            by {pending.takenBy.title}. Using it for {pending.action.title} removes
                            it from {pending.takenBy.title}.
                        </p>
                        <div className={styles.profileActions}>
                            <Button onClick={() => setPending(null)}>Keep the old one</Button>
                            <Button variant="primary" onClick={() => void takeShortcut(pending)}>
                                Use it for {pending.action.title}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}
