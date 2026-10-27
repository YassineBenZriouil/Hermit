import { useId, useState, type KeyboardEvent } from 'react';
import { usePaletteItems, type PaletteItem } from '@/features/palette/usePaletteItems';
import { selectTab } from '@/features/tabs/actions';
import { fuzzyScore } from '@/lib/fuzzy';
import { closePalette, rememberUse, usePalette } from '@/stores/palette';
import { useTabs } from '@/stores/tabs';
import styles from './CommandPalette.module.css';

/** Longest detail shown; longer ones lose their middle (DESIGN.md §8), keeping a path's end. */
const MAX_DETAIL = 72;

const truncateMiddle = (text: string) =>
    text.length <= MAX_DETAIL
        ? text
        : `${text.slice(0, MAX_DETAIL / 2 - 1)}…${text.slice(text.length - MAX_DETAIL / 2)}`;

/** Items matching `query`, best first; with no query, recently used first, then table order. */
function rank(items: PaletteItem[], query: string, recent: string[]): PaletteItem[] {
    const recency = (item: PaletteItem) => {
        const at = recent.indexOf(item.key);
        return at === -1 ? 0 : recent.length - at;
    };
    return items
        .map((item, order) => ({
            item,
            order,
            score: fuzzyScore(query, `${item.title} ${item.detail ?? ''}`),
        }))
        .filter((entry): entry is typeof entry & { score: number } => entry.score !== null)
        .sort((a, b) => b.score - a.score || recency(b.item) - recency(a.item) || a.order - b.order)
        .map(entry => entry.item);
}

/** Back to the terminal the palette was opened from. */
function dismiss() {
    closePalette();
    selectTab(useTabs.getState().activeId);
}

/** ⌘⇧P / Ctrl+Shift+P: fuzzy search over every action, then Enter runs it. Mounted only while
 * open, so each opening starts empty. */
export function CommandPalette() {
    const open = usePalette(state => state.open);
    return open ? <PaletteBody /> : null;
}

function PaletteBody() {
    const recent = usePalette(state => state.recent);
    const items = usePaletteItems();
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(0);
    const id = useId();

    const found = rank(items, query, recent);
    const index = Math.min(active, found.length - 1);
    const optionId = (i: number) => `${id}-option-${i}`;

    const run = (item: PaletteItem) => {
        rememberUse(item.key);
        closePalette();
        item.run();
        // back to the terminal, unless the action opened something that took focus (a dialog)
        requestAnimationFrame(() => {
            if (document.activeElement === document.body) dismiss();
        });
    };

    const onKeyDown = (event: KeyboardEvent) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step && found.length > 0) {
            event.preventDefault();
            setActive((index + step + found.length) % found.length);
        } else if (event.key === 'Enter') {
            event.preventDefault();
            const item = found[index];
            if (item) run(item);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            dismiss();
        }
    };

    return (
        <div className={styles.backdrop} onMouseDown={dismiss}>
            <div
                className={styles.palette}
                role="dialog"
                aria-label="Command palette"
                onMouseDown={event => event.stopPropagation()}
            >
                <input
                    className={styles.filter}
                    role="combobox"
                    aria-label="Search commands"
                    aria-expanded={found.length > 0}
                    aria-controls={`${id}-list`}
                    aria-activedescendant={found.length > 0 ? optionId(index) : undefined}
                    placeholder="Type a command"
                    autoComplete="off"
                    spellCheck={false}
                    autoFocus
                    value={query}
                    onChange={event => {
                        setQuery(event.target.value);
                        setActive(0);
                    }}
                    onKeyDown={onKeyDown}
                    onBlur={event => {
                        if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) {
                            closePalette();
                        }
                    }}
                />
                {found.length > 0 ? (
                    <ul
                        id={`${id}-list`}
                        role="listbox"
                        aria-label="Commands"
                        className={styles.list}
                    >
                        {found.map((item, i) => (
                            <li
                                key={item.key}
                                id={optionId(i)}
                                role="option"
                                aria-selected={i === index}
                                className={styles.option}
                                // keeps focus in the filter, so the click isn't a blur
                                onMouseDown={event => event.preventDefault()}
                                onMouseMove={() => setActive(i)}
                                onClick={() => run(item)}
                                ref={
                                    i === index
                                        ? el => el?.scrollIntoView({ block: 'nearest' })
                                        : undefined
                                }
                            >
                                <span className={styles.text}>
                                    <span className={styles.title}>{item.title}</span>
                                    {item.detail && (
                                        <span className={styles.detail} title={item.detail}>
                                            {truncateMiddle(item.detail)}
                                        </span>
                                    )}
                                </span>
                                {item.shortcut && (
                                    <kbd className={styles.shortcut}>{item.shortcut}</kbd>
                                )}
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className={styles.empty} role="status">
                        No commands match <code>{query.trim()}</code>
                    </p>
                )}
            </div>
        </div>
    );
}
