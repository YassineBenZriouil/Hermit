/** What app-level commands (shortcuts, tab actions) can ask of a pane's terminal. */
export type TerminalHandle = {
    copy: () => void;
    paste: () => void;
    openFind: () => void;
    focus: () => void;
    /** Pastes `text` as the shell expects a paste (bracketed when it asked), then presses Enter
     * when `run` is set. */
    insert: (text: string, run: boolean) => void;
};

const handles = new Map<number, TerminalHandle>();

/** Registers the terminal of pane `paneId`; returns the unregister function. */
export function registerTerminal(paneId: number, handle: TerminalHandle) {
    handles.set(paneId, handle);
    return () => {
        if (handles.get(paneId) === handle) handles.delete(paneId);
    };
}

export const terminalFor = (paneId: number) => handles.get(paneId);
