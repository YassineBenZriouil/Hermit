import { WarningCircle } from '@phosphor-icons/react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { openUrl, type InstallPlan } from '@/lib/ipc';
import { closeInstall, closeShellsPanel, useShells } from '@/stores/shells';
import { openTab } from '@/stores/tabs';
import styles from './InstallDialog.module.css';

/** The exact command, the license and whether admin rights are needed, before anything runs. */
export function InstallDialog() {
    const plan = useShells(state => state.installRequest);

    return (
        <Dialog
            open={plan !== null}
            title={plan ? `Install ${plan.shellName}` : ''}
            onCancel={closeInstall}
            actions={plan && <InstallActions plan={plan} />}
        >
            {plan && <InstallDetails plan={plan} />}
        </Dialog>
    );
}

function InstallDetails({ plan }: { plan: InstallPlan }) {
    if (!plan.packageManagerFound) {
        return (
            <div role="alert" className={styles.alert}>
                <Icon icon={WarningCircle} />
                <p>
                    {plan.shellName} installs with {plan.manager}, which isn't installed. Hermit
                    doesn't install package managers: set up {plan.manager} from its official page,
                    then Rescan in Shells.
                </p>
            </div>
        );
    }
    return (
        <>
            <p>Hermit will run this in a new tab, where you can watch it and answer its prompts:</p>
            <pre className={styles.command}>
                <code>{plan.argv.join(' ')}</code>
            </pre>
            <ul className={styles.facts}>
                <li>
                    {plan.needsAdmin
                        ? 'Needs admin rights: sudo asks for your password in the tab. Hermit never sees it.'
                        : `No admin rights needed${plan.method === 'winget' ? ' unless Windows asks for them' : ''}.`}
                </li>
                <li>License: {plan.license}</li>
            </ul>
        </>
    );
}

function InstallActions({ plan }: { plan: InstallPlan }) {
    const install = () => {
        closeInstall();
        closeShellsPanel();
        openTab({ install: plan });
    };
    const openPage = () => void openUrl(plan.installPage).catch(() => {});

    return (
        <>
            <Button onClick={closeInstall}>Cancel</Button>
            {plan.packageManagerFound ? (
                <Button variant="primary" onClick={install} autoFocus>
                    Install {plan.shellName}
                </Button>
            ) : (
                <Button variant="primary" onClick={openPage} autoFocus>
                    Open the {plan.manager} install page
                </Button>
            )}
        </>
    );
}
