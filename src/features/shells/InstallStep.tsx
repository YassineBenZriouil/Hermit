import type { PtyStatus } from '@/features/terminal/usePty';
import type { InstallPlan } from '@/lib/ipc';
import styles from './InstallStep.module.css';

/** The label above an install tab's live output. */
export function InstallStep({ plan, status }: { plan: InstallPlan; status: PtyStatus }) {
    const asking = plan.needsAdmin && status.kind === 'running';
    return (
        <p className={styles.step} role="status">
            Installing {plan.shellName} with {plan.manager}
            {asking && '. If sudo asks for your password, type it below.'}
        </p>
    );
}
