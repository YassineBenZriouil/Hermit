// Shortcuts: matching, labels and the user's overrides (`[keybindings]` in config.toml). The
// defaults are in the action table (`lib/actions.ts`).

import { ACTIONS, type ActionDef, type CommandId, type Shortcut } from './actions';

export type { CommandId } from './actions';

export const isMac = navigator.userAgent.includes('Mac');

/** Action id → shortcut text; set from the settings store whenever config.toml changes. */
let overrides: Record<string, string> = {};

export function setKeybindingOverrides(next: Record<string, string>) {
    overrides = next;
}

const MODIFIERS = { Cmd: 'meta', Ctrl: 'ctrl', Alt: 'alt', Shift: 'shift' } as const;

/** `Cmd+Shift+KeyD` → a shortcut on `KeyboardEvent.code`; `null` when it isn't one. */
export function parseShortcut(text: string): Shortcut | null {
    const parts = text.split('+').map(part => part.trim());
    const code = parts.pop();
    if (!code || code in MODIFIERS) return null;
    const shortcut: Shortcut = { code };
    for (const part of parts) {
        if (!(part in MODIFIERS)) return null;
        shortcut[MODIFIERS[part as keyof typeof MODIFIERS]] = true;
    }
    return shortcut;
}

/** A key press as shortcut text (`Cmd+Shift+KeyD`); `null` for a lone modifier key. */
export function shortcutFromEvent(event: KeyboardEvent): string | null {
    if (['Meta', 'Control', 'Alt', 'Shift'].includes(event.key)) return null;
    const mods = [
        event.metaKey && 'Cmd',
        event.ctrlKey && 'Ctrl',
        event.altKey && 'Alt',
        event.shiftKey && 'Shift',
    ].filter(Boolean);
    return [...mods, event.code].join('+');
}

/** The shortcut an action has now: the user's (empty: none), else its default on this OS. */
export function shortcutOf(action: ActionDef): Shortcut | null {
    const custom = overrides[action.id];
    if (custom !== undefined) return custom === '' ? null : parseShortcut(custom);
    return (isMac ? action.mac : action.other) ?? null;
}

const matches = (shortcut: Shortcut, event: KeyboardEvent) =>
    (shortcut.key ? event.key.toLowerCase() === shortcut.key : event.code === shortcut.code) &&
    event.metaKey === Boolean(shortcut.meta) &&
    event.ctrlKey === Boolean(shortcut.ctrl) &&
    event.shiftKey === Boolean(shortcut.shift) &&
    event.altKey === Boolean(shortcut.alt);

export function commandFor(event: KeyboardEvent): CommandId | null {
    return (
        ACTIONS.find(action => {
            const shortcut = shortcutOf(action);
            return shortcut !== null && matches(shortcut, event);
        })?.id ?? null
    );
}

const keyNames: Record<string, string> = {
    Comma: ',',
    Period: '.',
    Slash: '/',
    Semicolon: ';',
    Quote: "'",
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    Backslash: '\\',
    BracketLeft: '[',
    BracketRight: ']',
    PageUp: 'PgUp',
    PageDown: 'PgDn',
    Space: 'Space',
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Enter: isMac ? '↩' : 'Enter',
};

/** Human label for a shortcut on this OS, such as `⌘T` or `Ctrl+Shift+T`. */
export function formatShortcut(shortcut: Shortcut): string {
    const key =
        shortcut.key?.toUpperCase() ??
        keyNames[shortcut.code ?? ''] ??
        shortcut.code?.replace(/^(Digit|Key|Numpad)/, '') ??
        '';
    if (isMac) {
        return `${shortcut.ctrl ? '⌃' : ''}${shortcut.alt ? '⌥' : ''}${shortcut.shift ? '⇧' : ''}${shortcut.meta ? '⌘' : ''}${key}`;
    }
    return [
        shortcut.meta && 'Win',
        shortcut.ctrl && 'Ctrl',
        shortcut.alt && 'Alt',
        shortcut.shift && 'Shift',
        key,
    ]
        .filter(Boolean)
        .join('+');
}

/** Human label for an action's shortcut, or `''` when it has none. */
export function shortcutLabel(command: CommandId): string {
    const action = ACTIONS.find(a => a.id === command);
    const shortcut = action && shortcutOf(action);
    return shortcut ? formatShortcut(shortcut) : '';
}

/** Same keys, whatever produced them (a default with `key`, an override with `code`). */
export function sameShortcut(a: Shortcut, b: Shortcut): boolean {
    const keyOf = (s: Shortcut) => s.code ?? `Key${s.key?.toUpperCase() ?? ''}`;
    return (
        keyOf(a) === keyOf(b) &&
        Boolean(a.meta) === Boolean(b.meta) &&
        Boolean(a.ctrl) === Boolean(b.ctrl) &&
        Boolean(a.shift) === Boolean(b.shift) &&
        Boolean(a.alt) === Boolean(b.alt)
    );
}

/** Links in terminal output open only with ⌘ (macOS) or Ctrl held, so plain clicks can select text. */
export const linkModifierHeld = (event: MouseEvent) => (isMac ? event.metaKey : event.ctrlKey);
