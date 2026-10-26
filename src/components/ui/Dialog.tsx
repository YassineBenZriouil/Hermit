import { useEffect, useId, useRef, type ReactNode } from 'react';
import styles from './Dialog.module.css';

type DialogProps = {
    open: boolean;
    title: string;
    children: ReactNode;
    /** Buttons, confirming action last. */
    actions: ReactNode;
    /** Esc, or the caller's cancel button. */
    onCancel: () => void;
};

/** A modal on the native `<dialog>`: focus is trapped, Esc cancels, focus returns afterwards. */
export function Dialog({ open, title, children, actions, onCancel }: DialogProps) {
    const ref = useRef<HTMLDialogElement>(null);
    const titleId = useId();

    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        if (!open && dialog.open) dialog.close();
    }, [open]);

    return (
        <dialog
            ref={ref}
            className={styles.dialog}
            aria-labelledby={titleId}
            onCancel={event => {
                event.preventDefault();
                onCancel();
            }}
        >
            <h2 id={titleId} className={styles.title}>
                {title}
            </h2>
            <div className={styles.body}>{children}</div>
            <div className={styles.actions}>{actions}</div>
        </dialog>
    );
}
