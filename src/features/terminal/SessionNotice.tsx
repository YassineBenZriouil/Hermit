import { WarningCircle } from '@phosphor-icons/react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import styles from './SessionNotice.module.css';
import type { PtyStatus } from './usePty';

type SessionNoticeProps = {
    status: PtyStatus;
    onRestart: () => void;
    onClose: () => void;
};

/** What the pane says when no shell is running: starting, exited, or failed to start. */
export function SessionNotice({ status, onRestart, onClose }: SessionNoticeProps) {
    if (status.kind === 'running') return null;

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
                <Button onClick={onClose}>Close tab</Button>
            </div>
        </section>
    );
}
