import { WarningCircle } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { TextField } from '@/components/ui/TextField';
import { selectTab } from '@/features/tabs/actions';
import { layoutList } from '@/lib/ipc';
import { askConfirm } from '@/stores/confirm';
import { closeLayoutDialog, useLayoutDialog, type LayoutDialogState } from '@/stores/layouts';
import { useTabs } from '@/stores/tabs';
import { showToast } from '@/stores/toasts';
import { openLayout, saveLayout } from './layouts';
import styles from './LayoutDialog.module.css';

const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/;

const backToTerminal = () => {
    closeLayoutDialog();
    selectTab(useTabs.getState().activeId);
};

/** Save the open tabs as a layout, open a saved one, or see what an opened layout was missing. */
export function LayoutDialog() {
    const dialog = useLayoutDialog(state => state.dialog);
    const title =
        dialog?.mode === 'save'
            ? 'Save layout'
            : dialog?.mode === 'open'
              ? 'Open layout'
              : dialog?.failed
                ? `Couldn't open ${dialog.name}`
                : dialog
                  ? `Opened ${dialog.name}`
                  : '';
    return dialog ? <LayoutDialogBody key={dialog.mode} dialog={dialog} title={title} /> : null;
}

function LayoutDialogBody({ dialog, title }: { dialog: LayoutDialogState; title: string }) {
    const [names, setNames] = useState<string[] | null>(null);
    const [name, setName] = useState('');
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (dialog.mode === 'problems') return;
        void layoutList().then(setNames, (reason: unknown) => {
            setNames([]);
            setError(String(reason));
        });
    }, [dialog.mode]);

    const save = async () => {
        const trimmed = name.trim();
        if (!NAME_PATTERN.test(trimmed)) {
            setError('Use letters, digits, spaces, dots, dashes or underscores (64 at most).');
            return;
        }
        if (names?.includes(trimmed)) {
            const ok = await askConfirm({
                title: `Replace ${trimmed}?`,
                body: `A layout named ${trimmed} exists. Saving replaces it with the tabs open now.`,
                confirmLabel: `Replace ${trimmed}`,
            });
            if (!ok) return;
        }
        try {
            await saveLayout(trimmed);
            backToTerminal();
            showToast({ severity: 'success', message: `Saved the layout ${trimmed}.` });
        } catch (reason: unknown) {
            setError(String(reason));
        }
    };

    const open = async (layout: string) => {
        try {
            await openLayout(layout);
            // what was missing replaces this dialog; otherwise go to the new tabs
            if (useLayoutDialog.getState().dialog?.mode === 'open') backToTerminal();
        } catch (reason: unknown) {
            setError(`Couldn't open ${layout}: ${String(reason)}`);
        }
    };

    const alert = error && (
        <div role="alert" className={styles.alert}>
            <Icon icon={WarningCircle} />
            <p>{error}</p>
        </div>
    );

    if (dialog.mode === 'problems') {
        return (
            <Dialog
                open
                title={title}
                onCancel={backToTerminal}
                actions={
                    <Button variant="primary" onClick={backToTerminal} autoFocus>
                        Done
                    </Button>
                }
            >
                {!dialog.failed && (
                    <p>Some of it isn't on this machine, so defaults opened instead:</p>
                )}
                <ul className={styles.list}>
                    {dialog.problems.map(problem => (
                        <li key={problem}>{problem}</li>
                    ))}
                </ul>
            </Dialog>
        );
    }

    if (dialog.mode === 'save') {
        return (
            <Dialog
                open
                title={title}
                onCancel={backToTerminal}
                actions={
                    <>
                        <Button onClick={backToTerminal}>Cancel</Button>
                        <Button variant="primary" onClick={() => void save()}>
                            Save layout
                        </Button>
                    </>
                }
            >
                <p>
                    Saves the open tabs, their panes, shells or profiles, folders and titles.
                    Opening it later starts new shells.
                </p>
                <TextField label="Name" value={name} onChange={setName} placeholder="Work" />
                {alert}
            </Dialog>
        );
    }

    return (
        <Dialog
            open
            title={title}
            onCancel={backToTerminal}
            actions={<Button onClick={backToTerminal}>Cancel</Button>}
        >
            {alert}
            {names === null ? (
                <p role="status">Looking for saved layouts…</p>
            ) : names.length === 0 ? (
                <p>No saved layouts yet. Save the open tabs with Save layout first.</p>
            ) : (
                <ul className={styles.list} aria-label="Saved layouts">
                    {names.map(layout => (
                        <li key={layout} className={styles.row}>
                            <span>{layout}</span>
                            <Button onClick={() => void open(layout)}>Open {layout}</Button>
                        </li>
                    ))}
                </ul>
            )}
        </Dialog>
    );
}
