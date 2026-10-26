import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { answerConfirm, useConfirm } from '@/stores/confirm';

/** The one confirm dialog, driven by `askConfirm` in `stores/confirm.ts`. */
export function ConfirmDialog() {
    const request = useConfirm(state => state.request);

    return (
        <Dialog
            open={request !== null}
            title={request?.title ?? ''}
            onCancel={() => answerConfirm(false)}
            actions={
                <>
                    <Button onClick={() => answerConfirm(false)}>Cancel</Button>
                    <Button variant="primary" onClick={() => answerConfirm(true)} autoFocus>
                        {request?.confirmLabel}
                    </Button>
                </>
            }
        >
            {request?.body}
        </Dialog>
    );
}
