import { WarningCircle } from '@phosphor-icons/react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { openShellPicker, openShellsPanel } from '@/stores/shells';
import styles from './SessionNotice.module.css';
import type { PtyStatus } from './usePty';

type SessionNoticeProps = {
    status: PtyStatus;
    onRestart: () => void;
    /** "Close tab", or "Close pane" when the tab has others. */
    closeLabel: string;
    onClose: () => void;
    onDismissFallback: () => void;
};

/** What the pane says when no shell is running (starting, exited, failed to start), or when
 * Hermit's default shell was missing and the system's opened instead. */
export function SessionNotice({
    status,
    onRestart,
    closeLabel,
    onClose,
    onDismissFallback,
}: SessionNoticeProps) {
    if (status.kind === 'running') {
        if (!status.fallbackFrom) return null;
        return (
            <section className={styles.notice} aria-live="polite" aria-label="Shell status">
                <p className={styles.message}>
                    Couldn't find {status.fallbackFrom}, Hermit's default shell, so {status.shell}{' '}
                    opened instead.
                </p>
                <div className={styles.actions}>
                    <Button onClick={openShellsPanel}>Pick a default shell</Button>
                    <Button onClick={onDismissFallback}>Dismiss</Button>
                </div>
            </section>
        );
    }

    if (status.kind === 'starting') {
        return (
            <p className={styles.starting} role="status">
                Starting shell…
            </p>
        );
    }

    const failed = status.kind === 'failed' || (status.code !== null && status.code !== 0);
    const message =
        status.kind === 'failed'
            ? status.message
            : status.code === null
              ? `${status.shell} exited.`
              : `${status.shell} exited with code ${status.code}.`;

    return (
        <section className={styles.notice} aria-live="polite" aria-label="Shell status">
            <p className={failed ? styles.failed : styles.message}>
                {failed && <Icon icon={WarningCircle} />}
                {message}
            </p>
            <div className={styles.actions}>
                <Button variant="primary" onClick={onRestart} autoFocus>
                    {status.kind === 'failed' ? 'Try again' : 'Restart shell'}
                </Button>
                {status.kind === 'failed' && (
                    <Button onClick={openShellPicker}>Pick another shell</Button>
                )}
                <Button onClick={onClose}>{closeLabel}</Button>
            </div>
        </section>
    );
}
