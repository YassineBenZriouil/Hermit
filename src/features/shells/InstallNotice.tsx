import { WarningCircle } from '@phosphor-icons/react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import type { PtyStatus } from '@/features/terminal/usePty';
import { writeClipboard, type InstallPlan } from '@/lib/ipc';
import { detectShells, useShells } from '@/stores/shells';
import { newTab } from '@/features/tabs/actions';
import styles from './InstallNotice.module.css';
import { useInstallResult } from './useInstallResult';

const LOG_TAIL_LINES = 20;

type InstallNoticeProps = {
    plan: InstallPlan;
    status: PtyStatus;
    /** Everything the install printed, as plain text. */
    readLog: () => string;
    onRetry: () => void;
    /** "Close tab", or "Close pane" when the tab has others. */
    closeLabel: string;
    onClose: () => void;
};

/** What an install tab says once the install ends: installed, not found after all, or failed
 * with the last lines of output. */
export function InstallNotice({
    plan,
    status,
    readLog,
    onRetry,
    closeLabel,
    onClose,
}: InstallNoticeProps) {
    const result = useInstallResult(status, plan);
    const locations = useShells(state => state.locations);
    const closeButton = <Button onClick={onClose}>{closeLabel}</Button>;

    if (status.kind === 'starting' || status.kind === 'running') return null;

    if (status.kind === 'exited' && status.code === 0) {
        if (result.kind === 'installed') {
            const { shell } = result;
            return (
                <section className={styles.notice} aria-live="polite" aria-label="Install status">
                    <p>
                        {shell.name}
                        {shell.version && ` ${shell.version}`} is installed at{' '}
                        <code>{shell.path}</code>.
                    </p>
                    <div className={styles.actions}>
                        <Button
                            variant="primary"
                            onClick={() => newTab({ shellId: shell.id })}
                            autoFocus
                        >
                            Open {shell.name} in a new tab
                        </Button>
                        {closeButton}
                    </div>
                </section>
            );
        }
        if (result.kind === 'notFound') {
            return (
                <section className={styles.notice} aria-live="polite" aria-label="Install status">
                    <div className={styles.failed}>
                        <Icon icon={WarningCircle} />
                        <div>
                            <p>
                                {plan.manager} finished, but Hermit couldn't find {plan.shellName}.
                                It looked in:
                            </p>
                            <ul className={styles.locations}>
                                {locations.map(location => (
                                    <li key={location}>
                                        <code>{location}</code>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                    <div className={styles.actions}>
                        <Button onClick={() => void detectShells(true)}>Rescan</Button>
                        {closeButton}
                    </div>
                </section>
            );
        }
        return (
            <p className={styles.checking} role="status">
                Checking that {plan.shellName} is installed…
            </p>
        );
    }

    const reason =
        status.kind === 'failed'
            ? status.message
            : status.code === null
              ? `Installing ${plan.shellName} stopped.`
              : `Installing ${plan.shellName} failed with exit code ${status.code}.`;
    const tail = status.kind === 'exited' ? readLog().split('\n').slice(-LOG_TAIL_LINES) : [];

    return (
        <section className={styles.notice} aria-live="polite" aria-label="Install status">
            <div className={styles.details}>
                <p className={styles.failed}>
                    <Icon icon={WarningCircle} />
                    {reason} Nothing was added to Hermit.
                </p>
                {tail.length > 0 && (
                    <pre className={styles.log} aria-label="Last lines of output">
                        {tail.join('\n')}
                    </pre>
                )}
            </div>
            <div className={styles.actions}>
                <Button variant="primary" onClick={onRetry} autoFocus>
                    Retry
                </Button>
                {status.kind === 'exited' && (
                    <Button onClick={() => void writeClipboard(readLog())}>Copy log</Button>
                )}
                {closeButton}
            </div>
        </section>
    );
}
