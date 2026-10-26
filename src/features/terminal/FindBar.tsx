import { ArrowDown, ArrowUp, Asterisk, TextAa, X } from '@phosphor-icons/react';
import type { ISearchOptions, SearchAddon } from '@xterm/addon-search';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { IconButton } from '@/components/ui/IconButton';
import styles from './FindBar.module.css';

type FindBarProps = {
    search: SearchAddon;
    /** Highlight colors, from the terminal's theme. */
    decorations: NonNullable<ISearchOptions['decorations']>;
    /** Changes each time find is asked for again, to refocus the field. */
    focusRequest: number;
    onClose: () => void;
};

type Query = { text: string; caseSensitive: boolean; regex: boolean };
type Result = { index: number; count: number };

function resultLabel(query: Query, result: Result | null, invalid: boolean) {
    if (invalid) return 'Invalid pattern';
    if (!query.text || !result) return '';
    if (result.count === 0) return 'No matches';
    // index is -1 once the highlight limit is passed
    if (result.index === -1) return `More than ${result.count.toLocaleString()} matches`;
    return `${result.index + 1} of ${result.count.toLocaleString()}`;
}

/** Find in the terminal's scrollback, with case and regex toggles and a match count. */
export function FindBar({ search, decorations, focusRequest, onClose }: FindBarProps) {
    const input = useRef<HTMLInputElement>(null);
    const inputId = useId();
    const statusId = useId();
    const [query, setQuery] = useState<Query>({ text: '', caseSensitive: false, regex: false });
    const [result, setResult] = useState<Result | null>(null);
    const [invalid, setInvalid] = useState(false);

    useEffect(() => {
        input.current?.focus();
        input.current?.select();
    }, [focusRequest]);

    useEffect(() => {
        const subscription = search.onDidChangeResults(({ resultIndex, resultCount }) =>
            setResult({ index: resultIndex, count: resultCount }),
        );
        return () => subscription.dispose();
    }, [search]);

    const find = (next: Query, direction: 'next' | 'previous', incremental = false) => {
        setQuery(next);
        setInvalid(false);
        if (!next.text) {
            search.clearDecorations();
            setResult(null);
            return;
        }
        const options = {
            caseSensitive: next.caseSensitive,
            regex: next.regex,
            incremental,
            decorations,
        };
        try {
            if (direction === 'next') search.findNext(next.text, options);
            else search.findPrevious(next.text, options);
        } catch {
            setInvalid(true); // a half-typed regex
        }
    };

    const close = () => {
        search.clearDecorations();
        onClose();
    };

    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            find(query, event.shiftKey ? 'previous' : 'next');
        } else if (event.key === 'Escape') {
            event.preventDefault();
            close();
        }
    };

    return (
        <div role="search" aria-label="Find in terminal" className={styles.bar}>
            <label htmlFor={inputId} className={styles.label}>
                Find
            </label>
            <input
                ref={input}
                id={inputId}
                className={styles.input}
                value={query.text}
                onChange={event => find({ ...query, text: event.target.value }, 'next', true)}
                onKeyDown={onKeyDown}
                aria-describedby={statusId}
                aria-invalid={invalid}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
            />
            <span id={statusId} role="status" className={invalid ? styles.invalid : styles.status}>
                {resultLabel(query, result, invalid)}
            </span>
            <IconButton
                icon={TextAa}
                label="Match case"
                pressed={query.caseSensitive}
                onClick={() =>
                    find({ ...query, caseSensitive: !query.caseSensitive }, 'next', true)
                }
            />
            <IconButton
                icon={Asterisk}
                label="Use regular expression"
                pressed={query.regex}
                onClick={() => find({ ...query, regex: !query.regex }, 'next', true)}
            />
            <IconButton
                icon={ArrowUp}
                label="Previous match"
                shortcut="Shift+Enter"
                onClick={() => find(query, 'previous')}
            />
            <IconButton
                icon={ArrowDown}
                label="Next match"
                shortcut="Enter"
                onClick={() => find(query, 'next')}
            />
            <IconButton icon={X} label="Close find" shortcut="Esc" onClick={close} />
        </div>
    );
}
