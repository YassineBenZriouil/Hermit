import { create } from 'zustand';
import { onShellsUpdated, shellsDetect, shellsLocations, type DetectedShell } from '@/lib/ipc';

type ShellsState = {
    shells: DetectedShell[];
    /** Until the first detection finishes, and during a rescan. */
    loading: boolean;
    /** Why detection failed as a whole; one shell's failure is on that shell (`problem`). */
    error: string | null;
    /** Where detection looks, listed while it runs. */
    locations: string[];
    panelOpen: boolean;
    pickerOpen: boolean;
};

export const useShells = create<ShellsState>(() => ({
    shells: [],
    loading: true,
    error: null,
    locations: [],
    panelOpen: false,
    pickerOpen: false,
}));

export const openShellsPanel = () => useShells.setState({ panelOpen: true });
export const closeShellsPanel = () => useShells.setState({ panelOpen: false });
export const openShellPicker = () => useShells.setState({ pickerOpen: true });
export const closeShellPicker = () => useShells.setState({ pickerOpen: false });

export async function detectShells(force: boolean) {
    useShells.setState({ loading: true, error: null });
    try {
        useShells.setState({ shells: await shellsDetect(force), loading: false });
    } catch (error: unknown) {
        useShells.setState({ loading: false, error: String(error) });
    }
}

/** Starts detection and follows later results (rescans, installs). */
export async function initShells() {
    await onShellsUpdated(shells => useShells.setState({ shells }));
    void shellsLocations().then(locations => useShells.setState({ locations }));
    await detectShells(false);
}

/** Whether new tabs open `shell`: the `default_shell` setting (an id or a path), or the
 * system's default shell when the setting is empty. */
export const isHermitDefault = (shell: DetectedShell, setting: string) =>
    setting === '' ? shell.systemDefault : shell.id === setting || shell.path === setting;
