import { ClipboardAddon, type IClipboardProvider } from '@xterm/addon-clipboard';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { WebglAddon } from '@xterm/addon-webgl';
import { Terminal, type ITerminalOptions } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { InstallNotice } from '@/features/shells/InstallNotice';
import { InstallStep } from '@/features/shells/InstallStep';
import { requestClosePane } from '@/features/tabs/actions';
import { openUrl, readClipboard, writeClipboard, type Settings, type ThemeInfo } from '@/lib/ipc';
import { isMac, linkModifierHeld } from '@/lib/keybindings';
import { askConfirm } from '@/stores/confirm';
import {
    currentSettings,
    currentTerminalTheme,
    useSettingsValue,
    useTerminalTheme,
} from '@/stores/settings';
import { getPane, updatePane, useTabs } from '@/stores/tabs';
import { searchDecorations, xtermTheme } from '@/theme/terminalTheme';
import { ringBell } from './bell';
import { FindBar } from './FindBar';
import { registerTerminal } from './registry';
import { SessionNotice } from './SessionNotice';
import styles from './TerminalView.module.css';
import { usePty } from './usePty';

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

/** Everything in the terminal's buffer as plain text, trailing blank lines dropped. */
function bufferText(term: Terminal): string {
    const buffer = term.buffer.active;
    const lines: string[] = [];
    for (let i = 0; i < buffer.length; i++) {
        lines.push(buffer.getLine(i)?.translateToString(true) ?? '');
    }
    while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
    return lines.join('\n');
}

const lineCount = (text: string) => text.replace(/\r?\n$/, '').split(/\r\n|\r|\n/).length;

/** The chosen family, then the bundled font and its fallback for glyphs it lacks. */
const fontStack = (family: string) =>
    `"${family}", "IBM Plex Mono", "IBM Plex Mono Fallback", monospace`;

/** xterm options that follow settings live. Background see-through only applies to terminals
 * created with `allowTransparency`. */
function liveOptions(
    { appearance, terminal }: Settings,
    theme: ThemeInfo,
    transparent: boolean,
): ITerminalOptions {
    return {
        fontFamily: fontStack(appearance.font_family),
        fontSize: appearance.font_size,
        lineHeight: appearance.line_height,
        cursorStyle: terminal.cursor_style,
        cursorBlink: terminal.cursor_blink,
        scrollback: terminal.scrollback,
        theme: xtermTheme(theme, transparent && appearance.background_opacity < 1),
        macOptionIsMeta: terminal.option_as_meta_left,
        screenReaderMode: terminal.screen_reader,
    };
}

/** WebKit allows about 16 WebGL contexts per page; past this many panes, newer ones draw with
 * xterm's DOM renderer (PERFORMANCE.md §2.5). */
const MAX_GPU_PANES = 8;

/** WebGL draws faster but can't join ligatures, so ligatures use xterm's DOM renderer. */
function setGpuRenderer(term: Terminal, webgl: RefObject<WebglAddon | null>, on: boolean) {
    if (on && !webgl.current) {
        try {
            const addon = new WebglAddon();
            addon.onContextLoss(() => {
                addon.dispose();
                webgl.current = null;
            });
            term.loadAddon(addon);
            webgl.current = addon;
        } catch {
            // no WebGL: xterm keeps its DOM renderer
        }
    } else if (!on && webgl.current) {
        webgl.current.dispose();
        webgl.current = null;
    }
}

/** One xterm.js terminal running one shell, for pane `paneId`. The Terminal lives outside React
 * renders; the tabs store gets its size, title and folder. */
export function TerminalView({ paneId }: { paneId: number }) {
    const host = useRef<HTMLDivElement>(null);
    const fit = useRef<FitAddon | null>(null);
    const webgl = useRef<WebglAddon | null>(null);
    const [term, setTerm] = useState<Terminal | null>(null);
    const [search, setSearch] = useState<SearchAddon | null>(null);
    const [findRequest, setFindRequest] = useState(0);
    const [bellFlash, setBellFlash] = useState(false);
    const settings = useSettingsValue(all => all);
    const profile = useTabs(state => state.panes[paneId]?.profile ?? null);
    const theme = useTerminalTheme(profile);
    const { status, restart, dismissFallback } = usePty(term, paneId);
    const install = useTabs(state => state.panes[paneId]?.install ?? null);
    // the oldest panes keep the GPU; ids grow, so the rank is the count of smaller ids
    const gpuAllowed = useTabs(
        state => Object.keys(state.panes).filter(id => Number(id) < paneId).length < MAX_GPU_PANES,
    );
    const alone = useTabs(state => {
        const tabId = state.panes[paneId]?.tabId;
        return state.tabs.find(tab => tab.id === tabId)?.layout.kind !== 'split';
    });
    const closeLabel = alone ? 'Close tab' : 'Close pane';
    const close = () => void requestClosePane(paneId);

    useEffect(() => {
        const element = host.current;
        if (!element) return;
        const cleanups: (() => void)[] = [];
        let disposed = false;
        const initial = currentSettings();

        // metrics are measured on open, so the font must be loaded first
        const { font_size, font_family, background_opacity } = initial.appearance;
        void document.fonts.load(`${font_size}px "${font_family}"`).finally(() => {
            if (disposed) return;
            const transparent = background_opacity < 1;
            const terminal = new Terminal({
                ...liveOptions(
                    initial,
                    currentTerminalTheme(getPane(paneId)?.profile ?? null),
                    transparent,
                ),
                allowTransparency: transparent, // fixed once the terminal exists
                allowProposedApi: true, // unicode11 and search decorations need it
            });
            const fitAddon = new FitAddon();
            const searchAddon = new SearchAddon();
            terminal.loadAddon(fitAddon);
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
            fitAddon.fit();
            fit.current = fitAddon;
            updatePane(paneId, { cols: terminal.cols, rows: terminal.rows });

            const flashMs = parseFloat(token('--duration-base'));
            const reports = [
                terminal.onResize(({ cols, rows }) => updatePane(paneId, { cols, rows })),
                terminal.onTitleChange(title => updatePane(paneId, { title })),
                terminal.parser.registerOscHandler(7, data => {
                    const cwd = cwdFromOsc7(data);
                    if (cwd) updatePane(paneId, { cwd });
                    return true;
                }),
                terminal.onBell(() => {
                    const bell = currentSettings().terminal.bell;
                    if (bell === 'sound') ringBell();
                    if (bell === 'visual') {
                        setBellFlash(true);
                        setTimeout(() => setBellFlash(false), flashMs);
                    }
                }),
            ];

            // xterm has one Option-as-Meta switch, so it's set from whichever Option key goes down
            const onOptionKey = (event: KeyboardEvent) => {
                const side = { AltLeft: 'left', AltRight: 'right' }[event.code];
                if (!isMac || !side) return;
                const { terminal: t } = currentSettings();
                terminal.options.macOptionIsMeta =
                    side === 'left' ? t.option_as_meta_left : t.option_as_meta_right;
            };
            element.addEventListener('keydown', onOptionKey, true);

            // a hidden tab has no size; fitting then is a no-op and it refits when shown
            let frame = 0;
            const observer = new ResizeObserver(() => {
                cancelAnimationFrame(frame);
                frame = requestAnimationFrame(() => fitAddon.fit());
            });
            observer.observe(element);

            cleanups.push(() => {
                cancelAnimationFrame(frame);
                observer.disconnect();
                element.removeEventListener('keydown', onOptionKey, true);
                reports.forEach(report => report.dispose());
                webgl.current = null;
                fit.current = null;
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
    }, [paneId]);

    // settings and theme changes apply to the running terminal
    useEffect(() => {
        if (!term) return;
        let cancelled = false;
        const { font_size, font_family, ligatures } = settings.appearance;
        void document.fonts.load(`${font_size}px "${font_family}"`).finally(() => {
            if (cancelled) return;
            term.options = liveOptions(settings, theme, Boolean(term.options.allowTransparency));
            setGpuRenderer(term, webgl, !ligatures && gpuAllowed);
            fit.current?.fit();
        });
        return () => {
            cancelled = true;
        };
    }, [term, settings, theme, gpuAllowed]);

    useEffect(() => {
        const element = host.current;
        if (!term || !element) return;

        const pasteText = async (text: string) => {
            if (!text) return;
            const lines = lineCount(text);
            if (lines > 1 && currentSettings().terminal.confirm_multiline_paste) {
                const shell = getPane(paneId)?.shellName || 'the shell';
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

        const unregister = registerTerminal(paneId, {
            copy: () => {
                const selection = term.getSelection();
                if (selection) void writeClipboard(selection);
            },
            paste: () => void readClipboard().then(pasteText),
            openFind: () => setFindRequest(n => n + 1),
            focus: () => term.focus(),
            insert: (text, run) => {
                term.paste(text);
                if (run) term.input('\r');
                term.focus();
            },
        });

        return () => {
            element.removeEventListener('paste', onPaste, true);
            unregister();
        };
    }, [term, paneId]);

    const closeFind = () => {
        setFindRequest(0);
        term?.focus();
    };

    return (
        <div className={styles.pane} data-bell={bellFlash}>
            {install && <InstallStep plan={install} status={status} />}
            <div
                ref={host}
                className={styles.terminal}
                data-ligatures={settings.appearance.ligatures}
            />
            {search && findRequest > 0 && (
                <FindBar
                    search={search}
                    decorations={searchDecorations(theme)}
                    focusRequest={findRequest}
                    onClose={closeFind}
                />
            )}
            {install ? (
                <InstallNotice
                    plan={install}
                    status={status}
                    readLog={() => (term ? bufferText(term) : '')}
                    onRetry={restart}
                    closeLabel={closeLabel}
                    onClose={close}
                />
            ) : (
                <SessionNotice
                    status={status}
                    onRestart={restart}
                    closeLabel={closeLabel}
                    onClose={close}
                    onDismissFallback={dismissFallback}
                />
            )}
        </div>
    );
}
