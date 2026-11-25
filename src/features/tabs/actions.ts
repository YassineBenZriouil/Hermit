import { terminalFor } from '@/features/terminal/registry';
import { closeWindow, ptyForegroundProcess } from '@/lib/ipc';
import type { CommandId } from '@/lib/keybindings';
import { neighbour, paneIds, type FocusDirection, type SplitDirection } from '@/lib/splitTree';
import { askConfirm, type ConfirmRequest } from '@/stores/confirm';
import { openSettings } from '@/stores/settings';
import { checkUpdates } from '@/stores/updates';
import { copyDiagnostics } from '@/features/settings/copyDiagnostics';
import { showLayoutDialog } from '@/stores/layouts';
import { openPalette } from '@/stores/palette';
import { detectShells, openShellPicker, openShellsPanel } from '@/stores/shells';
import {
    activateTab,
    activePane,
    arrangeGrid,
    cycleTab,
    focusPane,
    getPane,
    getTab,
    moveTab,
    openTab,
    removePane,
    removeTab,
    splitPane,
    toggleZoom,
    unzoom,
    useTabs,
    type PaneLaunch,
    type TerminalPane,
} from '@/stores/tabs';

const MAX_PROCESS_LABEL = 60;

const activeId = () => useTabs.getState().activeId;

/** Focuses a pane's terminal once React has shown it (a hidden terminal can't take focus). */
const focusTerminal = (paneId: number) => requestAnimationFrame(() => terminalFor(paneId)?.focus());

/** Focuses tab `tabId`'s focused pane. */
const focusTab = (tabId: number) => {
    const tab = getTab(tabId);
    if (tab) focusTerminal(tab.focusedPaneId);
};

export function selectTab(id: number) {
    activateTab(id);
    focusTab(id);
}

const shorten = (command: string) =>
    command.length > MAX_PROCESS_LABEL ? `${command.slice(0, MAX_PROCESS_LABEL - 1)}…` : command;

/** What closing a pane would stop, as a sentence; `null` when nothing would be lost. */
async function runningIn(pane: TerminalPane): Promise<string | null> {
    if (pane.sessionId === null) return null;
    if (pane.install) return `Installing ${pane.install.shellName} with ${pane.install.manager}`;
    const running = await ptyForegroundProcess(pane.sessionId).catch(() => null);
    return running ? shorten(running) : null;
}

/** Closes a pane, asking first when a program other than the shell (or an install) is running
 * in it. The sibling takes the space; the tab closes with its last pane, the window with its
 * last tab. */
export async function requestClosePane(paneId: number) {
    const pane = getPane(paneId);
    if (!pane) return;
    const running = await runningIn(pane);
    const single = getTab(pane.tabId)?.layout.kind === 'leaf';
    const what = single ? 'tab' : 'pane';
    if (running) {
        const ok = await askConfirm({
            title: `Close ${what}?`,
            body: `${running} is still running. Closing the ${what} stops it.`,
            confirmLabel: `Close ${what}`,
        });
        if (!ok) {
            focusTerminal(paneId);
            return;
        }
    }
    const next = removePane(paneId);
    if (next !== null) focusTerminal(next);
    else afterTabClosed();
}

/** Closes a pane without asking, for the control API. Unlike the user closing the last pane,
 * the window stays: an agent ending its terminals shouldn't quit Hermit. */
export function closePaneNow(paneId: number) {
    const next = removePane(paneId);
    if (next !== null) return;
    if (useTabs.getState().tabs.length === 0) openTab();
}

/** Shows pane `paneId`: activates its tab, makes it the focused pane and focuses its terminal. */
export function showPane(paneId: number) {
    const pane = getPane(paneId);
    if (!pane) return;
    activateTab(pane.tabId);
    focusPane(paneId);
    focusTerminal(paneId);
}

/** Closes a tab with all its panes, asking first when any of them runs a program. */
export async function requestCloseTab(tabId: number) {
    const tab = getTab(tabId);
    if (!tab) return;
    const panes = paneIds(tab.layout)
        .map(getPane)
        .filter((pane): pane is TerminalPane => pane !== undefined);
    const running = (await Promise.all(panes.map(runningIn))).filter(Boolean);
    if (running.length > 0) {
        const request: ConfirmRequest = {
            title: 'Close tab?',
            body:
                running.length === 1
                    ? `${running[0]} is still running. Closing the tab stops it.`
                    : `${running.length} programs are still running in this tab's panes. Closing the tab stops them.`,
            confirmLabel: 'Close tab',
        };
        if (!(await askConfirm(request))) {
            focusTab(tabId);
            return;
        }
    }
    removeTab(tabId);
    afterTabClosed();
}

function afterTabClosed() {
    if (useTabs.getState().tabs.length === 0) void closeWindow();
    else focusTab(activeId());
}

/** A new tab: in the focused pane's folder, where a folder rule may pick the profile. */
export function newTab(launch: PaneLaunch = {}) {
    const startCwd = activePane()?.cwd || null;
    const id = openTab({ startCwd, folderRules: !launch.shellId && !launch.profile, ...launch });
    focusTab(id);
}

/** What a split of `pane` runs: the same profile or shell, in the same folder. An install pane
 * splits into Hermit's default shell. */
function sameAs(pane: TerminalPane): PaneLaunch {
    const startCwd = pane.cwd || pane.startCwd;
    if (pane.install) return { startCwd };
    return pane.profile ? { profile: pane.profile, startCwd } : { shellId: pane.shellId, startCwd };
}

/** Splits the active tab's focused pane; `launch` runs a different shell ("Split with…"). */
export function splitFocused(direction: SplitDirection, launch?: PaneLaunch) {
    const pane = activePane();
    if (!pane) return;
    const startCwd = pane.cwd || pane.startCwd;
    focusTerminal(splitPane(pane.id, direction, launch ? { startCwd, ...launch } : sameAs(pane)));
}

function moveFocus(direction: FocusDirection) {
    const tab = getTab(activeId());
    if (!tab) return;
    unzoom(tab.id);
    const next = neighbour(tab.layout, tab.focusedPaneId, direction);
    if (next === null) return;
    focusPane(next);
    focusTerminal(next);
}

function moveActive(delta: number) {
    const { tabs, activeId: id } = useTabs.getState();
    moveTab(id, tabs.findIndex(tab => tab.id === id) + delta);
}

const focusedPaneId = () => activePane()?.id ?? -1;

export function runCommand(command: CommandId) {
    switch (command) {
        case 'newTab':
            newTab();
            return;
        case 'closePane':
            void requestClosePane(focusedPaneId());
            return;
        case 'splitRight':
            splitFocused('row');
            return;
        case 'splitDown':
            splitFocused('column');
            return;
        case 'focusLeft':
            moveFocus('left');
            return;
        case 'focusRight':
            moveFocus('right');
            return;
        case 'focusUp':
            moveFocus('up');
            return;
        case 'focusDown':
            moveFocus('down');
            return;
        case 'zoomPane':
            toggleZoom(activeId());
            focusTab(activeId());
            return;
        case 'arrangeGrid':
            arrangeGrid(activeId());
            focusTab(activeId());
            return;
        case 'nextTab':
            focusTab(cycleTab(1));
            return;
        case 'previousTab':
            focusTab(cycleTab(-1));
            return;
        case 'moveTabLeft':
            moveActive(-1);
            return;
        case 'moveTabRight':
            moveActive(1);
            return;
        case 'copy':
            terminalFor(focusedPaneId())?.copy();
            return;
        case 'paste':
            terminalFor(focusedPaneId())?.paste();
            return;
        case 'find':
            terminalFor(focusedPaneId())?.openFind();
            return;
        case 'openSettings':
            openSettings();
            return;
        case 'openShells':
            openShellsPanel();
            return;
        case 'pickShell':
            openShellPicker();
            return;
        case 'openPalette':
            openPalette();
            return;
        case 'rescanShells':
            void detectShells(true);
            return;
        case 'saveLayout':
            showLayoutDialog({ mode: 'save' });
            return;
        case 'openLayout':
            showLayoutDialog({ mode: 'open' });
            return;
        case 'checkForUpdates':
            void checkUpdates(false);
            return;
        case 'copyDiagnostics':
            void copyDiagnostics();
            return;
        default: {
            const tab = useTabs.getState().tabs[Number(command.replace('goToTab', '')) - 1];
            if (tab) selectTab(tab.id);
        }
    }
}
