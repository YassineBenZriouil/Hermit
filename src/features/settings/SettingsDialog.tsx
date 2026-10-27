import { WarningCircle } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { NumberField } from '@/components/ui/NumberField';
import { RangeField } from '@/components/ui/RangeField';
import { SelectField, type SelectOption } from '@/components/ui/SelectField';
import { ToggleField } from '@/components/ui/ToggleField';
import { configOpen, monospaceFonts, type Settings } from '@/lib/ipc';
import { isMac } from '@/lib/keybindings';
import { closeSettings, setSetting, useSettings, useSnapshot } from '@/stores/settings';
import { isHermitDefault, useShells } from '@/stores/shells';
import { HelpSection } from './HelpSection';
import { KeybindingsSection } from './KeybindingsSection';
import { ProfilesSection } from './ProfilesSection';
import { SnippetsSection } from './SnippetsSection';
import styles from './SettingsDialog.module.css';

type Appearance = Settings['appearance'];
type TerminalSettings = Settings['terminal'];

const MODES: SelectOption<Appearance['mode']>[] = [
    { value: 'system', label: 'Same as the system' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
];
const CURSORS: SelectOption<TerminalSettings['cursor_style']>[] = [
    { value: 'block', label: 'Block' },
    { value: 'bar', label: 'Bar' },
    { value: 'underline', label: 'Underline' },
];
const BELLS: SelectOption<TerminalSettings['bell']>[] = [
    { value: 'none', label: 'Nothing' },
    { value: 'visual', label: 'Outline the terminal' },
    { value: 'sound', label: 'Play a sound' },
];

const percent = (value: number) => `${Math.round(value)}%`;
const openConfig = () => void configOpen().catch(() => {});

/** Installed monospace fonts, fetched the first time Settings opens (scanning takes a moment). */
function useMonospaceFonts(open: boolean) {
    const [fonts, setFonts] = useState<string[] | null>(null);
    useEffect(() => {
        if (open && fonts === null) void monospaceFonts().then(setFonts, () => setFonts([]));
    }, [open, fonts]);
    return fonts;
}

/** Every setting in config.toml. Changes apply at once and are saved to the file; there's no
 * Save button. */
export function SettingsDialog() {
    const open = useSettings(state => state.open);
    const saveError = useSettings(state => state.saveError);
    const { settings, error, themes, themeIssues, path } = useSnapshot();
    const fonts = useMonospaceFonts(open);
    const shells = useShells(state => state.shells);
    const appearance = settings.appearance;
    const terminal = settings.terminal;

    const themeMissing =
        appearance.terminal_theme !== '' &&
        !themes.some(theme => theme.id === appearance.terminal_theme);
    const themeOptions: SelectOption<string>[] = [
        { value: '', label: 'Follow light and dark (Paper, Graphite)' },
        ...themes.map(theme => ({ value: theme.id, label: theme.name })),
        ...(themeMissing
            ? [
                  {
                      value: appearance.terminal_theme,
                      label: `${appearance.terminal_theme} (not found)`,
                  },
              ]
            : []),
    ];
    const fontOptions = [...new Set([appearance.font_family, ...(fonts ?? [])])].map(family => ({
        value: family,
        label: family,
    }));
    const defaultShell = settings.terminal.default_shell;
    const shellMissing = defaultShell !== '' && !shells.some(s => isHermitDefault(s, defaultShell));
    const shellOptions: SelectOption<string>[] = [
        { value: '', label: "Same as the system's" },
        ...shells.map(shell => ({ value: shell.id, label: shell.name })),
        ...(shellMissing ? [{ value: defaultShell, label: `${defaultShell} (not found)` }] : []),
    ];
    const where = error?.line
        ? ` on line ${error.line}${error.column ? `, column ${error.column}` : ''}`
        : '';

    return (
        <Dialog
            open={open}
            title="Settings"
            size="large"
            onCancel={closeSettings}
            actions={
                <>
                    <Button onClick={openConfig}>Open config.toml</Button>
                    <Button variant="primary" onClick={closeSettings}>
                        Done
                    </Button>
                </>
            }
        >
            {error && (
                <div role="alert" className={styles.alert}>
                    <Icon icon={WarningCircle} />
                    <p>
                        config.toml has an error{where}: {error.message}. Hermit keeps using your
                        last working settings and won't change the file until it's fixed.
                    </p>
                </div>
            )}
            {saveError && (
                <div role="alert" className={styles.alert}>
                    <Icon icon={WarningCircle} />
                    <p>{saveError}</p>
                </div>
            )}

            <section className={styles.section} aria-labelledby="settings-appearance">
                <h3 id="settings-appearance" className={styles.heading}>
                    Appearance
                </h3>
                <SelectField
                    label="Light or dark"
                    value={appearance.mode}
                    options={MODES}
                    onChange={value => setSetting('appearance', 'mode', value)}
                />
                <SelectField
                    label="Terminal theme"
                    description={
                        themeMissing
                            ? `No theme file named ${appearance.terminal_theme}.toml; following light and dark instead.`
                            : 'Theme files live in the themes folder next to config.toml.'
                    }
                    value={appearance.terminal_theme}
                    options={themeOptions}
                    onChange={value => setSetting('appearance', 'terminal_theme', value)}
                />
                {themeIssues.length > 0 && (
                    <ul className={styles.issues}>
                        {themeIssues.map(issue => (
                            <li key={`${issue.file}:${issue.message}`} data-fatal={issue.fatal}>
                                {issue.fatal && <Icon icon={WarningCircle} />}
                                {issue.file}: {issue.message}
                                {issue.fatal ? ' (theme not loaded)' : ''}
                            </li>
                        ))}
                    </ul>
                )}
                <SelectField
                    label="Font"
                    description={
                        fonts === null ? 'Looking for installed monospace fonts…' : undefined
                    }
                    value={appearance.font_family}
                    options={fontOptions}
                    onChange={value => setSetting('appearance', 'font_family', value)}
                />
                <NumberField
                    label="Font size"
                    value={appearance.font_size}
                    min={6}
                    max={72}
                    step={1}
                    onChange={value => setSetting('appearance', 'font_size', Math.round(value))}
                />
                <NumberField
                    label="Line height"
                    value={appearance.line_height}
                    min={1}
                    max={2}
                    step={0.1}
                    onChange={value => setSetting('appearance', 'line_height', value)}
                />
                <ToggleField
                    label="Ligatures"
                    description="Joins character pairs like => in fonts that have them (IBM Plex Mono doesn't). Draws without the GPU while on."
                    checked={appearance.ligatures}
                    onChange={value => setSetting('appearance', 'ligatures', value)}
                />
                <RangeField
                    label="Background opacity"
                    description="Terminal background only. Takes effect in new tabs and panes."
                    value={appearance.background_opacity * 100}
                    min={30}
                    max={100}
                    step={5}
                    format={percent}
                    onChange={value => setSetting('appearance', 'background_opacity', value / 100)}
                />
                <ToggleField
                    label="Blur behind the background"
                    description="macOS and Windows. Needs a background opacity under 100%."
                    checked={appearance.background_blur}
                    disabled={appearance.background_opacity >= 1}
                    onChange={value => setSetting('appearance', 'background_blur', value)}
                />
            </section>

            <section className={styles.section} aria-labelledby="settings-terminal">
                <h3 id="settings-terminal" className={styles.heading}>
                    Terminal
                </h3>
                <SelectField
                    label="Default shell"
                    description="The shell new tabs open. Changes Hermit only, never your login shell."
                    value={defaultShell}
                    options={shellOptions}
                    onChange={value => setSetting('terminal', 'default_shell', value)}
                />
                <SelectField
                    label="Cursor"
                    value={terminal.cursor_style}
                    options={CURSORS}
                    onChange={value => setSetting('terminal', 'cursor_style', value)}
                />
                <ToggleField
                    label="Blinking cursor"
                    checked={terminal.cursor_blink}
                    onChange={value => setSetting('terminal', 'cursor_blink', value)}
                />
                <NumberField
                    label="Scrollback lines"
                    value={terminal.scrollback}
                    min={0}
                    max={100_000}
                    step={1000}
                    onChange={value => setSetting('terminal', 'scrollback', Math.round(value))}
                />
                <SelectField
                    label="Bell"
                    value={terminal.bell}
                    options={BELLS}
                    onChange={value => setSetting('terminal', 'bell', value)}
                />
                {isMac && (
                    <>
                        <ToggleField
                            label="Left Option key as Meta"
                            description="Sends Esc + key, for shell and Emacs shortcuts, instead of typing characters like å."
                            checked={terminal.option_as_meta_left}
                            onChange={value => setSetting('terminal', 'option_as_meta_left', value)}
                        />
                        <ToggleField
                            label="Right Option key as Meta"
                            checked={terminal.option_as_meta_right}
                            onChange={value =>
                                setSetting('terminal', 'option_as_meta_right', value)
                            }
                        />
                    </>
                )}
                <ToggleField
                    label="Reopen the last layout"
                    description="At start, reopen the tabs and panes you had: new shells in the same folders."
                    checked={terminal.restore_last_layout}
                    onChange={value => setSetting('terminal', 'restore_last_layout', value)}
                />
                <ToggleField
                    label="Screen reader support"
                    description="VoiceOver and NVDA read terminal output aloud. Off by default because it slows busy terminals."
                    checked={terminal.screen_reader}
                    onChange={value => setSetting('terminal', 'screen_reader', value)}
                />
                <ToggleField
                    label="Ask before pasting several lines"
                    checked={terminal.confirm_multiline_paste}
                    onChange={value => setSetting('terminal', 'confirm_multiline_paste', value)}
                />
            </section>

            <ProfilesSection />

            <SnippetsSection />

            <KeybindingsSection />

            <HelpSection />

            <p className={styles.note}>
                Saved to <code className={styles.path}>{path}</code>
            </p>
        </Dialog>
    );
}
