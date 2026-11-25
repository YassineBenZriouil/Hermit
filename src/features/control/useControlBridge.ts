import { useEffect } from 'react';
import { closePaneNow, showPane } from '@/features/tabs/actions';
import {
    controlRespond,
    controlSync,
    onControlRequest,
    type ControlRequest,
    type WorkspaceView,
} from '@/lib/ipc';
import { paneIds } from '@/lib/splitTree';
import {
    activePane,
    addToGrid,
    arrangeGrid,
    getPane,
    openTab,
    paneForSession,
    splitPane,
    updatePane,
    useTabs,
    type PaneLaunch,
} from '@/stores/tabs';

/** Waits for a burst of store changes (output setting titles) to settle before reporting. */
const SYNC_DELAY_MS = 100;

/** The tabs and panes in the shape the control API lists them. */
function workspaceView(): WorkspaceView {
    const { tabs, panes, activeId } = useTabs.getState();
    return {
        activeTab: activeId,
        tabs: tabs.map(tab => ({
            id: tab.id,
            focusedPane: tab.focusedPaneId,
            panes: paneIds(tab.layout)
                .map(id => panes[id])
                .filter(pane => pane !== undefined)
                .map(pane => ({
                    id: pane.id,
                    sessionId: pane.sessionId ?? pane.attachSession,
                    title: pane.title,
                    name: pane.name,
                    cwd: pane.cwd,
                })),
        })),
    };
}

function paneOf(sessionId: number) {
    const pane = paneForSession(sessionId);
    if (!pane) throw new Error(`no pane shows session ${sessionId}`);
    return pane;
}

/** The pane a new terminal goes next to: `target` (which must show), else the caller's own
 * pane, else the focused one. */
function anchorPane(target: number | null, caller: number | null) {
    if (target !== null) return paneOf(target);
    const own = caller === null ? undefined : paneForSession(caller);
    const pane = own ?? activePane();
    if (!pane) throw new Error('there is no pane to put it next to');
    return pane;
}

type OpenRequest = Extract<ControlRequest, { op: 'open' }>;

function open(request: OpenRequest): number {
    const launch: PaneLaunch = {
        attachSession: request.sessionId,
        shellName: request.shellName,
        name: request.title ?? '',
    };
    if (request.placement === 'tab') {
        const tabId = openTab(launch, request.focus);
        return useTabs.getState().tabs.find(tab => tab.id === tabId)?.focusedPaneId ?? 0;
    }
    const anchor = anchorPane(request.target, request.caller);
    if (request.placement === 'grid') {
        const paneId = addToGrid(anchor.tabId, launch, request.focus);
        if (paneId === null) throw new Error('the tab to add to is gone');
        return paneId;
    }
    const direction = request.placement === 'right' ? 'row' : 'column';
    return splitPane(anchor.id, direction, launch, request.focus);
}

/** Applies one request; returns what the API reports back. */
function apply(request: ControlRequest): unknown {
    switch (request.op) {
        case 'open': {
            const paneId = open(request);
            if (request.focus) showPane(paneId);
            return { tabId: getPane(paneId)?.tabId ?? null, paneId };
        }
        case 'close':
            closePaneNow(paneOf(request.sessionId).id);
            return {};
        case 'focus': {
            const pane = paneOf(request.sessionId);
            showPane(pane.id);
            return { tabId: pane.tabId, paneId: pane.id };
        }
        case 'rename':
            updatePane(paneOf(request.sessionId).id, { name: request.name });
            return {};
        case 'arrange': {
            const own = request.sessionId === null ? undefined : paneForSession(request.sessionId);
            const tabId = own?.tabId ?? useTabs.getState().activeId;
            arrangeGrid(tabId, request.columns ?? undefined);
            return { tabId };
        }
    }
}

/** Connects the window to the control API: applies the layout changes it asks for and reports
 * the tabs and panes after every change (ARCHITECTURE.md §9). */
export function useControlBridge() {
    useEffect(() => {
        const unlisten = onControlRequest(request => {
            let answer: { result: unknown } | { error: string };
            try {
                answer = { result: apply(request) };
            } catch (error) {
                answer = { error: error instanceof Error ? error.message : String(error) };
            }
            void controlRespond(request.id, answer).catch(() => {});
        });

        let timer: ReturnType<typeof setTimeout> | undefined;
        // a failed sync only leaves `terminal.list` a moment behind
        const sync = () => void controlSync(workspaceView()).catch(() => {});
        const schedule = () => {
            clearTimeout(timer);
            timer = setTimeout(sync, SYNC_DELAY_MS);
        };
        sync();
        const unsubscribe = useTabs.subscribe(schedule);
        return () => {
            void unlisten.then(stop => stop());
            clearTimeout(timer);
            unsubscribe();
        };
    }, []);
}
