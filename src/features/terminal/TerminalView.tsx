import { ClipboardAddon, type IClipboardProvider } from '@xterm/addon-clipboard';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { WebglAddon } from '@xterm/addon-webgl';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef, useState } from 'react';
import { requestCloseTab } from '@/features/tabs/actions';
import { openUrl, readClipboard, writeClipboard } from '@/lib/ipc';
import { linkModifierHeld } from '@/lib/keybindings';
import { askConfirm } from '@/stores/confirm';
import { getTab, updateTab } from '@/stores/tabs';
import { currentScheme, onSchemeChange } from '@/theme/terminalSchemes';
import { FindBar } from './FindBar';
import { registerTerminal } from './registry';
import { SessionNotice } from './SessionNotice';
import styles from './TerminalView.module.css';
import { usePty } from './usePty';

const SCROLLBACK_LINES = 10_000;

const token = (name: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// a failed link open has nowhere useful to report yet; Rust already refused bad schemes
const ignore = () => {};

/** OSC 52 from programs (vim, tmux, ssh) may write the clipboard but never read it. */
const osc52: IClipboardProvider = {
    readText: () => '',
    writeText: (_selection, text) => writeClipboard(text),
};

/** OSC 7 payload `file://host/path` → `/path` (`/C:/Users` → `C:/Users` on Windows). */
function cwdFromOsc7(data: string): string | null {
    try {
        const url = new URL(data);
        if (url.protocol !== 'file:') return null;
        const path = decodeURIComponent(url.pathname);
        return /^\/[A-Za-z]:/.test(path) ? path.slice(1) : path;
    } catch {
        return null;
    }
}

const lineCount = (text: string) => text.replace(/\r?\n$/, '').split(/\r\n|\r|\n/).length;

/** One xterm.js terminal running one shell, for tab `tabId`. The Terminal lives outside React
 * renders; the tab store gets its size, title and folder. */
export function TerminalView({ tabId }: { tabId: number }) {
    const host = useRef<HTMLDivElement>(null);
    const [term, setTerm] = useState<Terminal | null>(null);
    const [search, setSearch] = useState<SearchAddon | null>(null);
    const [findRequest, setFindRequest] = useState(0);
    const { status, restart } = usePty(term, tabId);

    useEffect(() => {
        const element = host.current;
        if (!element) return;
        const cleanups: (() => void)[] = [];
        let disposed = false;

        const fontSize = parseFloat(token('--text-mono'));
        // metrics are measured on open, so the bundled font must be loaded first
        void document.fonts.load(`${fontSize}px "IBM Plex Mono"`).finally(() => {
            if (disposed) return;
            const terminal = new Terminal({
                fontFamily: token('--font-mono'),
                fontSize,
                lineHeight: parseFloat(token('--leading-mono')),
                theme: currentScheme(),
                scrollback: SCROLLBACK_LINES,
                // shortcut: one switch for both Option keys; separate left / right needs a custom
                // key handler (phase 5 settings)
                macOptionIsMeta: false,
                allowProposedApi: true, // unicode11 and search decorations need it
            });
            const fit = new FitAddon();
            const searchAddon = new SearchAddon();
            terminal.loadAddon(fit);
            terminal.loadAddon(searchAddon);
            terminal.loadAddon(new Unicode11Addon());
            terminal.unicode.activeVersion = '11';
            terminal.loadAddon(
                new WebLinksAddon((event, uri) => {
                    if (linkModifierHeld(event)) void openUrl(uri).catch(ignore);
                }),
            );
            terminal.loadAddon(new ClipboardAddon(undefined, osc52));
            terminal.open(element);
            try {
                const webgl = new WebglAddon();
                webgl.onContextLoss(() => webgl.dispose());
                terminal.loadAddon(webgl);
            } catch {
                // no WebGL: xterm keeps its DOM renderer
            }
            fit.fit();
            updateTab(tabId, { cols: terminal.cols, rows: terminal.rows });

            const reports = [
                terminal.onResize(({ cols, rows }) => updateTab(tabId, { cols, rows })),
                terminal.onTitleChange(title => updateTab(tabId, { title })),
                terminal.parser.registerOscHandler(7, data => {
                    const cwd = cwdFromOsc7(data);
                    if (cwd) updateTab(tabId, { cwd });
                    return true;
                }),
            ];

            // a hidden tab has no size; fitting then is a no-op and it refits when shown
            let frame = 0;
            const observer = new ResizeObserver(() => {
                cancelAnimationFrame(frame);
                frame = requestAnimationFrame(() => fit.fit());
            });
            observer.observe(element);
            const stopFollowingScheme = onSchemeChange(
                () => (terminal.options.theme = currentScheme()),
            );

            cleanups.push(() => {
                cancelAnimationFrame(frame);
                observer.disconnect();
                stopFollowingScheme();
                reports.forEach(report => report.dispose());
                terminal.dispose();
            });
            setSearch(searchAddon);
            setTerm(terminal);
        });

        return () => {
            disposed = true;
            cleanups.forEach(cleanup => cleanup());
            setTerm(null);
            setSearch(null);
        };
    }, [tabId]);

    useEffect(() => {
        const element = host.current;
        if (!term || !element) return;

        const pasteText = async (text: string) => {
            if (!text) return;
            const lines = lineCount(text);
            if (lines > 1) {
                const shell = getTab(tabId)?.shellName || 'the shell';
                const ok = await askConfirm({
                    title: `Paste ${lines} lines?`,
                    body: `${shell} may run each line as a command as soon as it's pasted.`,
                    confirmLabel: `Paste ${lines} lines`,
                });
                if (!ok) {
                    term.focus();
                    return;
                }
            }
            term.paste(text); // xterm adds bracketed-paste markers when the shell asked for them
            term.focus();
        };

        // native pastes (menu, right-click, middle-click) take the same path as the shortcut
        const onPaste = (event: ClipboardEvent) => {
            event.preventDefault();
            event.stopImmediatePropagation();
            void pasteText(event.clipboardData?.getData('text/plain') ?? '');
        };
        element.addEventListener('paste', onPaste, true);

        const unregister = registerTerminal(tabId, {
            copy: () => {
                const selection = term.getSelection();
                if (selection) void writeClipboard(selection);
            },
            paste: () => void readClipboard().then(pasteText),
            openFind: () => setFindRequest(n => n + 1),
            focus: () => term.focus(),
        });

        return () => {
            element.removeEventListener('paste', onPaste, true);
            unregister();
        };
    }, [term, tabId]);

    const closeFind = () => {
        setFindRequest(0);
        term?.focus();
    };

    return (
        <div className={styles.pane}>
            <div ref={host} className={styles.terminal} />
            {search && findRequest > 0 && (
                <FindBar search={search} focusRequest={findRequest} onClose={closeFind} />
            )}
            <SessionNotice
                status={status}
                onRestart={restart}
                onClose={() => void requestCloseTab(tabId)}
            />
        </div>
    );
}
