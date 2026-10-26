import { terminalFor } from '@/features/terminal/registry';
import { closeWindow, ptyForegroundProcess } from '@/lib/ipc';
import type { CommandId } from '@/lib/keybindings';
import { askConfirm } from '@/stores/confirm';
import { openSettings } from '@/stores/settings';
import { openShellPicker, openShellsPanel } from '@/stores/shells';
import { activateTab, cycleTab, getTab, moveTab, openTab, removeTab, useTabs } from '@/stores/tabs';

const MAX_PROCESS_LABEL = 60;

const activeId = () => useTabs.getState().activeId;

/** Focuses a tab's terminal once React has shown it (a hidden terminal can't take focus). */
const focusTerminal = (id: number) => requestAnimationFrame(() => terminalFor(id)?.focus());

export function selectTab(id: number) {
    activateTab(id);
    focusTerminal(id);
}

const shorten = (command: string) =>
    command.length > MAX_PROCESS_LABEL ? `${command.slice(0, MAX_PROCESS_LABEL - 1)}…` : command;

/** Closes a tab, asking first when a program other than the shell is running in it. The window
 * closes with its last tab. */
export async function requestCloseTab(id: number) {
    const sessionId = getTab(id)?.sessionId;
    const running =
        sessionId == null ? null : await ptyForegroundProcess(sessionId).catch(() => null);
    if (running) {
        const ok = await askConfirm({
            title: 'Close tab?',
            body: `${shorten(running)} is still running. Closing the tab stops it.`,
            confirmLabel: 'Close tab',
        });
        if (!ok) {
            focusTerminal(id);
            return;
        }
    }
    if (removeTab(id) === 0) void closeWindow();
    else focusTerminal(activeId());
}

function moveActive(delta: number) {
    const { tabs, activeId: id } = useTabs.getState();
    moveTab(id, tabs.findIndex(tab => tab.id === id) + delta);
}

export function runCommand(command: CommandId) {
    switch (command) {
        case 'newTab':
            openTab();
            return;
        case 'closeTab':
            void requestCloseTab(activeId());
            return;
        case 'nextTab':
            focusTerminal(cycleTab(1));
            return;
        case 'previousTab':
            focusTerminal(cycleTab(-1));
            return;
        case 'moveTabLeft':
            moveActive(-1);
            return;
        case 'moveTabRight':
            moveActive(1);
            return;
        case 'copy':
            terminalFor(activeId())?.copy();
            return;
        case 'paste':
            terminalFor(activeId())?.paste();
            return;
        case 'find':
            terminalFor(activeId())?.openFind();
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
        default: {
            const tab = useTabs.getState().tabs[Number(command.replace('goToTab', '')) - 1];
            if (tab) selectTab(tab.id);
        }
    }
}
