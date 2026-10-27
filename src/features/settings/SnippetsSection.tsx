import { WarningCircle } from '@phosphor-icons/react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { SelectField, type SelectOption } from '@/components/ui/SelectField';
import { TextField } from '@/components/ui/TextField';
import { ToggleField } from '@/components/ui/ToggleField';
import type { Snippet } from '@/lib/ipc';
import { askConfirm } from '@/stores/confirm';
import { saveSnippets, useSettingsValue } from '@/stores/settings';
import { useShells } from '@/stores/shells';
import styles from './SettingsDialog.module.css';

const EMPTY: Snippet = { name: '', command: '', shell: 'any', cwd: '', run: false };

/** Settings → Snippets: saved commands for the command palette. Add, edit, delete. */
export function SnippetsSection() {
    const snippets = useSettingsValue(settings => settings.snippets);
    const shells = useShells(state => state.shells);
    /** `null`: a new snippet; a number: the one being edited; `undefined`: not editing. */
    const [editing, setEditing] = useState<number | null | undefined>(undefined);
    const [draft, setDraft] = useState<Snippet>(EMPTY);
    const [error, setError] = useState<string | null>(null);

    const shellName = (id: string) =>
        id === 'any' ? 'Any shell' : (shells.find(shell => shell.id === id)?.name ?? id);

    const edit = (index: number | null) => {
        setDraft((index === null ? undefined : snippets[index]) ?? EMPTY);
        setEditing(index);
        setError(null);
    };
    const stop = () => {
        setEditing(undefined);
        setError(null);
    };

    const save = async () => {
        const name = draft.name.trim();
        const problem = !name
            ? 'Give the snippet a name.'
            : !draft.command.trim()
              ? 'Type the command it runs.'
              : snippets.some((s, i) => s.name === name && i !== editing)
                ? `A snippet named ${name} already exists.`
                : null;
        if (problem) {
            setError(problem);
            return;
        }
        const snippet = { ...draft, name, cwd: draft.cwd.trim() };
        const next =
            editing === null || editing === undefined
                ? [...snippets, snippet]
                : snippets.map((s, i) => (i === editing ? snippet : s));
        try {
            await saveSnippets(next);
            stop();
        } catch (reason: unknown) {
            setError(String(reason));
        }
    };

    const remove = async (snippet: Snippet) => {
        const ok = await askConfirm({
            title: `Delete snippet ${snippet.name}?`,
            body: `${snippet.command} leaves the command palette.`,
            confirmLabel: `Delete ${snippet.name}`,
        });
        if (!ok) return;
        await saveSnippets(snippets.filter(s => s !== snippet)).catch((reason: unknown) =>
            setError(String(reason)),
        );
    };

    const shellOptions: SelectOption<string>[] = [
        { value: 'any', label: 'Any shell (the current pane)' },
        ...shells.map(shell => ({ value: shell.id, label: shell.name })),
        ...(draft.shell !== 'any' && !shells.some(s => s.id === draft.shell)
            ? [{ value: draft.shell, label: `${draft.shell} (not found)` }]
            : []),
    ];
    const set = (patch: Partial<Snippet>) => setDraft(current => ({ ...current, ...patch }));

    return (
        <section className={styles.section} aria-labelledby="settings-snippets">
            <h3 id="settings-snippets" className={styles.heading}>
                Snippets
            </h3>
            <p className={styles.note}>
                Saved commands, run from the command palette. In a pane running the snippet's shell
                they're pasted; otherwise a new tab opens in that shell and runs them. Nothing runs
                on its own.
            </p>

            {snippets.length > 0 && (
                <ul className={styles.profiles}>
                    {snippets.map((snippet, index) => (
                        <li key={snippet.name} className={styles.profile}>
                            <div>
                                <p className={styles.profileName}>{snippet.name}</p>
                                <p className={styles.note}>
                                    {shellName(snippet.shell)} · <code>{snippet.command}</code>
                                </p>
                            </div>
                            <div className={styles.profileActions}>
                                <Button onClick={() => edit(index)}>Edit</Button>
                                <Button onClick={() => void remove(snippet)}>Delete</Button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            {editing === undefined ? (
                <Button onClick={() => edit(null)}>Add a snippet</Button>
            ) : (
                <div className={styles.editor}>
                    <TextField label="Name" value={draft.name} onChange={name => set({ name })} />
                    <TextField
                        label="Command"
                        value={draft.command}
                        multiline
                        placeholder="git status"
                        onChange={command => set({ command })}
                    />
                    <SelectField
                        label="Shell"
                        value={draft.shell}
                        options={shellOptions}
                        onChange={shell => set({ shell })}
                    />
                    <TextField
                        label="Start folder"
                        description="For the new tab it opens in another shell. ~ is your home folder; empty starts there."
                        value={draft.cwd}
                        placeholder="~/code"
                        onChange={cwd => set({ cwd })}
                    />
                    <ToggleField
                        label="Press Enter after pasting"
                        description="In a new tab it always runs."
                        checked={draft.run}
                        onChange={run => set({ run })}
                    />
                    {error && (
                        <div role="alert" className={styles.alert}>
                            <Icon icon={WarningCircle} />
                            <p>{error}</p>
                        </div>
                    )}
                    <div className={styles.profileActions}>
                        <Button onClick={stop}>Cancel</Button>
                        <Button variant="primary" onClick={() => void save()}>
                            {editing === null ? 'Add snippet' : 'Save snippet'}
                        </Button>
                    </div>
                </div>
            )}
        </section>
    );
}
