import { create } from 'zustand';

export type ConfirmRequest = {
    title: string;
    body: string;
    /** Names the action, such as "Close tab" or "Paste 12 lines". Never "OK". */
    confirmLabel: string;
};

type ConfirmState = { request: (ConfirmRequest & { resolve: (ok: boolean) => void }) | null };

export const useConfirm = create<ConfirmState>(() => ({ request: null }));

/** Shows the app's confirm dialog (never `window.confirm`). Resolves `true` when confirmed. */
export function askConfirm(request: ConfirmRequest): Promise<boolean> {
    return new Promise(resolve => {
        useConfirm.getState().request?.resolve(false);
        useConfirm.setState({ request: { ...request, resolve } });
    });
}

export function answerConfirm(ok: boolean) {
    const { request } = useConfirm.getState();
    useConfirm.setState({ request: null });
    request?.resolve(ok);
}
