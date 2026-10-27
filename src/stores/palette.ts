import { create } from 'zustand';

const RECENT_KEY = 'hermit.palette.recent';
const MAX_RECENT = 5;

// recents are a per-machine convenience: storage can be unavailable, and then there are none
function readRecent(): string[] {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
        return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string') : [];
    } catch {
        return [];
    }
}

type PaletteState = { open: boolean; recent: string[] };

export const usePalette = create<PaletteState>(() => ({ open: false, recent: readRecent() }));

export const openPalette = () => usePalette.setState({ open: true });
export const closePalette = () => usePalette.setState({ open: false });

/** Puts an item's key first among recently used. */
export function rememberUse(key: string) {
    const recent = [key, ...usePalette.getState().recent.filter(k => k !== key)].slice(
        0,
        MAX_RECENT,
    );
    usePalette.setState({ recent });
    try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    } catch {
        // not remembered across launches; still works this time
    }
}
