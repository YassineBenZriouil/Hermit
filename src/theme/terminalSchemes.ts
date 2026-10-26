import type { ISearchOptions } from '@xterm/addon-search';
import type { ITheme } from '@xterm/xterm';

// DESIGN.md §3 "Terminal schemes". Built in until phase 5 loads them from themes/*.toml.

type Scheme = ITheme & Required<Pick<ITheme, 'cursor' | 'selectionBackground' | 'brightBlack'>>;

export const paper: Scheme = {
    background: '#f4f1ea',
    foreground: '#1f1d1a',
    cursor: '#a65a05',
    cursorAccent: '#f4f1ea',
    selectionBackground: '#e0d9cb',
    black: '#1f1d1a',
    brightBlack: '#5c564d',
    red: '#a8321e',
    brightRed: '#c2452e',
    green: '#3f6e1f',
    brightGreen: '#4f8a28',
    yellow: '#8a5a00',
    brightYellow: '#a66e00',
    blue: '#2e5c8a',
    brightBlue: '#3b73aa',
    magenta: '#7d3f79',
    brightMagenta: '#995394',
    cyan: '#1f6b63',
    brightCyan: '#278278',
    white: '#d6d0c4',
    brightWhite: '#fbf9f4',
};

export const graphite: Scheme = {
    background: '#161513',
    foreground: '#ece7dd',
    cursor: '#f0a93b',
    cursorAccent: '#161513',
    selectionBackground: '#3a3632',
    black: '#2a2723',
    brightBlack: '#5a544c',
    red: '#e2725b',
    brightRed: '#f28c77',
    green: '#8dbf6a',
    brightGreen: '#a6d484',
    yellow: '#e8b64c',
    brightYellow: '#f5cb6b',
    blue: '#7fa7c9',
    brightBlue: '#9cc0de',
    magenta: '#c69ac2',
    brightMagenta: '#d9b3d5',
    cyan: '#7fbfb4',
    brightCyan: '#9ad5cb',
    white: '#cfc8ba',
    brightWhite: '#f4f1ea',
};

const darkMode = window.matchMedia('(prefers-color-scheme: dark)');

/** Paper in light mode, Graphite in dark (DESIGN.md §2). */
export const currentScheme = (): Scheme => (darkMode.matches ? graphite : paper);

/** Calls `listener` when the OS switches between light and dark; returns the unsubscribe. */
export function onSchemeChange(listener: () => void) {
    darkMode.addEventListener('change', listener);
    return () => darkMode.removeEventListener('change', listener);
}

/** Find highlights from the scheme's own selection and cursor colors, so no new colors exist. */
export const searchDecorations = (scheme: Scheme): NonNullable<ISearchOptions['decorations']> => ({
    matchBackground: scheme.selectionBackground,
    matchOverviewRuler: scheme.brightBlack,
    activeMatchBackground: scheme.selectionBackground,
    activeMatchBorder: scheme.cursor,
    activeMatchColorOverviewRuler: scheme.cursor,
});
