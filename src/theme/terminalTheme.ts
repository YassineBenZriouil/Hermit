import type { ISearchOptions } from '@xterm/addon-search';
import type { ITheme } from '@xterm/xterm';
import type { ThemeInfo } from '@/lib/ipc';

/** `bright_black` → `brightBlack`; `selection` is xterm's `selectionBackground`. */
const xtermKey = (key: string) =>
    key === 'selection'
        ? 'selectionBackground'
        : key.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());

/** `#rrggbb` + opacity → `#rrggbbaa`. */
const withAlpha = (color: string, opacity: number) =>
    `${color}${Math.round(opacity * 255)
        .toString(16)
        .padStart(2, '0')}`;

/** A theme file's colors as xterm's theme. `opacity` below 1 makes the background see-through,
 * which only shows in terminals created with `allowTransparency`. */
export function xtermTheme(theme: ThemeInfo, opacity: number): ITheme {
    const colors = Object.fromEntries(
        Object.entries(theme.colors).map(([key, value]) => [xtermKey(key), value]),
    ) as ITheme;
    if (opacity < 1 && theme.colors.background) {
        colors.background = withAlpha(theme.colors.background, opacity);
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
