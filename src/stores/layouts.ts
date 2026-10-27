import { create } from 'zustand';

/** The layout dialog: save the current layout, pick one to open, or what an opened layout was
 * missing. */
export type LayoutDialogState =
    | { mode: 'save' }
    | { mode: 'open' }
    /** `failed`: the layout couldn't be opened at all, and `problems` says why. */
    | { mode: 'problems'; name: string; problems: string[]; failed?: boolean };

export const useLayoutDialog = create<{ dialog: LayoutDialogState | null }>(() => ({
    dialog: null,
}));

export const showLayoutDialog = (dialog: LayoutDialogState) => useLayoutDialog.setState({ dialog });
export const closeLayoutDialog = () => useLayoutDialog.setState({ dialog: null });
