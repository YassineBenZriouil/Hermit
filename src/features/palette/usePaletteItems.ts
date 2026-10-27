import { useEffect, useState } from 'react';
import { openLayoutOrReport } from '@/features/layouts/layouts';
import { runSnippet } from '@/features/snippets/runSnippet';
import { newTab, runCommand, selectTab, splitFocused } from '@/features/tabs/actions';
import { ACTIONS, type CommandId } from '@/lib/actions';
import { layoutList } from '@/lib/ipc';
import { shortcutLabel } from '@/lib/keybindings';
import { setSetting, useSettingsValue, useSnapshot } from '@/stores/settings';
import { openInstall, useShells } from '@/stores/shells';
import { useTabs } from '@/stores/tabs';

export type PaletteItem = {
    /** Stable across openings, for "recently used". */
    key: string;
    title: string;
    detail?: string;
    shortcut?: string;
    run: () => void;
};

/** Everything the palette can run: the action table, then one item per shell, profile, theme,
 * installable shell, snippet, saved layout and open tab, from live state. */
export function usePaletteItems(): PaletteItem[] {
    const shells = useShells(state => state.shells);
    const installable = useShells(state => state.installable);
    const { themes } = useSnapshot();
    const profiles = useSettingsValue(settings => settings.profiles);
    const snippets = useSettingsValue(settings => settings.snippets);
    const tabs = useTabs(state => state.tabs);
    const panes = useTabs(state => state.panes);
    const [layouts, setLayouts] = useState<string[]>([]);

    // the palette mounts this on open, so the list is fresh each time
    useEffect(() => {
        void layoutList().then(setLayouts, () => setLayouts([]));
    }, []);

    const shellName = (id: string) =>
        id === 'any' ? 'any shell' : (shells.find(shell => shell.id === id)?.name ?? id);

    return [
        ...ACTIONS.filter(action => !('palette' in action) || action.palette !== false).map(
            (action): PaletteItem => ({
                key: `action:${action.id}`,
                title: action.title,
                shortcut: shortcutLabel(action.id),
                run: () => runCommand(action.id),
            }),
        ),
        ...profiles.flatMap((profile): PaletteItem[] => [
            {
                key: `tab-profile:${profile.name}`,
                title: `New tab: ${profile.name}`,
                detail: `Profile · ${profile.shell ? shellName(profile.shell) : 'default shell'}`,
                run: () => newTab({ profile: profile.name }),
            },
            {
                key: `split-profile:${profile.name}`,
                title: `Split right with ${profile.name}`,
                detail: 'Profile',
                run: () => splitFocused('row', { profile: profile.name }),
            },
        ]),
        ...shells.flatMap((shell): PaletteItem[] => [
            {
                key: `tab-shell:${shell.id}`,
                title: `New tab: ${shell.name}`,
                detail: shell.path,
                run: () => newTab({ shellId: shell.id }),
            },
            {
                key: `split-shell:${shell.id}`,
                title: `Split right with ${shell.name}`,
                detail: shell.path,
                run: () => splitFocused('row', { shellId: shell.id }),
            },
        ]),
        ...snippets.map((snippet): PaletteItem => ({
            key: `snippet:${snippet.name}`,
            title: `Run snippet: ${snippet.name}`,
            detail: `${shellName(snippet.shell)} · ${snippet.command}`,
            run: () => runSnippet(snippet),
        })),
        {
            key: 'theme:',
            title: 'Theme: follow light and dark',
            run: () => setSetting('appearance', 'terminal_theme', ''),
        },
        ...themes.map((theme): PaletteItem => ({
            key: `theme:${theme.id}`,
            title: `Theme: ${theme.name}`,
            detail: theme.mode === 'dark' ? 'Dark' : 'Light',
            run: () => setSetting('appearance', 'terminal_theme', theme.id),
        })),
        ...installable.map((plan): PaletteItem => ({
            key: `install:${plan.shellId}`,
            title: `Install ${plan.shellName}`,
            detail: `via ${plan.manager} · ${plan.license}`,
            run: () => openInstall(plan),
        })),
        ...layouts.map((name): PaletteItem => ({
            key: `layout:${name}`,
            title: `Open layout: ${name}`,
            run: () => void openLayoutOrReport(name),
        })),
        ...tabs.map((tab, index): PaletteItem => {
            const pane = panes[tab.focusedPaneId];
            return {
                key: `go-tab:${index}`,
                title: `Go to tab ${index + 1}: ${pane?.shellName || 'shell'}`,
                detail: pane?.cwd,
                shortcut: index < 9 ? shortcutLabel(`goToTab${index + 1}` as CommandId) : undefined,
                run: () => selectTab(tab.id),
            };
        }),
    ];
}
