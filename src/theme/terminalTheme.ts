import type { ISearchOptions } from '@xterm/addon-search';
import type { ITheme } from '@xterm/xterm';
import type { ThemeInfo } from '@/lib/ipc';

/** `bright_black` → `brightBlack`; `selection` is xterm's `selectionBackground`. */
const xtermKey = (key: string) =>
    key === 'selection'
        ? 'selectionBackground'
        : key.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());

/** `#rrggbb` + opacity → `#rrggbbaa`. */
export const withAlpha = (color: string, opacity: number) =>
    `${color}${Math.round(opacity * 255)
        .toString(16)
        .padStart(2, '0')}`;

/** A theme file's colors as xterm's theme. `seeThrough` clears the default background: the pane
 * behind the terminal paints the one translucent tint (`--terminal-bg`), so the typing area and
 * its padding match. Only terminals created with `allowTransparency` can show it. */
export function xtermTheme(theme: ThemeInfo, seeThrough: boolean): ITheme {
    const colors = Object.fromEntries(
        Object.entries(theme.colors).map(([key, value]) => [xtermKey(key), value]),
    ) as ITheme;
    if (seeThrough && theme.colors.background) {
        colors.background = withAlpha(theme.colors.background, 0);
    }
    return colors;
}

/** Find highlights from the theme's own selection and cursor colors, so no new colors exist. */
export function searchDecorations(theme: ThemeInfo): NonNullable<ISearchOptions['decorations']> {
    const selection = theme.colors.selection ?? '';
    const cursor = theme.colors.cursor ?? '';
    return {
        matchBackground: selection,
        matchOverviewRuler: theme.colors.bright_black ?? cursor,
        activeMatchBackground: selection,
        activeMatchBorder: cursor,
        activeMatchColorOverviewRuler: cursor,
    };
}
