import { WarningCircle } from '@phosphor-icons/react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ToggleField } from '@/components/ui/ToggleField';
import { setSetting, useSettingsValue } from '@/stores/settings';
import { checkUpdates, installUpdate, useUpdates, type UpdateStatus } from '@/stores/updates';
import { copyDiagnostics } from './copyDiagnostics';
import styles from './SettingsDialog.module.css';

const describe = (status: UpdateStatus) =>
    ({
        idle: 'Not checked since Hermit started.',
        checking: 'Checking for updates…',
        upToDate: 'Hermit is up to date.',
        available:
            status.kind === 'available' ? `Hermit ${status.update.version} is available.` : '',
        installing: status.kind === 'installing' ? `Installing Hermit ${status.version}…` : '',
        failed: status.kind === 'failed' ? status.message : '',
    })[status.kind];

/** Settings → Help: updates and "Copy diagnostics" for bug reports. */
export function HelpSection() {
    const checkOnStart = useSettingsValue(settings => settings.app.check_for_updates);
    const status = useUpdates(state => state.status);
    const busy = status.kind === 'checking' || status.kind === 'installing';

    return (
        <section className={styles.section} aria-labelledby="settings-help">
            <h3 id="settings-help" className={styles.heading}>
                Help
            </h3>
            <ToggleField
                label="Check for updates at start"
                description="At most once a day. Hermit never installs an update without asking."
                checked={checkOnStart}
                onChange={value => setSetting('app', 'check_for_updates', value)}
            />
            <p
                className={status.kind === 'failed' ? styles.alert : styles.note}
                role={status.kind === 'failed' ? 'alert' : 'status'}
            >
                {status.kind === 'failed' && <Icon icon={WarningCircle} />}
                {describe(status)}
            </p>
            <div className={styles.profileActions}>
                {status.kind === 'available' ? (
                    <Button variant="primary" onClick={() => void installUpdate(status.update)}>
                        Install Hermit {status.update.version}…
                    </Button>
                ) : (
                    <Button disabled={busy} onClick={() => void checkUpdates(false)}>
                        Check for updates
                    </Button>
                )}
                <Button onClick={() => void copyDiagnostics()}>Copy diagnostics</Button>
            </div>
            <p className={styles.note}>
                Copy diagnostics puts Hermit's version, your OS, the shells it found and the last
                200 log lines on the clipboard, for a bug report. Never environment variables or
                command history.
            </p>
        </section>
    );
}
