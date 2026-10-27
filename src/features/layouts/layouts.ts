import { layoutLoad, layoutSave, type Layout, type LayoutNode } from '@/lib/ipc';
import { paneIds, type SplitNode } from '@/lib/splitTree';
import { showLayoutDialog } from '@/stores/layouts';
import { openLayoutTabs, useTabs } from '@/stores/tabs';

/** Saved while `terminal.restore_last_layout` is on and opened at the next start. */
export const LAST_SESSION = 'Last session';

/** The open tabs as a layout: split trees, shells or profiles, folders and titles. An install
 * pane is saved as the default shell (an install never reruns by itself). */
function captureLayout(): Layout {
    const { tabs, panes, activeId } = useTabs.getState();
    const save = (node: SplitNode): LayoutNode => {
        if (node.kind === 'split') {
            const { direction, ratio, a, b } = node;
            return { kind: 'split', direction, ratio, a: save(a), b: save(b) };
        }
        const pane = panes[node.paneId];
        const installing = Boolean(pane?.install);
        return {
            kind: 'pane',
            shell: installing || pane?.profile ? '' : (pane?.shellId ?? ''),
            profile: installing ? '' : (pane?.profile ?? ''),
            cwd: pane?.cwd || pane?.startCwd || '',
            title: pane?.title ?? '',
        };
    };
    return {
        tabs: tabs.map(tab => ({
            tree: save(tab.layout),
            focused: Math.max(0, paneIds(tab.layout).indexOf(tab.focusedPaneId)),
        })),
        active: Math.max(
            0,
            tabs.findIndex(tab => tab.id === activeId),
        ),
    };
}

export const saveLayout = (name: string) => layoutSave(name, captureLayout());

/** Opens a saved layout as new tabs with new shells. What was missing on this machine opened
 * with defaults and is listed, never skipped silently. */
export async function openLayout(name: string, replace = false) {
    const { layout, problems } = await layoutLoad(name);
    openLayoutTabs(layout, replace);
    if (problems.length > 0) showLayoutDialog({ mode: 'problems', name, problems });
}

/** `openLayout`, with a failure shown in the layout dialog (never only in a toast). */
export async function openLayoutOrReport(name: string) {
    try {
        await openLayout(name);
    } catch (reason: unknown) {
        showLayoutDialog({ mode: 'problems', name, problems: [String(reason)], failed: true });
    }
}
