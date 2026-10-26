// Every keyboard shortcut in the app, in one table (PHASES.md phase 4). On Windows and Linux the
// Ctrl+Shift forms leave plain Ctrl keys (Ctrl+C, Ctrl+W…) to the shell.

export const isMac = navigator.userAgent.includes('Mac');

type Digit = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type CommandId =
    | 'newTab'
    | 'closeTab'
    | 'nextTab'
    | 'previousTab'
    | 'moveTabLeft'
    | 'moveTabRight'
    | 'copy'
    | 'paste'
    | 'find'
    | 'openSettings'
    | 'openShells'
    | 'pickShell'
    | `goToTab${Digit}`;

/** `key` is compared with `KeyboardEvent.key` (letters, so it follows the layout), `code` with
 * `KeyboardEvent.code` (punctuation and digits, whose `key` changes with Shift). */
type Shortcut = {
    key?: string;
    code?: string;
    meta?: boolean;
    ctrl?: boolean;
    shift?: boolean;
    alt?: boolean;
};

type Binding = { command: CommandId; mac: Shortcut; other: Shortcut };

const digits: Digit[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const bindings: Binding[] = [
    {
        command: 'newTab',
        mac: { key: 't', meta: true },
        other: { key: 't', ctrl: true, shift: true },
    },
    {
        command: 'closeTab',
        mac: { key: 'w', meta: true },
        other: { key: 'w', ctrl: true, shift: true },
    },
    { command: 'nextTab', mac: { code: 'Tab', ctrl: true }, other: { code: 'Tab', ctrl: true } },
    {
        command: 'previousTab',
        mac: { code: 'Tab', ctrl: true, shift: true },
        other: { code: 'Tab', ctrl: true, shift: true },
    },
    {
        command: 'moveTabLeft',
        mac: { code: 'BracketLeft', meta: true, shift: true },
        other: { code: 'PageUp', ctrl: true, shift: true },
    },
    {
        command: 'moveTabRight',
        mac: { code: 'BracketRight', meta: true, shift: true },
        other: { code: 'PageDown', ctrl: true, shift: true },
    },
    {
        command: 'copy',
        mac: { key: 'c', meta: true },
        other: { key: 'c', ctrl: true, shift: true },
    },
    {
        command: 'paste',
        mac: { key: 'v', meta: true },
        other: { key: 'v', ctrl: true, shift: true },
    },
    {
        command: 'find',
        mac: { key: 'f', meta: true },
        other: { key: 'f', ctrl: true, shift: true },
    },
    {
        command: 'openShells',
        mac: { key: 's', meta: true, shift: true },
        other: { key: 's', ctrl: true, shift: true },
    },
    // Ctrl+Shift+T is already New tab off macOS; Ctrl+Shift+Space matches Windows Terminal
    {
        command: 'pickShell',
        mac: { key: 't', meta: true, shift: true },
        other: { code: 'Space', ctrl: true, shift: true },
    },
    {
        command: 'openSettings',
        mac: { code: 'Comma', meta: true },
        other: { code: 'Comma', ctrl: true },
    },
    ...digits.map((digit): Binding => ({
        command: `goToTab${digit}`,
        mac: { code: `Digit${digit}`, meta: true },
        other: { code: `Digit${digit}`, alt: true },
    })),
];

const shortcutOf = (binding: Binding) => (isMac ? binding.mac : binding.other);

const matches = (shortcut: Shortcut, event: KeyboardEvent) =>
    (shortcut.key ? event.key.toLowerCase() === shortcut.key : event.code === shortcut.code) &&
    event.metaKey === Boolean(shortcut.meta) &&
    event.ctrlKey === Boolean(shortcut.ctrl) &&
    event.shiftKey === Boolean(shortcut.shift) &&
    event.altKey === Boolean(shortcut.alt);

export function commandFor(event: KeyboardEvent): CommandId | null {
    return bindings.find(binding => matches(shortcutOf(binding), event))?.command ?? null;
}

const keyNames: Record<string, string> = {
    Comma: ',',
    BracketLeft: '[',
    BracketRight: ']',
    PageUp: 'PgUp',
    PageDown: 'PgDn',
    Space: 'Space',
};

/** Human label for a command's shortcut on this OS, such as `⌘T` or `Ctrl+Shift+T`. */
export function shortcutLabel(command: CommandId): string {
    const binding = bindings.find(b => b.command === command);
    if (!binding) return '';
    const shortcut = shortcutOf(binding);
    const key =
        shortcut.key?.toUpperCase() ??
        keyNames[shortcut.code ?? ''] ??
        shortcut.code?.replace('Digit', '') ??
        '';
    if (isMac) {
        return `${shortcut.ctrl ? '⌃' : ''}${shortcut.alt ? '⌥' : ''}${shortcut.shift ? '⇧' : ''}${shortcut.meta ? '⌘' : ''}${key}`;
    }
    return [shortcut.ctrl && 'Ctrl', shortcut.alt && 'Alt', shortcut.shift && 'Shift', key]
        .filter(Boolean)
        .join('+');
}

/** Links in terminal output open only with ⌘ (macOS) or Ctrl held, so plain clicks can select text. */
export const linkModifierHeld = (event: MouseEvent) => (isMac ? event.metaKey : event.ctrlKey);

const commandTitles: Record<Exclude<CommandId, `goToTab${Digit}`>, string> = {
    newTab: 'New tab',
    closeTab: 'Close tab',
    nextTab: 'Next tab',
    previousTab: 'Previous tab',
    moveTabLeft: 'Move tab left',
    moveTabRight: 'Move tab right',
    copy: 'Copy',
    paste: 'Paste',
    find: 'Find',
    openSettings: 'Settings',
    openShells: 'Shells',
    pickShell: 'Open a shell in a new tab',
};

/** Every shortcut as `{ title, keys }`, for the read-only list in Settings. */
export function shortcutList(): { title: string; keys: string }[] {
    const rows = (Object.keys(commandTitles) as (keyof typeof commandTitles)[]).map(command => ({
        title: commandTitles[command],
        keys: shortcutLabel(command),
    }));
    return [
        ...rows,
        {
            title: 'Go to tab 1 to 9',
            keys: `${shortcutLabel('goToTab1')} to ${shortcutLabel('goToTab9')}`,
        },
    ];
}
