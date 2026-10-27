import { WarningCircle } from '@phosphor-icons/react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import type { DetectedShell, InstallPlan } from '@/lib/ipc';
import { setSetting, useSettingsValue } from '@/stores/settings';
import {
    closeShellsPanel,
    detectShells,
    isHermitDefault,
    openInstall,
    useShells,
} from '@/stores/shells';
import { newTab } from '@/features/tabs/actions';
import styles from './ShellsPanel.module.css';

const rescan = () => void detectShells(true);

/** Every detected shell, with its version and path, to open or to make Hermit's default. */
export function ShellsPanel() {
    const open = useShells(state => state.panelOpen);
    const shells = useShells(state => state.shells);
    const loading = useShells(state => state.loading);
    const error = useShells(state => state.error);
    const locations = useShells(state => state.locations);
    const installable = useShells(state => state.installable);
    const hermitDefault = useSettingsValue(settings => settings.terminal.default_shell);

    const systemShell = shells.find(shell => shell.systemDefault);
    const defaultMissing =
        !loading &&
        hermitDefault !== '' &&
        !shells.some(shell => isHermitDefault(shell, hermitDefault));

    return (
        <Dialog
            open={open}
            title="Shells"
            size="large"
            onCancel={closeShellsPanel}
            actions={
                <>
                    <Button onClick={rescan} disabled={loading}>
                        {loading ? 'Rescanning…' : 'Rescan'}
                    </Button>
                    <Button variant="primary" onClick={closeShellsPanel}>
                        Done
                    </Button>
                </>
            }
        >
            {error && (
                <div role="alert" className={styles.alert}>
                    <Icon icon={WarningCircle} />
                    <p>Couldn't look for shells: {error}. Rescan to try again.</p>
                </div>
            )}
            {defaultMissing && (
                <div role="alert" className={styles.alert}>
                    <Icon icon={WarningCircle} />
                    <p>
                        Hermit's default shell, {hermitDefault}, isn't installed, so new tabs open{' '}
                        {systemShell?.name ?? "the system's default shell"}. Pick another below.
                    </p>
                </div>
            )}

            {loading && (
                <div role="status" className={styles.loading}>
                    <p>Looking for shells…</p>
                    <ul className={styles.locations}>
                        {locations.map(location => (
                            <li key={location}>
                                <code>{location}</code>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {!loading && !error && shells.length <= 1 && (
                <p className={styles.note}>
                    {shells.length === 0
                        ? 'No shells found.'
                        : `Only ${shells[0]?.name ?? 'one shell'}, the system's own shell, was found.`}
                    {installable.length > 0 && ' Install another one from Available below.'}
                </p>
            )}

            {shells.length > 0 && (
                <ul className={styles.list} aria-label="Detected shells">
                    {shells.map(shell => (
                        <ShellRow
                            key={shell.id}
                            shell={shell}
                            isDefault={isHermitDefault(shell, hermitDefault)}
                        />
                    ))}
                </ul>
            )}

            {!loading && installable.length > 0 && (
                <>
                    <h3 className={styles.heading}>Available</h3>
                    <ul className={styles.list} aria-label="Shells you can install">
                        {installable.map(plan => (
                            <AvailableRow key={plan.shellId} plan={plan} />
                        ))}
                    </ul>
                </>
            )}

            <p className={styles.note}>
                Set as Hermit default changes the shell new Hermit tabs open. Your system login
                shell stays as it is.
            </p>
        </Dialog>
    );
}

type ShellRowProps = { shell: DetectedShell; isDefault: boolean };

function ShellRow({ shell, isDefault }: ShellRowProps) {
    const openShell = () => {
        closeShellsPanel();
        newTab({ shellId: shell.id });
    };

    return (
        <li className={styles.row}>
            <div className={styles.info}>
                <p className={styles.title}>
                    <span className={styles.name}>{shell.name}</span>
                    {shell.version && <span className={styles.muted}>{shell.version}</span>}
                    {shell.systemDefault && <span className={styles.label}>System default</span>}
                    {isDefault && <span className={styles.label}>Hermit default</span>}
                </p>
                <p className={styles.path}>
                    <code>{shell.path}</code> · {shell.source}
                </p>
                {shell.problem && (
                    <p className={styles.problem}>
                        <Icon icon={WarningCircle} />
                        {shell.problem}
                    </p>
                )}
            </div>
            <div className={styles.actions}>
                <Button onClick={openShell} aria-label={`Open ${shell.name} in a new tab`}>
                    Open
                </Button>
                {!isDefault && (
                    <Button onClick={() => setSetting('terminal', 'default_shell', shell.id)}>
                        Set as Hermit default
                    </Button>
                )}
            </div>
        </li>
    );
}

/** A manifest shell that isn't installed: how it installs, its license, and Install. */
function AvailableRow({ plan }: { plan: InstallPlan }) {
    return (
        <li className={styles.row}>
            <div className={styles.info}>
                <p className={styles.title}>
                    <span className={styles.name}>{plan.shellName}</span>
                    <span className={styles.label}>{plan.license}</span>
                </p>
                <p className={styles.path}>
                    via {plan.manager}
                    {!plan.packageManagerFound && `, which isn't installed`}
                </p>
            </div>
            <div className={styles.actions}>
                <Button onClick={() => openInstall(plan)}>Install {plan.shellName}</Button>
            </div>
        </li>
    );
}
