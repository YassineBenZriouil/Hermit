import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import {
    configLoad,
    configSet,
    configSetProfiles,
    configSetSnippets,
    onConfigChanged,
    type ConfigSnapshot,
    type FolderRule,
    type Profile,
    type Settings,
    type Snippet,
    type ThemeInfo,
} from '@/lib/ipc';
import { setKeybindingOverrides } from '@/lib/keybindings';

type SettingsState = {
    /** `null` only until `initSettings` has run, which `main.tsx` awaits before rendering. */
    snapshot: ConfigSnapshot | null;
    /** Why the last save failed (shown in Settings). */
    saveError: string | null;
    open: boolean;
};

export const useSettings = create<SettingsState>(() => ({
    snapshot: null,
    saveError: null,
    open: false,
}));

function loaded(state: SettingsState): ConfigSnapshot {
    if (!state.snapshot) throw new Error('settings read before initSettings finished');
    return state.snapshot;
}

export const useSnapshot = () => useSettings(loaded);
export const useSettingsValue = <T>(select: (settings: Settings) => T) =>
    useSettings(state => select(loaded(state).settings));
export const currentSettings = () => loaded(useSettings.getState()).settings;

export const openSettings = () => useSettings.setState({ open: true });
export const closeSettings = () => useSettings.setState({ open: false });

/** Saves wait for typing or dragging to settle, then write config.toml once. */
const SAVE_DELAY_MS = 200;
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();

// shortcuts follow config.toml; the keybinding table reads them on every key press
useSettings.subscribe(state => {
    if (state.snapshot) setKeybindingOverrides(state.snapshot.settings.keybindings);
});

/** Loads config.toml and follows changes made to it on disk. */
export async function initSettings() {
    useSettings.setState({ snapshot: await configLoad() });
    await onConfigChanged(next =>
        useSettings.setState(state => ({
            // while a save is waiting, the local value is newer than the file
            snapshot:
                saveTimers.size > 0 && state.snapshot
                    ? { ...next, settings: state.snapshot.settings }
                    : next,
        })),
    );
}

/** Sections `setSetting` writes one field of; lists have their own saves (`saveProfiles`,
 * `saveSnippets`) and shortcuts theirs (`saveShortcut`). */
type FieldSection = 'appearance' | 'terminal' | 'app';

/** Applies a setting at once and saves it to config.toml shortly after. */
export function setSetting<S extends FieldSection, K extends keyof Settings[S] & string>(
    section: S,
    field: K,
    value: Settings[S][K] & (string | number | boolean),
) {
    const snapshot = loaded(useSettings.getState());
    useSettings.setState({
        snapshot: {
            ...snapshot,
            settings: {
                ...snapshot.settings,
                [section]: { ...snapshot.settings[section], [field]: value },
            },
        },
    });

    const key = `${section}.${field}`;
    clearTimeout(saveTimers.get(key));
    saveTimers.set(
        key,
        setTimeout(() => {
            void configSet(key, value)
                .then(saved => useSettings.setState({ snapshot: saved, saveError: null }))
                .catch(async (error: unknown) =>
                    useSettings.setState({
                        saveError: String(error),
                        snapshot: await configLoad(),
                    }),
                )
                .finally(() => saveTimers.delete(key));
        }, SAVE_DELAY_MS),
    );
}

/** Saves the whole profile list and folder rules. Rejects with Rust's message (validation, or a
 * config.toml with an error) and leaves the settings as they were. */
export async function saveProfiles(profiles: Profile[], folderRules: FolderRule[]) {
    const saved = await configSetProfiles(profiles, folderRules);
    useSettings.setState({ snapshot: saved, saveError: null });
}

export async function saveSnippets(snippets: Snippet[]) {
    const saved = await configSetSnippets(snippets);
    useSettings.setState({ snapshot: saved, saveError: null });
}

/** Sets an action's shortcut (`''`: none), or `null` to go back to its default. */
export async function saveShortcut(action: string, shortcut: string | null) {
    const saved = await configSet(`keybindings.${action}`, shortcut);
    useSettings.setState({ snapshot: saved, saveError: null });
}

const findProfile = (settings: Settings, name: string | null) =>
    name === null ? undefined : settings.profiles.find(profile => profile.name === name);

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const subscribeDark = (onChange: () => void) => {
    darkQuery.addEventListener('change', onChange);
    return () => darkQuery.removeEventListener('change', onChange);
};

const isDark = (mode: Settings['appearance']['mode'], osDark: boolean) =>
    mode === 'dark' || (mode === 'system' && osDark);

/** Whether the app is dark: the mode setting, or the OS when it's `system`. */
export function useDarkMode() {
    const mode = useSettingsValue(settings => settings.appearance.mode);
    const osDark = useSyncExternalStore(subscribeDark, () => darkQuery.matches);
    return isDark(mode, osDark);
}

const FOLLOW_THEMES = { light: 'hermit-paper', dark: 'hermit-graphite' } as const;

/** The profile's theme, else the picked terminal theme, else Paper / Graphite following the app's
 * mode (DESIGN.md §2). */
function resolveTheme(
    { settings, themes }: ConfigSnapshot,
    dark: boolean,
    profile: string | null,
): ThemeInfo {
    const profileTheme = findProfile(settings, profile)?.theme;
    const picked =
        themes.find(theme => theme.id === profileTheme) ??
        themes.find(theme => theme.id === settings.appearance.terminal_theme);
    const follow = themes.find(theme => theme.id === FOLLOW_THEMES[dark ? 'dark' : 'light']);
    // Rust always includes both built-ins, so `follow` is only missing if that changes
    const theme = picked ?? follow ?? themes[0];
    if (!theme) throw new Error('no terminal themes loaded');
    return theme;
}

/** The terminal theme for a pane running `profile` (`null`: no profile). */
export function useTerminalTheme(profile: string | null = null): ThemeInfo {
    return resolveTheme(useSnapshot(), useDarkMode(), profile);
}

/** The terminal theme right now, for code outside React renders. */
export function currentTerminalTheme(profile: string | null = null): ThemeInfo {
    const snapshot = loaded(useSettings.getState());
    return resolveTheme(
        snapshot,
        isDark(snapshot.settings.appearance.mode, darkQuery.matches),
        profile,
    );
}
