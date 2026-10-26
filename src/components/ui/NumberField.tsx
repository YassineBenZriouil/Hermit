import { useId, useState, type KeyboardEvent } from 'react';
import styles from './Field.module.css';

type NumberFieldProps = {
    label: string;
    description?: string;
    value: number;
    min: number;
    max: number;
    step: number;
    onChange: (value: number) => void;
};

/** Typing doesn't save each keystroke: the value is checked and saved on Enter or leaving the
 * field. Out-of-range values say what's allowed and keep the last good value. */
export function NumberField({
    label,
    description,
    value,
    min,
    max,
    step,
    onChange,
}: NumberFieldProps) {
    const id = useId();
    const [draft, setDraft] = useState<string | null>(null);
    const parsed = draft === null ? value : Number(draft);
    const invalid = draft !== null && (draft.trim() === '' || !(parsed >= min && parsed <= max));

    const commit = () => {
        if (draft !== null && !invalid && parsed !== value) onChange(parsed);
        if (!invalid) setDraft(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Enter') commit();
        if (event.key === 'Escape' && draft !== null) {
            event.preventDefault(); // keep the dialog open; just undo the edit
            setDraft(null);
        }
    };

    const notes = [description && `${id}-description`, invalid && `${id}-error`].filter(Boolean);
    return (
        <div className={styles.field}>
            <label htmlFor={id} className={styles.label}>
                {label}
            </label>
            <input
                id={id}
                type="number"
                inputMode="decimal"
                className={`${styles.control} ${styles.number}`}
                value={draft ?? String(value)}
                min={min}
                max={max}
                step={step}
                onChange={event => setDraft(event.target.value)}
                onBlur={commit}
                onKeyDown={onKeyDown}
                aria-invalid={invalid}
                aria-describedby={notes.length ? notes.join(' ') : undefined}
            />
            {description && (
                <p id={`${id}-description`} className={styles.description}>
                    {description}
                </p>
            )}
            {invalid && (
                <p id={`${id}-error`} className={styles.error}>
                    Use a number from {min} to {max}.
                </p>
            )}
        </div>
    );
}
