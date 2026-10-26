import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { SessionId } from '@/lib/ipc';

export type Tab = {
    id: number;
    /** `null` while the shell is starting or after it exited. */
    sessionId: SessionId | null;
    /** The shell this tab runs: a detected shell's id or a path; `null` until a default-shell tab
     * has started, so a restart runs the same shell. */
    shellId: string | null;
    shellName: string;
    /** Set by the program through OSC 0 / 2; empty when it never set one. */
    title: string;
    /** From OSC 7 when the shell reports it (docs/SHELL_INTEGRATION.md). */
    cwd: string;
    cols: number;
    rows: number;
};

type TabsState = { tabs: Tab[]; activeId: number };

let nextId = 1;
const createTab = (shellId: string | null = null): Tab => ({
    id: nextId++,
    sessionId: null,
    shellId,
    shellName: '',
    title: '',
    cwd: '',
    cols: 0,
    rows: 0,
});

const firstTab = createTab();

export const useTabs = create<TabsState>(() => ({ tabs: [firstTab], activeId: firstTab.id }));

/** Tab ids in order; re-renders only when tabs are added, removed or moved. */
export const useTabIds = () => useTabs(useShallow(state => state.tabs.map(tab => tab.id)));

export const getTab = (id: number) => useTabs.getState().tabs.find(tab => tab.id === id);

/** Opens a tab running `shellId`, or Hermit's default shell. */
export function openTab(shellId: string | null = null): number {
    const tab = createTab(shellId);
    useTabs.setState(state => ({ tabs: [...state.tabs, tab], activeId: tab.id }));
    return tab.id;
}

/** Removes the tab and activates its neighbour. Returns how many tabs are left. */
export function removeTab(id: number): number {
    const { tabs, activeId } = useTabs.getState();
    const index = tabs.findIndex(tab => tab.id === id);
    if (index === -1) return tabs.length;
    const rest = tabs.filter(tab => tab.id !== id);
    const neighbour = rest[Math.min(index, rest.length - 1)];
    useTabs.setState({
        tabs: rest,
        activeId: id === activeId && neighbour ? neighbour.id : activeId,
    });
    return rest.length;
}

export function activateTab(id: number) {
    useTabs.setState({ activeId: id });
}

/** Activates the tab `delta` steps away, wrapping around. Returns its id. */
export function cycleTab(delta: number): number {
    const { tabs, activeId } = useTabs.getState();
    const index = tabs.findIndex(tab => tab.id === activeId);
    const next = tabs[(index + delta + tabs.length) % tabs.length] ?? tabs[0];
    if (next) activateTab(next.id);
    return next?.id ?? activeId;
}

/** Moves a tab to `toIndex`, clamped to the ends of the list. */
export function moveTab(id: number, toIndex: number) {
    const { tabs } = useTabs.getState();
    const tab = tabs.find(t => t.id === id);
    if (!tab) return;
    const rest = tabs.filter(t => t.id !== id);
    const at = Math.max(0, Math.min(toIndex, rest.length));
    useTabs.setState({ tabs: [...rest.slice(0, at), tab, ...rest.slice(at)] });
}

/** Merges `patch` into a tab; skipped when nothing changes, so subscribers don't re-render. */
export function updateTab(id: number, patch: Partial<Omit<Tab, 'id'>>) {
    const tab = getTab(id);
    if (!tab) return;
    const changed = (Object.keys(patch) as (keyof typeof patch)[]).some(
        key => tab[key] !== patch[key],
    );
    if (!changed) return;
    useTabs.setState(state => ({
        tabs: state.tabs.map(t => (t.id === id ? { ...t, ...patch } : t)),
    }));
}
