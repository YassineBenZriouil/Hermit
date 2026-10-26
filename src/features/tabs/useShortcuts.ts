import { useEffect } from 'react';
import { commandFor } from '@/lib/keybindings';
import { runCommand } from './actions';

const inTerminal = (target: EventTarget | null) =>
    target instanceof HTMLElement && target.classList.contains('xterm-helper-textarea');

/** Runs the keybinding table's commands. Listens in the capture phase so xterm never turns a
 * shortcut into shell input. */
export function useShortcuts() {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (document.querySelector('dialog[open]')) return;
            const command = commandFor(event);
            if (!command) return;
            // in the find field, copy and paste keep their usual text-field meaning
            if ((command === 'copy' || command === 'paste') && !inTerminal(event.target)) return;
            event.preventDefault();
            event.stopPropagation();
            runCommand(command);
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, []);
}
