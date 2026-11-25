import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { InstallPlan, Layout, LayoutNode, SessionId } from '@/lib/ipc';
import {
    gridColumns,
    gridTree,
    leaf,
    paneIds,
    removePane as removeFromTree,
    setRatio,
    splitPane as splitTree,
    type SplitDirection,
    type SplitNode,
    type SplitPath,
} from '@/lib/splitTree';

/** One terminal in a tab. */
export type TerminalPane = {
    id: number;
    tabId: number;
    /** `null` while the shell is starting or after it exited. */
    sessionId: SessionId | null;
    /** The shell this pane runs: a detected shell's id or a path; `null` until a default-shell
     * pane has started, so a restart runs the same shell. */
    shellId: string | null;
    /** The profile it runs (by name); a restart starts the same profile. */
    profile: string | null;
    shellName: string;
    /** Set by the program through OSC 0 / 2; empty when it never set one. */
    title: string;
    /** Set through the control API; shown instead of `title` when not empty. */
    name: string;
    /** A session the control API started, which this pane shows instead of starting its own
     * (cleared once attached, so a restart starts a shell). */
    attachSession: SessionId | null;
    /** From OSC 7 when the shell reports it (docs/SHELL_INTEGRATION.md). */
    cwd: string;
    cols: number;
    rows: number;
    /** Set when the pane runs a shell install instead of a shell. */
    install: InstallPlan | null;
    /** Folder it starts in (a split opens where its pane was); `null` is the home folder or the
     * profile's folder. */
    startCwd: string | null;
    /** A folder rule may pick the profile (new tabs only, not an explicit pick or a split). */
    folderRules: boolean;
    /** A snippet to run once the shell starts (then cleared, so a restart doesn't rerun it). */
    input: string | null;
};

export type Tab = {
    id: number;
    layout: SplitNode;
    focusedPaneId: number;
    /** The pane shown full size, or `null`. */
    zoomedPaneId: number | null;
    /** Panes kept as a grid of equal cells: re-arranged when one is added or closed. */
    grid: boolean;
};

/** What a new pane runs; every field optional (Hermit's default shell). */
export type PaneLaunch = Partial<
    Pick<
        TerminalPane,
        | 'shellId'
        | 'profile'
        | 'install'
        | 'startCwd'
        | 'folderRules'
        | 'input'
        | 'title'
        | 'name'
        | 'attachSession'
        | 'shellName'
    >
>;

type TabsState = { tabs: Tab[]; panes: Record<number, TerminalPane>; activeId: number };

/** `panes` without the ids in `gone`. */
const without = (panes: Record<number, TerminalPane>, gone: Set<number>) =>
    Object.fromEntries(Object.entries(panes).filter(([key]) => !gone.has(Number(key))));

let nextTabId = 1;
let nextPaneId = 1;

const createPane = (tabId: number, launch: PaneLaunch): TerminalPane => ({
    id: nextPaneId++,
    tabId,
    sessionId: null,
    shellId: launch.shellId ?? null,
    profile: launch.profile ?? null,
    shellName: launch.shellName ?? '',
    title: launch.title ?? '',
    name: launch.name ?? '',
    attachSession: launch.attachSession ?? null,
    cwd: '',
    cols: 0,
    rows: 0,
    install: launch.install ?? null,
    startCwd: launch.startCwd ?? null,
    folderRules: launch.folderRules ?? false,
    input: launch.input ?? null,
});

function createTab(launch: PaneLaunch): { tab: Tab; pane: TerminalPane } {
    const id = nextTabId++;
    const pane = createPane(id, launch);
    return {
        tab: { id, layout: leaf(pane.id), focusedPaneId: pane.id, zoomedPaneId: null, grid: false },
        pane,
    };
}

const first = createTab({ folderRules: true });

export const useTabs = create<TabsState>(() => ({
    tabs: [first.tab],
    panes: { [first.pane.id]: first.pane },
    activeId: first.tab.id,
}));

/** Tab ids in order; re-renders only when tabs are added, removed or moved. */
export const useTabIds = () => useTabs(useShallow(state => state.tabs.map(tab => tab.id)));

export const getTab = (id: number) => useTabs.getState().tabs.find(tab => tab.id === id);
export const getPane = (id: number) => useTabs.getState().panes[id];

/** The pane showing session `sessionId`. */
export const paneForSession = (sessionId: SessionId) =>
    Object.values(useTabs.getState().panes).find(pane => pane.sessionId === sessionId);

/** The focused pane of tab `tabId`. */
export const useFocusedPane = (tabId: number) =>
    useTabs(state => {
        const tab = state.tabs.find(t => t.id === tabId);
        return tab ? state.panes[tab.focusedPaneId] : undefined;
    });

/** The focused pane of the active tab. */
export function activePane(): TerminalPane | undefined {
    const { tabs, panes, activeId } = useTabs.getState();
    const tab = tabs.find(t => t.id === activeId);
    return tab ? panes[tab.focusedPaneId] : undefined;
}

/** Opens a tab with one pane running `launch`, the active one unless `activate` is false.
 * Returns the tab id. */
export function openTab(launch: PaneLaunch = {}, activate = true): number {
    const { tab, pane } = createTab(launch);
    useTabs.setState(state => ({
        tabs: [...state.tabs, tab],
        panes: { ...state.panes, [pane.id]: pane },
        activeId: activate ? tab.id : state.activeId,
    }));
    return tab.id;
}

/** A saved tree as a split tree with new panes (new shells, nothing of the old processes). */
function buildTree(node: LayoutNode, tabId: number, panes: TerminalPane[]): SplitNode {
    if (node.kind === 'split') {
        return {
            kind: 'split',
            direction: node.direction,
            ratio: node.ratio,
            a: buildTree(node.a, tabId, panes),
            b: buildTree(node.b, tabId, panes),
        };
    }
    const pane = createPane(tabId, {
        shellId: node.shell || null,
        profile: node.profile || null,
        startCwd: node.cwd || null,
        title: node.title,
    });
    panes.push(pane);
    return leaf(pane.id);
}

/** Opens a saved layout's tabs, after the open ones or (`replace`, at launch) instead of them. */
export function openLayoutTabs(layout: Layout, replace: boolean) {
    const panes: TerminalPane[] = [];
    const tabs: Tab[] = layout.tabs.map(saved => {
        const id = nextTabId++;
        const tree = buildTree(saved.tree, id, panes);
        const ids = paneIds(tree);
        const focusedPaneId = ids[saved.focused] ?? ids[0] ?? 0;
        return { id, layout: tree, focusedPaneId, zoomedPaneId: null, grid: false };
    });
    const active = tabs[layout.active] ?? tabs[0];
    if (!active) return;
    const created = Object.fromEntries(panes.map(pane => [pane.id, pane]));
    useTabs.setState(state => ({
        tabs: replace ? tabs : [...state.tabs, ...tabs],
        panes: replace ? created : { ...state.panes, ...created },
        activeId: active.id,
    }));
}

/** Removes the tab and its panes, and activates its neighbour. Returns how many tabs are left. */
export function removeTab(id: number): number {
    const { tabs, panes, activeId } = useTabs.getState();
    const index = tabs.findIndex(tab => tab.id === id);
    const tab = tabs[index];
    if (!tab) return tabs.length;
    const rest = tabs.filter(t => t.id !== id);
    const neighbour = rest[Math.min(index, rest.length - 1)];
    const gone = new Set(paneIds(tab.layout));
    useTabs.setState({
        tabs: rest,
        panes: without(panes, gone),
        activeId: id === activeId && neighbour ? neighbour.id : activeId,
    });
    return rest.length;
}

function updateTabLayout(id: number, patch: Partial<Omit<Tab, 'id'>>) {
    useTabs.setState(state => ({
        tabs: state.tabs.map(tab => (tab.id === id ? { ...tab, ...patch } : tab)),
    }));
}

/** Splits `paneId` and (unless `focus` is false) focuses the new pane. Returns the new pane's
 * id. */
export function splitPane(
    paneId: number,
    direction: SplitDirection,
    launch: PaneLaunch,
    focus = true,
): number {
    const source = getPane(paneId);
    const tab = source && getTab(source.tabId);
    if (!tab) return paneId;
    const pane = createPane(tab.id, launch);
    useTabs.setState(state => ({
        panes: { ...state.panes, [pane.id]: pane },
        tabs: state.tabs.map(t =>
            t.id === tab.id
                ? {
                      ...t,
                      layout: splitTree(t.layout, paneId, pane.id, direction),
                      focusedPaneId: focus ? pane.id : t.focusedPaneId,
                      zoomedPaneId: null,
                      grid: false,
                  }
                : t,
        ),
    }));
    return pane.id;
}

/** Removes a pane; its sibling takes the space and the focus. Returns the pane focused next, or
 * `null` when it was the tab's last pane (the tab is then removed too). */
export function removePane(paneId: number): number | null {
    const pane = getPane(paneId);
    const tab = pane && getTab(pane.tabId);
    if (!tab) return null;
    const rest = removeFromTree(tab.layout, paneId);
    const layout = rest && tab.grid ? asGrid(paneIds(rest)) : rest;
    if (!layout) {
        removeTab(tab.id);
        return null;
    }
    const remaining = paneIds(layout);
    const focused = tab.focusedPaneId === paneId ? (remaining[0] ?? paneId) : tab.focusedPaneId;
    useTabs.setState(state => {
        const panes = without(state.panes, new Set([paneId]));
        return {
            panes,
            tabs: state.tabs.map(t =>
                t.id === tab.id ? { ...t, layout, focusedPaneId: focused, zoomedPaneId: null } : t,
            ),
        };
    });
    return focused;
}

/** Width / height of the area tabs are drawn in, near enough for picking a grid's shape. */
const areaAspect = () => window.innerWidth / Math.max(1, window.innerHeight);

const asGrid = (ids: number[], columns?: number) =>
    gridTree(ids, columns ?? gridColumns(ids.length, areaAspect()));

/** Arranges tab `tabId`'s panes as a grid of equal cells (`columns` wide, else the shape that
 * suits the window) and keeps it one as panes come and go. */
export function arrangeGrid(tabId: number, columns?: number) {
    const tab = getTab(tabId);
    if (tab) {
        updateTabLayout(tabId, {
            layout: asGrid(paneIds(tab.layout), columns),
            zoomedPaneId: null,
            grid: true,
        });
    }
}

/** Adds a pane running `launch` to tab `tabId` and arranges the tab as a grid, focusing the new
 * pane unless `focus` is false. Returns the new pane's id. */
export function addToGrid(tabId: number, launch: PaneLaunch, focus = true): number | null {
    const tab = getTab(tabId);
    if (!tab) return null;
    const pane = createPane(tabId, launch);
    const layout = asGrid([...paneIds(tab.layout), pane.id]);
    useTabs.setState(state => ({
        panes: { ...state.panes, [pane.id]: pane },
        tabs: state.tabs.map(t =>
            t.id === tabId
                ? {
                      ...t,
                      layout,
                      focusedPaneId: focus ? pane.id : t.focusedPaneId,
                      zoomedPaneId: null,
                      grid: true,
                  }
                : t,
        ),
    }));
    return pane.id;
}

/** Marks `paneId` as its tab's focused pane; skipped when it already is. */
export function focusPane(paneId: number) {
    const pane = getPane(paneId);
    const tab = pane && getTab(pane.tabId);
    if (tab && tab.focusedPaneId !== paneId) updateTabLayout(tab.id, { focusedPaneId: paneId });
}

/** Shows the focused pane full size, or all panes again. */
export function toggleZoom(tabId: number) {
    const tab = getTab(tabId);
    if (!tab || paneIds(tab.layout).length < 2) return;
    updateTabLayout(tabId, { zoomedPaneId: tab.zoomedPaneId === null ? tab.focusedPaneId : null });
}

export function unzoom(tabId: number) {
    if (getTab(tabId)?.zoomedPaneId != null) updateTabLayout(tabId, { zoomedPaneId: null });
}

export function resizeSplit(tabId: number, path: SplitPath, ratio: number) {
    const tab = getTab(tabId);
    if (tab) updateTabLayout(tabId, { layout: setRatio(tab.layout, path, ratio) });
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

/** Merges `patch` into a pane; skipped when nothing changes, so subscribers don't re-render. */
export function updatePane(id: number, patch: Partial<Omit<TerminalPane, 'id' | 'tabId'>>) {
    const pane = getPane(id);
    if (!pane) return;
    const changed = (Object.keys(patch) as (keyof typeof patch)[]).some(
        key => pane[key] !== patch[key],
    );
    if (!changed) return;
    useTabs.setState(state => ({ panes: { ...state.panes, [id]: { ...pane, ...patch } } }));
}
