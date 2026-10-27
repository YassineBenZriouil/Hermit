import { CheckCircle, Info, WarningCircle, X } from '@phosphor-icons/react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { dismissToast, useToasts, type Toast } from '@/stores/toasts';
import styles from './Toasts.module.css';

const ICONS = { success: CheckCircle, danger: WarningCircle, neutral: Info };

/** Toasts, bottom-right (DESIGN.md §8): an icon per severity, dismissible, at most one action. */
export function Toasts() {
    const toasts = useToasts(state => state.toasts);

    return (
        <section className={styles.stack} aria-live="polite" aria-label="Notifications">
            {toasts.map(toast => (
                <ToastItem key={toast.id} toast={toast} />
            ))}
        </section>
    );
}

function ToastItem({ toast }: { toast: Toast }) {
    const act = () => {
        dismissToast(toast.id);
        toast.action?.run();
    };

    return (
        <div className={styles.toast} data-severity={toast.severity}>
            <Icon icon={ICONS[toast.severity]} className={styles.icon} />
            <p className={styles.message}>{toast.message}</p>
            {toast.action && <Button onClick={act}>{toast.action.label}</Button>}
            <IconButton icon={X} label="Dismiss" onClick={() => dismissToast(toast.id)} />
        </div>
    );
}
