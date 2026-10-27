import { newTab } from '@/features/tabs/actions';
import { terminalFor } from '@/features/terminal/registry';
import type { Snippet } from '@/lib/ipc';
import { activePane } from '@/stores/tabs';

/** Whether a pane running `shellId` can take the snippet as is. */
export const runsIn = (snippet: Snippet, shellId: string | null) =>
    snippet.shell === 'any' || snippet.shell === shellId;

/** Pastes the snippet into the focused pane when it runs the snippet's shell (Enter only with
 * `run`); else opens a tab in that shell and runs it there. Only ever called by the user. */
export function runSnippet(snippet: Snippet) {
    const pane = activePane();
    const handle = pane && terminalFor(pane.id);
    if (
        pane &&
        handle &&
        pane.sessionId !== null &&
        !pane.install &&
        runsIn(snippet, pane.shellId)
    ) {
        handle.insert(snippet.command, snippet.run);
        return;
    }
    newTab({
        shellId: snippet.shell === 'any' ? null : snippet.shell,
        startCwd: snippet.cwd || null,
        input: snippet.command,
    });
}
