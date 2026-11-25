// Every app action, in one table (PHASES.md phase 9): id, title and default shortcut per OS.
// Keybindings (`lib/keybindings.ts`), Settings and the command palette all read it; handlers
// are in `features/tabs/actions.ts` (`runCommand`). On Windows and Linux the Ctrl+Shift forms
// leave plain Ctrl keys (Ctrl+C, Ctrl+W…) to the shell.

type Digit = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

/** `key` is compared with `KeyboardEvent.key` (letters, so it follows the layout), `code` with
 * `KeyboardEvent.code` (punctuation, digits, arrows, and every recorded shortcut). */
export type Shortcut = {
    key?: string;
    code?: string;
    meta?: boolean;
    ctrl?: boolean;
    shift?: boolean;
    alt?: boolean;
};

export type ActionDef = {
    id: string;
    title: string;
    mac?: Shortcut;
    other?: Shortcut;
    /** Listed in the command palette (default true). */
    palette?: boolean;
};

const digits: Digit[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export const ACTIONS = [
    {
        id: 'openPalette',
        title: 'Command palette',
        palette: false,
        mac: { key: 'p', meta: true, shift: true },
        other: { key: 'p', ctrl: true, shift: true },
    },
    {
        id: 'newTab',
        title: 'New tab',
        mac: { key: 't', meta: true },
        other: { key: 't', ctrl: true, shift: true },
    },
    // Ctrl+Shift+T is already New tab off macOS; Ctrl+Shift+Space matches Windows Terminal
    {
        id: 'pickShell',
        title: 'Open a shell in a new tab…',
        mac: { key: 't', meta: true, shift: true },
        other: { code: 'Space', ctrl: true, shift: true },
    },
    // closes the focused pane; with the tab's last pane, the tab
    {
        id: 'closePane',
        title: 'Close pane (the tab, with its last pane)',
        mac: { key: 'w', meta: true },
        other: { key: 'w', ctrl: true, shift: true },
    },
    {
        id: 'splitRight',
        title: 'Split right',
        mac: { code: 'KeyD', meta: true },
        other: { code: 'KeyD', ctrl: true, shift: true },
    },
    {
        id: 'splitDown',
        title: 'Split down',
        mac: { code: 'KeyD', meta: true, shift: true },
        other: { code: 'KeyD', ctrl: true, shift: true, alt: true },
    },
    // Alt+arrows off macOS, as in Windows Terminal
    {
        id: 'focusLeft',
        title: 'Focus the pane on the left',
        mac: { code: 'ArrowLeft', meta: true, alt: true },
        other: { code: 'ArrowLeft', alt: true },
    },
    {
        id: 'focusRight',
        title: 'Focus the pane on the right',
        mac: { code: 'ArrowRight', meta: true, alt: true },
        other: { code: 'ArrowRight', alt: true },
    },
    {
        id: 'focusUp',
        title: 'Focus the pane above',
        mac: { code: 'ArrowUp', meta: true, alt: true },
        other: { code: 'ArrowUp', alt: true },
    },
    {
        id: 'focusDown',
        title: 'Focus the pane below',
        mac: { code: 'ArrowDown', meta: true, alt: true },
        other: { code: 'ArrowDown', alt: true },
    },
    {
        id: 'zoomPane',
        title: 'Zoom the pane (or show all panes)',
        mac: { code: 'Enter', meta: true, shift: true },
        other: { code: 'Enter', ctrl: true, shift: true },
    },
    // no default shortcut: rare, and agents arrange their grids through the control API
    { id: 'arrangeGrid', title: 'Arrange panes in a grid' },
    {
        id: 'nextTab',
        title: 'Next tab',
        mac: { code: 'Tab', ctrl: true },
        other: { code: 'Tab', ctrl: true },
    },
    {
        id: 'previousTab',
        title: 'Previous tab',
        mac: { code: 'Tab', ctrl: true, shift: true },
        other: { code: 'Tab', ctrl: true, shift: true },
    },
    {
        id: 'moveTabLeft',
        title: 'Move tab left',
        mac: { code: 'BracketLeft', meta: true, shift: true },
        other: { code: 'PageUp', ctrl: true, shift: true },
    },
    {
        id: 'moveTabRight',
        title: 'Move tab right',
        mac: { code: 'BracketRight', meta: true, shift: true },
        other: { code: 'PageDown', ctrl: true, shift: true },
    },
    {
        id: 'copy',
        title: 'Copy',
        mac: { key: 'c', meta: true },
        other: { key: 'c', ctrl: true, shift: true },
    },
    {
        id: 'paste',
        title: 'Paste',
        mac: { key: 'v', meta: true },
        other: { key: 'v', ctrl: true, shift: true },
    },
    {
        id: 'find',
        title: 'Find',
        mac: { key: 'f', meta: true },
        other: { key: 'f', ctrl: true, shift: true },
    },
    {
        id: 'openShells',
        title: 'Shells',
        mac: { key: 's', meta: true, shift: true },
        other: { key: 's', ctrl: true, shift: true },
    },
    { id: 'rescanShells', title: 'Rescan shells' },
    { id: 'saveLayout', title: 'Save layout…' },
    { id: 'openLayout', title: 'Open layout…' },
    { id: 'checkForUpdates', title: 'Check for updates' },
    { id: 'copyDiagnostics', title: 'Copy diagnostics' },
    {
        id: 'openSettings',
        title: 'Settings',
        mac: { code: 'Comma', meta: true },
        other: { code: 'Comma', ctrl: true },
    },
    ...digits.map(digit => ({
        id: `goToTab${digit}` as const,
        title: `Go to tab ${digit}`,
        palette: false,
        mac: { code: `Digit${digit}`, meta: true },
        other: { code: `Digit${digit}`, alt: true },
    })),
] as const satisfies readonly ActionDef[];

export type CommandId = (typeof ACTIONS)[number]['id'];
