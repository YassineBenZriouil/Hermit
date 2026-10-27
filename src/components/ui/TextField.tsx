import { useId } from 'react';
import styles from './Field.module.css';

type TextFieldProps = {
    label: string;
    description?: string;
    /** Shown under the field; also marks it invalid. */
    error?: string;
    value: string;
    placeholder?: string;
    /** A few lines (such as one `NAME=value` per line) instead of one. */
    multiline?: boolean;
    onChange: (value: string) => void;
};

/** A controlled text input; the caller decides when to save. */
export function TextField({
    label,
    description,
    error,
    value,
    placeholder,
    multiline = false,
    onChange,
}: TextFieldProps) {
    const id = useId();
    const notes = [description && `${id}-description`, error && `${id}-error`].filter(Boolean);
    const shared = {
        id,
        value,
        placeholder,
        spellCheck: false,
        autoComplete: 'off',
        'aria-invalid': Boolean(error),
        'aria-describedby': notes.length ? notes.join(' ') : undefined,
    };
    return (
        <div className={styles.field}>
            <label htmlFor={id} className={styles.label}>
                {label}
            </label>
            {multiline ? (
                <textarea
                    {...shared}
                    rows={3}
                    className={`${styles.control} ${styles.text}`}
                    onChange={event => onChange(event.target.value)}
                />
            ) : (
                <input
                    {...shared}
                    type="text"
                    className={`${styles.control} ${styles.text}`}
                    onChange={event => onChange(event.target.value)}
                />
            )}
            {description && (
                <p id={`${id}-description`} className={styles.description}>
                    {description}
                </p>
            )}
            {error && (
                <p id={`${id}-error`} className={styles.error}>
                    {error}
                </p>
            )}
        </div>
    );
}
