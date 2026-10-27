import { useEffect, useState } from 'react';
import type { PtyStatus } from '@/features/terminal/usePty';
import type { DetectedShell, InstallPlan } from '@/lib/ipc';
import { detectShells, useShells } from '@/stores/shells';
import { newTab } from '@/features/tabs/actions';
import { showToast } from '@/stores/toasts';

export type InstallResult =
    | { kind: 'pending' }
    | { kind: 'checking' }
    | { kind: 'installed'; shell: DetectedShell }
    | { kind: 'notFound' };

/** After an install exits 0, detection runs again; the shell is installed only once it's found
 * (nothing is registered from the exit code alone). */
export function useInstallResult(status: PtyStatus, plan: InstallPlan | null): InstallResult {
    // the answer for one exit status; a retry brings a new status object, so an old answer is ignored
    const [answer, setAnswer] = useState<{ for: PtyStatus; result: InstallResult } | null>(null);
    const succeeded = plan !== null && status.kind === 'exited' && status.code === 0;

    useEffect(() => {
        if (!succeeded) return;
        let cancelled = false;
        void detectShells(false).then(() => {
            if (cancelled) return;
            const shell = useShells.getState().shells.find(s => s.manifestId === plan.shellId);
            if (!shell) {
                setAnswer({ for: status, result: { kind: 'notFound' } });
                return;
            }
            setAnswer({ for: status, result: { kind: 'installed', shell } });
            const version = shell.version ? ` ${shell.version}` : '';
            showToast({
                severity: 'success',
                message: `${shell.name}${version} is installed.`,
                action: {
                    label: `Open ${shell.name} in a new tab`,
                    run: () => newTab({ shellId: shell.id }),
                },
            });
        });
        return () => {
            cancelled = true;
        };
    }, [succeeded, plan, status]);

    if (!succeeded) return { kind: 'pending' };
    return answer?.for === status ? answer.result : { kind: 'checking' };
}
