import { WarningCircle } from '@phosphor-icons/react';
import { useState } from 'react';
import { PROFILE_ICONS, ProfileIcon } from '@/components/ProfileIcon';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { SelectField, type SelectOption } from '@/components/ui/SelectField';
import { TextField } from '@/components/ui/TextField';
import type { Profile } from '@/lib/ipc';
import { askConfirm } from '@/stores/confirm';
import { saveProfiles, useSnapshot } from '@/stores/settings';
import { useShells } from '@/stores/shells';
import styles from './SettingsDialog.module.css';

/** The editor's text form of a profile: arguments and env as typed. */
type Draft = Omit<Profile, 'args' | 'env'> & { args: string; env: string };

const EMPTY: Draft = { name: '', shell: '', args: '', cwd: '', env: '', theme: '', icon: '' };

const toDraft = (profile: Profile): Draft => ({
    ...profile,
    args: profile.args.join(' '),
    env: Object.entries(profile.env)
        .map(([key, value]) => `${key}=${value}`)
        .join('\n'),
});

/** `NAME=value` per line; the first bad line is the error. */
function parseEnv(text: string): { env: Record<string, string>; error?: string } {
    const env: Record<string, string> = {};
    for (const line of text.split('\n').map(l => l.trim())) {
        if (!line) continue;
        const at = line.indexOf('=');
        if (at < 1) return { env, error: `"${line}" isn't NAME=value.` };
        env[line.slice(0, at)] = line.slice(at + 1);
    }
    return { env };
}

const ICON_OPTIONS: SelectOption<string>[] = [
    { value: '', label: 'None' },
    ...Object.keys(PROFILE_ICONS).map(name => ({ value: name, label: name })),
];

/** Settings → Profiles: list, add, edit and delete. Folder rules are edited in config.toml and
 * listed under the profile they pick. */
export function ProfilesSection() {
    const { settings, themes } = useSnapshot();
    const shells = useShells(state => state.shells);
    const { profiles, folder_rules: rules } = settings;
    /** `null`: a new profile; a number: the profile being edited; `undefined`: not editing. */
    const [editing, setEditing] = useState<number | null | undefined>(undefined);
    const [draft, setDraft] = useState<Draft>(EMPTY);
    const [error, setError] = useState<string | null>(null);

    const edit = (index: number | null) => {
        const profile = index === null ? undefined : profiles[index];
        setDraft(profile ? toDraft(profile) : EMPTY);
        setEditing(index);
        setError(null);
    };
    const stop = () => {
        setEditing(undefined);
        setError(null);
    };

    const save = async () => {
        const name = draft.name.trim();
        const { env, error: envError } = parseEnv(draft.env);
        const taken = profiles.some((p, i) => p.name === name && i !== editing);
        const problem = !name
            ? 'Give the profile a name.'
            : taken
              ? `A profile named ${name} already exists.`
              : envError;
        if (problem) {
            setError(problem);
            return;
        }
        const profile: Profile = {
            ...draft,
            name,
            cwd: draft.cwd.trim(),
            args: draft.args.split(/\s+/).filter(Boolean),
            env,
        };
        const oldName = editing === null || editing === undefined ? null : profiles[editing]?.name;
        const next =
            editing === null || editing === undefined
                ? [...profiles, profile]
                : profiles.map((p, i) => (i === editing ? profile : p));
        // a renamed profile keeps its folder rules
        const nextRules = rules.map(rule =>
            oldName !== null && rule.profile === oldName ? { ...rule, profile: name } : rule,
        );
        try {
            await saveProfiles(next, nextRules);
            stop();
        } catch (reason: unknown) {
            setError(String(reason));
        }
    };

    const remove = async (profile: Profile) => {
        const used = rules.filter(rule => rule.profile === profile.name);
        const ok = await askConfirm({
            title: `Delete profile ${profile.name}?`,
            body:
                used.length > 0
                    ? `Its folder rules go too: ${used.map(rule => rule.path).join(', ')}. Open tabs keep running.`
                    : 'Open tabs that use it keep running.',
            confirmLabel: `Delete ${profile.name}`,
        });
        if (!ok) return;
        try {
            await saveProfiles(
                profiles.filter(p => p !== profile),
                rules.filter(rule => rule.profile !== profile.name),
            );
        } catch (reason: unknown) {
            setError(String(reason));
        }
    };

    const shellOptions: SelectOption<string>[] = [
        { value: '', label: 'Default shell' },
        ...shells.map(shell => ({ value: shell.id, label: shell.name })),
        ...(draft.shell && !shells.some(s => s.id === draft.shell)
            ? [{ value: draft.shell, label: `${draft.shell} (not found)` }]
            : []),
    ];
    const themeOptions: SelectOption<string>[] = [
        { value: '', label: "Same as the app's terminal theme" },
        ...themes.map(theme => ({ value: theme.id, label: theme.name })),
    ];
    const set = (patch: Partial<Draft>) => setDraft(current => ({ ...current, ...patch }));

    return (
        <section className={styles.section} aria-labelledby="settings-profiles">
            <h3 id="settings-profiles" className={styles.heading}>
                Profiles
            </h3>
            <p className={styles.note}>
                A shell with its own arguments, folder, environment, theme and icon. The shell
                picker lists profiles first; folder rules in config.toml pick one for new tabs.
            </p>

            {profiles.length > 0 && (
                <ul className={styles.profiles}>
                    {profiles.map((profile, index) => {
                        const used = rules.filter(rule => rule.profile === profile.name);
                        return (
                            <li key={profile.name} className={styles.profile}>
                                <div>
                                    <p className={styles.profileName}>
                                        <ProfileIcon name={profile.icon} />
                                        {profile.name}
                                    </p>
                                    <p className={styles.note}>
                                        {shells.find(s => s.id === profile.shell)?.name ??
                                            (profile.shell || 'Default shell')}
                                        {profile.cwd && ` in ${profile.cwd}`}
                                        {used.length > 0 &&
                                            ` · new tabs in ${used.map(r => r.path).join(', ')}`}
                                    </p>
                                </div>
                                <div className={styles.profileActions}>
                                    <Button onClick={() => edit(index)}>Edit</Button>
                                    <Button onClick={() => void remove(profile)}>Delete</Button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}

            {editing === undefined ? (
                <Button onClick={() => edit(null)}>Add a profile</Button>
            ) : (
                <div className={styles.editor}>
                    <TextField label="Name" value={draft.name} onChange={name => set({ name })} />
                    <SelectField
                        label="Shell"
                        value={draft.shell}
                        options={shellOptions}
                        onChange={shell => set({ shell })}
                    />
                    <TextField
                        label="Arguments"
                        description="Separated by spaces. Empty keeps the shell's own."
                        value={draft.args}
                        placeholder="-NoLogo"
                        onChange={args => set({ args })}
                    />
                    <TextField
                        label="Start folder"
                        description="~ is your home folder. Empty starts there."
                        value={draft.cwd}
                        placeholder="~/work"
                        onChange={cwd => set({ cwd })}
                    />
                    <TextField
                        label="Environment"
                        description="One NAME=value per line."
                        value={draft.env}
                        multiline
                        onChange={env => set({ env })}
                    />
                    <SelectField
                        label="Terminal theme"
                        value={draft.theme}
                        options={themeOptions}
                        onChange={theme => set({ theme })}
                    />
                    <SelectField
                        label="Icon"
                        value={draft.icon}
                        options={ICON_OPTIONS}
                        onChange={icon => set({ icon })}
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
                            {editing === null ? 'Add profile' : 'Save profile'}
                        </Button>
                    </div>
                </div>
            )}
        </section>
    );
}
