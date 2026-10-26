/** What app-level commands (shortcuts, tab actions) can ask of a tab's terminal. */
export type TerminalHandle = {
    copy: () => void;
    paste: () => void;
    openFind: () => void;
    focus: () => void;
};

const handles = new Map<number, TerminalHandle>();

/** Registers the terminal of tab `tabId`; returns the unregister function. */
export function registerTerminal(tabId: number, handle: TerminalHandle) {
    handles.set(tabId, handle);
    return () => {
        if (handles.get(tabId) === handle) handles.delete(tabId);
    };
}

export const terminalFor = (tabId: number) => handles.get(tabId);
